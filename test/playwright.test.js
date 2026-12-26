import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { E2E_PORT, playwrightFiles, playwrightSteps } from '../src/playwright.js'
import { HTML_MESSAGES } from '../src/frontends/html-intl.js'

const pick = (files, part) => Object.entries(files).find(([name]) => name.includes(part))[1]

test('Next.js: TypeScript-test met de teksten uit messages/*.json, tegen een productiebuild', () => {
    const files = playwrightFiles({ frontend: 'nextjs' })
    assert.deepEqual(Object.keys(files).sort(), ['e2e/home.spec.ts', 'e2e/tour.spec.ts', 'playwright.config.ts'])
    for (const locale of ['en', 'nl', 'fr', 'de'])
        assert.match(files['e2e/home.spec.ts'], new RegExp(`import ${locale} from '../messages/${locale}.json'`))
    assert.match(files['e2e/home.spec.ts'], /NEXT_LOCALE/)
    assert.match(files['playwright.config.ts'], new RegExp(`npm run start -- -p ${E2E_PORT}`))
})

test('HTML: JavaScript-test met de verwachte teksten erin en een eigen server zonder pakketten', () => {
    const files = playwrightFiles({ frontend: 'html', messages: HTML_MESSAGES })
    assert.deepEqual(Object.keys(files).sort(), ['e2e/home.spec.mjs', 'e2e/serve.mjs', 'playwright.config.mjs'])
    for (const locale of ['en', 'nl', 'fr', 'de'])
        assert.ok(files['e2e/home.spec.mjs'].includes(JSON.stringify(HTML_MESSAGES[locale].home.title)), locale)
    assert.match(files['playwright.config.mjs'], /node e2e\/serve\.mjs/)
    assert.doesNotMatch(files['e2e/serve.mjs'], /from '(?!node:)/, 'alleen ingebouwde modules')
})

test('beide: desktop en gsm, screenshots per taal, geen console-fouten, niets breder dan het scherm', () => {
    for (const files of [
        playwrightFiles({ frontend: 'nextjs' }),
        playwrightFiles({ frontend: 'html', messages: HTML_MESSAGES })
    ]) {
        const config = pick(files, 'playwright.config')
        const spec = pick(files, 'home.spec')
        assert.match(config, /name: 'desktop'/)
        assert.match(config, /name: 'mobile'/)
        assert.match(spec, /e2e\/screenshots\//)
        assert.match(spec, /toHaveScreenshot/)
        assert.match(spec, /expectNoOverflow/)
        assert.match(spec, /fouten in de console/)
    }
    // de taal: in de HTML-site met de keuzelijst, in Next.js in Instellingen (de schil)
    assert.match(pick(playwrightFiles({ frontend: 'html', messages: HTML_MESSAGES }), 'home.spec'), /selectOption\('de'\)/)
    const next = pick(playwrightFiles({ frontend: 'nextjs' }), 'home.spec')
    for (const id of ['settings-locale-de', 'settings-palette-', 'settings-theme-dark', 'settings-cancel', 'settings-save', 'sidebar-toggle', 'notifications-bell', 'notifications-empty', 'search-open', 'search-input', 'search-empty'])
        assert.ok(next.includes(id), id)
    assert.doesNotMatch(next, /theme-toggle|getByTestId\('palette'\)/)
})

test('de stappen: installeren (pakket, Chromium, scripts, .gitignore) en een zelftest', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'projectx-pw-'))
    try {
        writeFileSync(path.join(root, 'package.json'), '{"scripts":{}}')
        writeFileSync(path.join(root, '.gitignore'), 'node_modules\n/test-results/')
        const calls = []
        const steps = playwrightSteps({
            root,
            frontend: 'html',
            messages: HTML_MESSAGES,
            exec: async (cmd, args) => calls.push([cmd, ...args].join(' '))
        })
        await steps.install.run()
        await steps.selftest.run()
        assert.deepEqual(calls, [
            'npm install --save-dev @playwright/test@latest',
            'npx playwright install chromium',
            'npx playwright test --update-snapshots=missing'
        ])
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts['test:e2e'], 'playwright test')
        assert.equal(pkg.scripts['test:e2e:update'], 'playwright test --update-snapshots')
        assert.equal(
            readFileSync(path.join(root, '.gitignore'), 'utf8'),
            'node_modules\n/test-results/\n\n# Playwright\n/playwright-report/\n/blob-report/\n',
            'alleen wat nog ontbreekt'
        )
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})
