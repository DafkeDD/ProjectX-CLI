import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { addScripts, removeEmptyCache, writeFiles } from './files.js'
import { API_URL } from './backends/index.js'
import { LOCALES } from './frontends/nextjs-intl.js'
import { tourSpec } from './frontends/nextjs-tour.js'
import { writeTestsRule } from './tests.js'

/**
 * Playwright, altijd en zonder vraag: de app test zelf of alles er staat (in elke taal) en of het er goed uitziet.
 * - e2e/home.spec: per taal de juiste titel, geen fouten in de console, niets breder dan het scherm, de taalkeuze werkt,
 *   de stijlkeuze, en de knop licht/donker (met een screenshot in donkere modus)
 * - een screenshot per taal en schermgrootte in e2e/screenshots/ (ook bruikbaar voor de docs)
 * - toHaveScreenshot: vergelijkt met de vorige keer; de CLI maakt de eerste versie bij de installatie
 * Desktop en gsm (Pixel 7), allebei in Chromium.
 */
export const E2E_PORT = 3100
/** De backend tijdens de tests: een eigen poort, zodat hij nooit botst met de backend die je zelf draait (3001). */
export const E2E_API_PORT = 3300
const E2E_API_URL = `http://localhost:${E2E_API_PORT}`

/** De config: twee schermen, één browser, de app wordt door Playwright zelf gestart. */
const config = (webServer, backend) => `import { defineConfig, devices } from '@playwright/test'

// npm run test:e2e: start de app zelf en test ze op desktop en gsm.
// npm run test:e2e:update: neemt de huidige screenshots als nieuwe referentie (na een bewuste wijziging).
export default defineConfig({
    testDir: './e2e',
    fullyParallel: true,
    reporter: 'list',
    use: { baseURL: 'http://localhost:${E2E_PORT}' },
    expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile', use: { ...devices['Pixel 7'] } }
    ],
    webServer: [
        {
            command: '${webServer}',
            url: 'http://localhost:${E2E_PORT}',
            reuseExistingServer: !process.env.CI,
            timeout: 180_000
        }${
            backend
                ? `,
        // De backend (../backend), op een eigen poort: botst niet met je eigen npm run dev op ${new URL(API_URL).port}
        {
            command: 'npm --prefix ../backend run start:dev',
            env: { PORT: '${E2E_API_PORT}' },
            url: '${E2E_API_URL}/api/health',
            reuseExistingServer: !process.env.CI,
            timeout: 120_000
        }`
                : ''
        }
    ]
})
`

/** Met een backend: wacht tot de startpagina hem bereikt heeft (vóór een screenshot of de controle van de console). */
const waitForBackend = backend =>
    backend ? `await expect(page.getByTestId('backend-status')).toHaveAttribute('data-state', 'ok')
        ` : ''

/** Met een backend: de app spreekt :3001 aan, tijdens de tests gaat dat naar de testbackend (de app zelf blijft gelijk). */
const routeBackend = backend =>
    backend
        ? `
// De app spreekt de backend aan op ${API_URL}; tijdens de tests draait er een eigen backend op ${E2E_API_URL}
test.beforeEach(async ({ context }) => {
    await context.route('${API_URL}/**', route =>
        route.continue({ url: route.request().url().replace('${API_URL}', '${E2E_API_URL}') })
    )
})
`
        : ''

/** De checks die elke pagina doet (JavaScript; voor TypeScript krijgen ze types). */
const checks = typescript => `
/** Houdt fouten in de console en ongevangen fouten van de pagina bij. */
function watchErrors(page${typescript ? ': Page' : ''}) {
    const errors${typescript ? ': string[]' : ''} = []
    page.on('console', message => {
        // Een 401 is geen fout: zo zegt /api/auth/me dat je niet aangemeld bent
        if (message.type() === 'error' && !/status of 401 \\(Unauthorized\\)/.test(message.text())) errors.push(message.text())
    })
    page.on('pageerror', error => errors.push(error.message))
    return errors
}

/** Niets mag breder zijn dan het scherm (geen horizontale scrollbalk). */
async function expectNoOverflow(page${typescript ? ': Page' : ''}) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, 'de pagina is breder dan het scherm').toBeLessThanOrEqual(0)
}
`

/** De taalkeuze: kies Duits, herlaad, nog altijd Duits. */
const switcherTest = title => `
test('de taalkeuze wisselt de taal en onthoudt ze', async ({ page }) => {
    await page.goto('/')
    // opnieuw proberen tot de pagina klaar is (JavaScript moet eerst laden)
    await expect(async () => {
        await page.getByTestId('language').selectOption('de')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(${title}, { timeout: 2000 })
    }).toPass()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(${title})
})
`

/** De stijlkeuze: kies een andere stijl, herlaad, nog altijd die stijl. */
const paletteTest = `
test('de stijlkeuze wisselt de kleuren en onthoudt ze', async ({ page }) => {
    await page.goto('/')
    const html = page.locator('html')
    const next = (await html.getAttribute('data-palette')) === 'oceaan' ? 'roos' : 'oceaan'
    const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent'))
    const before = await accent()
    await expect(async () => {
        await page.getByTestId('palette').selectOption(next)
        await expect(html).toHaveAttribute('data-palette', next, { timeout: 1000 })
    }).toPass()
    expect(await accent(), 'de kleuren veranderen mee').not.toBe(before)
    await page.reload()
    await expect(html).toHaveAttribute('data-palette', next)
    await expect(page.getByTestId('palette')).toHaveValue(next)
})
`

/** Licht/donker: start licht, de knop zet donker (screenshot), na herladen nog altijd donker. */
const themeTest = backend => `
test('de knop licht/donker wisselt en onthoudt de keuze', async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'light')
    // opnieuw proberen tot de pagina klaar is om te klikken (React moet eerst laden)
    await expect(async () => {
        if ((await html.getAttribute('data-theme')) !== 'dark') await page.getByTestId('theme-toggle').click()
        await expect(html).toHaveAttribute('data-theme', 'dark', { timeout: 1000 })
    }).toPass()
    ${waitForBackend(backend)}await page.screenshot({ path: \`e2e/screenshots/\${testInfo.project.name}-dark.png\`, fullPage: true })
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    ${waitForBackend(backend)}await expect(page).toHaveScreenshot('dark.png', { fullPage: true })
})
`

/** Met een backend: het account rechtsboven (de backend nagebootst: niet aangemeld, en aangemeld). */
const ACCOUNT_TESTS = `
test('niet aangemeld: de knop Aanmelden gaat naar de backend', async ({ page }) => {
    await page.route('**/api/auth/me', route => route.fulfill({ status: 401, json: { error: 'not-signed-in' } }))
    await page.goto('/')
    const signIn = page.getByTestId('account-sign-in')
    await expect(signIn).toBeVisible()
    await expect(signIn).toHaveAttribute('href', new RegExp('/api/auth/login$'))
})

test('aangemeld: het menu rechtsboven toont wie, opent Instellingen, en afmelden gaat naar de backend', async ({ page }) => {
    await page.route('**/api/auth/me', route =>
        route.fulfill({ json: { name: 'Jan Specimen', email: 'jan@example.test', tourSeen: true } })
    )
    await page.goto('/')
    await expect(page.getByTestId('account-sign-in')).toHaveCount(0)
    await page.getByTestId('account').click()
    await expect(page.getByTestId('account-email')).toHaveText('jan@example.test')
    await expect(page.getByTestId('account-sign-out')).toHaveAttribute('href', new RegExp('/api/auth/logout$'))
    await page.getByTestId('account-settings').click()
    await expect(page.getByTestId('settings-dialog')).toBeVisible()
})

test('een demo: hoeveel dagen nog, of afgelopen (alleen nog lezen); de knop gaat naar de winkel van Pasport', async ({ page }) => {
    const STORE = 'http://pasport.test/dashboard/store'
    const me = (tenant: object) =>
        page.route('**/api/auth/me', route => route.fulfill({ json: { name: 'Jan', tenant, storeUrl: STORE } }))
    await me({ name: 'Praktijk Jan', demoEndsAt: new Date(Date.now() + 3 * 86_400_000 - 60_000).toISOString(), readOnly: false })
    await page.goto('/')
    await expect(page.getByTestId('demo-left')).toContainText('Praktijk Jan')
    await expect(page.getByTestId('demo-left')).toContainText('3')
    await expect(page.getByTestId('demo-buy')).toHaveAttribute('href', STORE)
    await page.unroute('**/api/auth/me')
    await me({ name: 'Praktijk Jan', demoEndsAt: new Date(Date.now() - 1000).toISOString(), readOnly: true })
    await page.reload()
    await expect(page.getByTestId('demo-ended')).toBeVisible()
    await expect(page.getByTestId('demo-left')).toHaveCount(0)
    await page.route(STORE, route => route.fulfill({ body: 'winkel' }))
    await page.getByTestId('demo-buy').click()
    await expect(page).toHaveURL(STORE)
    // Een gekochte licentie: geen melding
    await page.unroute('**/api/auth/me')
    await me({ name: 'Praktijk Jan', readOnly: false })
    await page.goto('/')
    await expect(page.getByTestId('account')).toBeVisible()
    await expect(page.getByTestId('demo-left')).toHaveCount(0)
    await expect(page.getByTestId('demo-ended')).toHaveCount(0)
})
`

/**
 * De schil van de Next.js-app (ProjectX UI): Instellingen (taal, stijl, licht/donker), de zijbalk en het belletje.
 * Elke knop heeft een test.
 */
const shellTests = backend => `
/** Opent Instellingen (opnieuw proberen tot React geladen is). */
async function openSettings(page: Page) {
    await expect(async () => {
        await page.getByTestId('settings-open').click()
        await expect(page.getByTestId('settings-dialog')).toBeVisible({ timeout: 1000 })
    }).toPass()
}

test('Instellingen: een andere taal, opslaan, en de app onthoudt ze', async ({ page }) => {
    await page.goto('/')
    await openSettings(page)
    await page.getByTestId('settings-locale-de').check()
    await page.getByTestId('settings-save').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MESSAGES.de.home.title)
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(MESSAGES.de.home.title)
})

test('Instellingen: een andere stijl wisselt de kleuren en de app onthoudt ze', async ({ page }) => {
    await page.goto('/')
    const html = page.locator('html')
    const next = (await html.getAttribute('data-palette')) === 'oceaan' ? 'roos' : 'oceaan'
    const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent'))
    const before = await accent()
    await openSettings(page)
    await page.getByTestId(\`settings-palette-\${next}\`).check()
    await page.getByTestId('settings-save').click()
    await expect(page.getByTestId('settings-dialog')).toBeHidden()
    await expect(html).toHaveAttribute('data-palette', next)
    expect(await accent(), 'de kleuren veranderen mee').not.toBe(before)
    await page.reload()
    await expect(html).toHaveAttribute('data-palette', next)
})

test('Instellingen: donker, opslaan en onthouden; Annuleren zet het terug', async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'light')
    // Annuleren: je ziet donker meteen, maar het gaat terug
    await openSettings(page)
    await page.getByTestId('settings-theme-dark').check()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await page.getByTestId('settings-cancel').click()
    await expect(html).toHaveAttribute('data-theme', 'light')
    // Opslaan: donker blijft, ook na herladen
    await openSettings(page)
    await page.getByTestId('settings-theme-dark').check()
    await page.getByTestId('settings-save').click()
    await expect(page.getByTestId('settings-dialog')).toBeHidden()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    ${waitForBackend(backend)}await page.screenshot({ path: \`e2e/screenshots/\${testInfo.project.name}-dark.png\`, fullPage: true })
    await page.reload()
    await expect(html).toHaveAttribute('data-theme', 'dark')
    ${waitForBackend(backend)}await expect(page).toHaveScreenshot('dark.png', { fullPage: true })
})

test('de hamburgerknop klapt de zijbalk in en uit, en de app onthoudt het', async ({ page }, testInfo) => {
    // Op een gsm is de zijbalk een menu (de knop van de bovenbalk opent het)
    test.skip(testInfo.project.name === 'mobile', 'alleen op een breed scherm')
    await page.goto('/')
    const sidebar = page.getByTestId('sidebar')
    await expect(sidebar).not.toHaveAttribute('data-collapsed', '')
    await expect(async () => {
        await page.getByTestId('sidebar-toggle').click()
        await expect(sidebar).toHaveAttribute('data-collapsed', '', { timeout: 1000 })
    }).toPass()
    await page.reload()
    await expect(sidebar).toHaveAttribute('data-collapsed', '')
    await page.getByTestId('sidebar-toggle').click()
    await expect(sidebar).not.toHaveAttribute('data-collapsed', '')
})

test('het zoekveld: Ctrl K opent het, het vindt de pagina en Enter gaat erheen', async ({ page }, testInfo) => {
    await page.goto('/')
    const dialog = page.getByTestId('search-dialog')
    // Op een gsm het vergrootglas, anders het brede zoekveld (of Ctrl K)
    const open = testInfo.project.name === 'mobile' ? 'search-open-mobile' : 'search-open'
    await expect(async () => {
        await page.getByTestId(open).click()
        await expect(dialog).toBeVisible({ timeout: 1000 })
    }).toPass()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.keyboard.press('Control+k')
    await expect(dialog).toBeVisible()
    const input = page.getByTestId('search-input')
    await input.fill('zzzz-niets')
    await expect(page.getByTestId('search-empty')).toBeVisible()
    const locale = (await page.locator('html').getAttribute('lang')) as keyof typeof MESSAGES
    await input.fill(MESSAGES[locale].app.nav.overview.slice(0, 3))
    await expect(page.getByTestId('search-result').first()).toBeVisible()
    await input.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('topbar-title')).toHaveText(/.+/)
})

test('het belletje opent de meldingen (nog leeg)', async ({ page }) => {
    await page.goto('/')
    await expect(async () => {
        await page.getByTestId('notifications-bell').click()
        await expect(page.getByTestId('notifications-panel')).toBeVisible({ timeout: 1000 })
    }).toPass()
    await expect(page.getByTestId('notifications-empty')).toBeVisible()
    await expect(page.getByTestId('notifications-bell')).toHaveAttribute('data-unread', '0')
})

test('het belletje met meldingen: het aantal, alles gelezen, en een klik opent de melding', async ({ page }) => {
    await page.goto('/')
    // Twee meldingen, zoals notify() uit src/lib/notifications.ts ze stuurt (opnieuw tot React geladen is)
    const bell = page.getByTestId('notifications-bell')
    await expect(async () => {
        await page.evaluate(() => {
            for (const id of ['een', 'twee'])
                window.dispatchEvent(
                    new CustomEvent('app:notification', {
                        detail: { id, title: 'Melding ' + id, createdAt: new Date().toISOString(), read: false, href: '/' }
                    })
                )
        })
        await expect(bell).toHaveAttribute('data-unread', '2', { timeout: 1000 })
    }).toPass()
    await page.getByTestId('notifications-bell').click()
    await expect(page.getByTestId('notification')).toHaveCount(2)
    await page.getByTestId('notifications-read-all').click()
    await expect(bell).toHaveAttribute('data-unread', '0')
    await expect(page.getByTestId('notifications-read-all')).toHaveCount(0)
    await page.getByTestId('notification').first().click()
    await expect(page.getByTestId('notifications-panel')).toBeHidden()
})

test('de zijbalk: elke pagina in het menu opent, met haar titel in de bovenbalk', async ({ page }, testInfo) => {
    await page.goto('/')
    const links = page.getByTestId('sidebar').locator('[data-testid^="nav-"]')
    const total = await links.count()
    expect(total).toBeGreaterThan(0)
    for (let i = 0; i < total; i++) {
        const link = links.nth(i)
        // Op een gsm is de zijbalk een menu: eerst openen
        if (testInfo.project.name === 'mobile')
            await expect(async () => {
                await page.getByRole('button', { name: 'Menu openen' }).click()
                await expect(link).toBeInViewport({ timeout: 1000 })
            }).toPass()
        const href = (await link.getAttribute('href')) ?? ''
        const label = (await link.innerText()).trim()
        await link.click()
        await expect(page).toHaveURL(url => url.pathname === new URL(href, url).pathname)
        await expect(page.getByTestId('topbar-title')).toHaveText(label)
    }
})

test('de knoppen op de startpagina: de documentatie en GitHub, in een nieuw tabblad', async ({ page }) => {
    await page.goto('/')
    for (const id of ['home-docs', 'home-github']) {
        const link = page.getByTestId(id)
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('href', new RegExp('^https://'))
        await expect(link).toHaveAttribute('target', '_blank')
    }
})
${backend ? ACCOUNT_TESTS : ''}`

/** De test van de Next.js-app (TypeScript, de teksten komen uit messages/*.json). */
export const nextSpec = ({ backend = false } = {}) => `import { expect, test, type Page } from '@playwright/test'
${LOCALES.map(locale => `import ${locale} from '../messages/${locale}.json'`).join('\n')}

const MESSAGES = { ${LOCALES.join(', ')} }
const LOCALES = Object.keys(MESSAGES) as (keyof typeof MESSAGES)[]
${routeBackend(backend)}
// De rondleiding ligt over de app: hier is ze al gezien (e2e/tour.spec.ts test ze zelf)
test.beforeEach(({ context }) => context.addInitScript(() => localStorage.setItem('app-tour-seen:', '1')))
${checks(true)}
for (const locale of LOCALES) {
    test(\`startpagina in het \${locale.toUpperCase()}\`, async ({ page, context }, testInfo) => {
        // next-intl onthoudt de taal in de cookie NEXT_LOCALE
        await context.addCookies([{ name: 'NEXT_LOCALE', value: locale, url: 'http://localhost:${E2E_PORT}' }])
        const errors = watchErrors(page)
        await page.goto('/')

        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MESSAGES[locale].home.title)
        await expect(page.getByText(MESSAGES[locale].home.intro)).toBeVisible()
        ${waitForBackend(backend)}await expectNoOverflow(page)
        expect(errors, 'fouten in de console').toEqual([])

        await page.screenshot({ path: \`e2e/screenshots/\${testInfo.project.name}-\${locale}.png\`, fullPage: true })
        await expect(page).toHaveScreenshot(\`\${locale}.png\`, { fullPage: true })
    })
}
${shellTests(backend)}`

/** De knoppen op de startpagina van de HTML-site. */
const HTML_BUTTONS_TEST = `
test('de knoppen op de startpagina: Klik mij groet, de link gaat naar de documentatie', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('locale', 'nl'))
    await page.goto('/')
    let message = ''
    page.once('dialog', dialog => {
        message = dialog.message()
        void dialog.accept()
    })
    await page.getByTestId('home-hello').click()
    await expect.poll(() => message).toBe(MESSAGES.nl.hello)
    const docs = page.getByTestId('home-docs')
    await expect(docs).toHaveAttribute('href', new RegExp('^https://'))
    await expect(docs).toHaveAttribute('target', '_blank')
})
`

/** De test van de HTML-site (JavaScript; de verwachte teksten staan erin, dezelfde als in js/i18n.js). */
export const htmlSpec = (messages, { backend = false } = {}) => `import { expect, test } from '@playwright/test'

// De verwachte teksten (dezelfde als in js/i18n.js)
const MESSAGES = ${JSON.stringify(
    Object.fromEntries(
        Object.entries(messages).map(([locale, value]) => [locale, { title: value.home.title, button: value.home.button, hello: value.home.hello }])
    ),
    null,
    4
)}
const LOCALES = Object.keys(MESSAGES)
${routeBackend(backend)}${checks(false)}
for (const locale of LOCALES) {
    test(\`startpagina in het \${locale.toUpperCase()}\`, async ({ page }, testInfo) => {
        // js/i18n.js onthoudt de gekozen taal in localStorage
        await page.addInitScript(value => localStorage.setItem('locale', value), locale)
        const errors = watchErrors(page)
        await page.goto('/')

        await expect(page.locator('html')).toHaveAttribute('lang', locale)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(MESSAGES[locale].title)
        await expect(page.getByRole('button', { name: MESSAGES[locale].button })).toBeVisible()
        ${waitForBackend(backend)}await expectNoOverflow(page)
        expect(errors, 'fouten in de console').toEqual([])

        await page.screenshot({ path: \`e2e/screenshots/\${testInfo.project.name}-\${locale}.png\`, fullPage: true })
        await expect(page).toHaveScreenshot(\`\${locale}.png\`, { fullPage: true })
    })
}
${switcherTest('MESSAGES.de.title')}${paletteTest}${themeTest(backend)}${HTML_BUTTONS_TEST}`

/** Een kleine webserver zonder pakketten voor de HTML-site (Playwright heeft een http-adres nodig). */
export const SERVE = `// Serveert deze map op http://localhost:${E2E_PORT} (voor Playwright), of op de poort die je meegeeft
// (node e2e/serve.mjs 3000, dat is npm start). Geen pakketten nodig.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon'
}

createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    const file = path.join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname))
    if (!file.startsWith(root)) return response.writeHead(403).end()
    try {
        const body = await readFile(file)
        response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body)
    } catch {
        response.writeHead(404).end('Niet gevonden')
    }
}).listen(Number(process.argv[2] ?? process.env.PORT ?? ${E2E_PORT}))
`

/** De bestanden per frontend (paden vanaf ./frontend). */
export function playwrightFiles({ frontend, messages, backend = false }) {
    if (frontend === 'nextjs')
        return {
            // Een productiebuild: zoals online, en zonder de knop van de dev-server in de screenshots
            'playwright.config.ts': config(`npm run build && npm run start -- -p ${E2E_PORT}`, backend),
            'e2e/home.spec.ts': nextSpec({ backend }),
            'e2e/tour.spec.ts': tourSpec({ backend, locales: LOCALES, port: E2E_PORT, route: routeBackend(backend) })
        }
    return {
        'playwright.config.mjs': config('node e2e/serve.mjs', backend),
        'e2e/home.spec.mjs': htmlSpec(messages, { backend }),
        'e2e/serve.mjs': SERVE
    }
}

/** Wat git en Prettier overslaan (rapporten en tijdelijke resultaten; de screenshots blijven, voor de docs). */
export const PLAYWRIGHT_IGNORE = ['test-results', 'playwright-report', 'blob-report']

/** Zet de rapporten in .gitignore (maakt die aan als hij er nog niet is). */
async function ignoreInGit(root) {
    const file = path.join(root, '.gitignore')
    const content = existsSync(file) ? await fs.readFile(file, 'utf8') : ''
    const lines = content.split(/\r?\n/).map(line => line.trim().replace(/^\/|\/$/g, ''))
    const missing = PLAYWRIGHT_IGNORE.filter(name => !lines.includes(name))
    if (!missing.length) return
    const prefix = content && !content.endsWith('\n') ? '\n' : ''
    const block = ['# Playwright', ...missing.map(name => `/${name}/`)].join('\n')
    await fs.writeFile(file, `${content}${prefix}\n${block}\n`)
}

/**
 * De stappen: installeren (pakket + Chromium) en de test schrijven, en als allerlaatste een zelftest die meteen de
 * eerste referentie-screenshots maakt.
 */
export function playwrightSteps({ root, frontend, messages, backend = false, exec }) {
    return {
        install: {
            title: 'Playwright installeren (tests + Chromium)',
            run: async () => {
                await exec('npm', ['install', '--save-dev', '@playwright/test@latest'], { cwd: root })
                await exec('npx', ['playwright', 'install', 'chromium'], { cwd: root })
                await writeFiles(root, playwrightFiles({ frontend, messages, backend }))
                await ignoreInGit(root)
                await addScripts(root, {
                    'test:e2e': 'playwright test',
                    'test:e2e:update': 'playwright test --update-snapshots'
                })
                // Verplicht: elke knop heeft een test (TESTS.md, npm run check:tests, de Stop-hook voor Claude)
                await writeTestsRule({ root })
            }
        },
        check: {
            title: 'Elke knop heeft een test (npm run check:tests)',
            run: () => exec('npm', ['run', 'check:tests'], { cwd: root })
        },
        selftest: {
            title: 'Zelftest: elke taal, desktop en gsm, met screenshots',
            run: async () => {
                try {
                    await exec('npx', ['playwright', 'test', '--update-snapshots=missing'], { cwd: root })
                } finally {
                    await removeEmptyCache(root)
                }
            }
        }
    }
}
