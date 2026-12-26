import { readFileSync } from 'node:fs'

/**
 * De rondleiding, verplicht in elke app (DESIGN.md, regel 8): vanzelf bij het eerste bezoek (met aanmelden: bij de eerste
 * aanmelding), altijd over te slaan en opnieuw te starten via rechtsboven. Elke pagina van APP_NAV is een stap.
 */
const texts = (welcome, overview, search, bell, account, done) => {
    const step = ([title, body]) => ({ title, body })
    return { welcome: step(welcome), overview: step(overview), search: step(search), bell: step(bell), account: step(account), done: step(done) }
}

/** De teksten (app.tour), in elke taal dezelfde sleutels. */
export const TOUR_MESSAGES = {
    en: {
        open: 'Tour',
        skip: 'Skip',
        previous: 'Back',
        next: 'Next',
        finish: 'Get started',
        steps: texts(
            ['Welcome!', 'Let’s take a quick walk through the app. It only takes a minute, and you can skip it at any time.'],
            ['Overview', 'This is where you start. You reach the other pages through the menu.'],
            ['Search', 'Jump to a page. On a computer you can also use Ctrl + K.'],
            ['Notifications', 'The bell shows what is new.'],
            ['Settings and account', 'Choose your language, the style, and light or dark here.'],
            ['You’re all set!', 'You can always restart this tour at the top right.']
        )
    },
    nl: {
        open: 'Rondleiding',
        skip: 'Overslaan',
        previous: 'Vorige',
        next: 'Volgende',
        finish: 'Aan de slag',
        steps: texts(
            ['Welkom!', 'We lopen samen even door de app. Het duurt maar een minuutje, en overslaan kan altijd.'],
            ['Overzicht', 'Hier begin je. Via het menu ga je naar de andere pagina’s.'],
            ['Zoeken', 'Spring snel naar een pagina. Op een computer kan het ook met Ctrl + K.'],
            ['Meldingen', 'Het belletje toont wat er nieuw is.'],
            ['Instellingen en account', 'Hier kies je je taal, de stijl, en licht of donker.'],
            ['Je bent klaar!', 'Je kan deze rondleiding altijd opnieuw starten, rechtsboven.']
        )
    },
    fr: {
        open: 'Visite guidée',
        skip: 'Passer',
        previous: 'Retour',
        next: 'Suivant',
        finish: 'Commencer',
        steps: texts(
            ['Bienvenue !', 'Faisons ensemble un petit tour de l’application. Cela ne prend qu’une minute, et vous pouvez passer à tout moment.'],
            ['Aperçu', 'C’est ici que vous commencez. Le menu mène aux autres pages.'],
            ['Rechercher', 'Allez vite vers une page. Sur un ordinateur, c’est aussi possible avec Ctrl + K.'],
            ['Notifications', 'La cloche montre ce qui est nouveau.'],
            ['Paramètres et compte', 'Choisissez ici votre langue, le style, et clair ou sombre.'],
            ['Vous êtes prêt !', 'Vous pouvez toujours relancer cette visite en haut à droite.']
        )
    },
    de: {
        open: 'Rundgang',
        skip: 'Überspringen',
        previous: 'Zurück',
        next: 'Weiter',
        finish: 'Los geht’s',
        steps: texts(
            ['Willkommen!', 'Wir gehen kurz gemeinsam durch die App. Es dauert nur eine Minute, und Sie können jederzeit überspringen.'],
            ['Übersicht', 'Hier fangen Sie an. Über das Menü kommen Sie zu den anderen Seiten.'],
            ['Suchen', 'Springen Sie schnell zu einer Seite. Am Computer geht das auch mit Strg + K.'],
            ['Benachrichtigungen', 'Die Glocke zeigt, was neu ist.'],
            ['Einstellungen und Konto', 'Hier wählen Sie Ihre Sprache, den Stil und hell oder dunkel.'],
            ['Fertig!', 'Sie können diesen Rundgang jederzeit oben rechts neu starten.']
        )
    }
}

/** Het onderdeel zelf (src/components/app/tour.tsx) en de stappen van de schil. */
const TOUR_TSX = readFileSync(new URL('./nextjs/tour.tsx', import.meta.url), 'utf8')

const LOCAL_WHO = `/** Zonder backend is er niemand aangemeld: deze browser onthoudt wie de rondleiding zag. */
const visitor = async (): Promise<Visitor | null> => ({ id: '' })
`

const BACKEND_WHO = `/** Wie is er? Niet aangemeld (401): nog geen rondleiding. Kent de backend geen aanmelden, dan onthoudt de browser het. */
async function visitor(): Promise<Visitor | null> {
    const response = await fetch(API_URL + '/api/auth/me', { credentials: 'include' })
    if (response.status === 401) return null
    if (!response.ok) return { id: '' }
    const me = (await response.json()) as { sub?: string; email?: string; tourSeen?: boolean }
    return { id: me.sub ?? me.email ?? '', seen: me.tourSeen }
}
`

/** src/lib/tour.ts: wanneer de rondleiding start, en onthouden dat ze gezien is. */
const useTourTs = ({ backend }) => `'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
${backend ? "import { API_URL } from './api'\n" : ''}
const SEEN = 'app-tour-seen:'

interface Visitor {
    /** Per gebruiker onthouden; leeg zonder aanmelden */
    id: string
    /** Wat de backend onthield (dan geldt het op elk toestel); ontbreekt het, dan onthoudt deze browser het */
    seen?: boolean
}

${backend ? BACKEND_WHO : LOCAL_WHO}
/**
 * De rondleiding start vanzelf bij het eerste bezoek (met aanmelden: bij de eerste aanmelding) en daarna alleen nog via
 * start(). close() komt na afronden én na overslaan.
 */
export function useTour() {
    const [open, setOpen] = useState(false)
    const who = useRef<Visitor | null>(null)

    useEffect(() => {
        let active = true
        visitor()
            .then(found => {
                if (!active || !found) return
                who.current = found
                if (!(found.seen ?? localStorage.getItem(SEEN + found.id) !== null)) setOpen(true)
            })
            .catch(() => undefined)
        return () => {
            active = false
        }
    }, [])

    const start = useCallback(() => setOpen(true), [])
    const close = useCallback(() => {
        setOpen(false)
        const seen = who.current
        if (!seen) return
        localStorage.setItem(SEEN + seen.id, '1')
${
    backend
        ? `        // Niet gelukt (geen verbinding): dan komt ze de volgende keer gewoon terug
        if (seen.seen === false)
            fetch(API_URL + '/api/auth/tour', { method: 'POST', credentials: 'include' }).catch(() => undefined)
`
        : ''
}    }, [])
    return { open, start, close }
}
`

/** De bestanden van de rondleiding (paden vanaf ./frontend). */
export const tourFiles = ({ backend = false } = {}) => ({
    'src/components/app/tour.tsx': TOUR_TSX,
    'src/lib/tour.ts': useTourTs({ backend })
})

/** e2e/tour.spec.ts: de rondleiding zelf, op desktop en gsm. De andere tests slaan ze over (ze ligt over de app). */
export const tourSpec = ({ backend = false, locales, port, route = '' }) =>
    readFileSync(new URL('./nextjs/tour.spec.ts', import.meta.url), 'utf8')
        .replace('/*__MESSAGES__*/', locales.map(locale => `import ${locale} from '../messages/${locale}.json'`).join('\n'))
        .replaceAll('__LOCALES__', locales.join(', '))
        .replaceAll('__PORT__', String(port))
        .replace('/*__ROUTE__*/\n', route)
        .replace('/*__SIGNED_IN__*/\n', backend ? SIGNED_IN : '')
        .replace('/*__BACKEND_TESTS__*/\n', backend ? BACKEND_TESTS : '')
        .replaceAll('/*__MENU__*/', backend ? "await page.getByTestId('account').click()\n        " : '')

const SIGNED_IN = `
// Aangemeld (de backend nagebootst), zonder dat de backend de rondleiding onthoudt: dan doet de browser het
test.beforeEach(({ page }) =>
    page.route('**/api/auth/me', route => route.fulfill({ json: { sub: 'jan', name: 'Jan', email: 'jan@example.test' } }))
)
`

const BACKEND_TESTS = `
test('niet aangemeld: geen rondleiding', async ({ page }) => {
    await page.route('**/api/auth/me', route => route.fulfill({ status: 401, json: { error: 'not-signed-in' } }))
    await page.goto('/')
    await expect(page.getByTestId('account-sign-in')).toBeVisible()
    await expect(page.getByTestId('tour')).toHaveCount(0)
    await expect(page.getByTestId('tour-open')).toHaveCount(0)
})

test('de backend onthoudt per gebruiker dat de rondleiding gezien is', async ({ page }) => {
    let tourSeen = false
    await page.route('**/api/auth/me', route => route.fulfill({ json: { sub: 'an', name: 'An', tourSeen } }))
    await page.route('**/api/auth/tour', route => {
        expect(route.request().method()).toBe('POST')
        tourSeen = true
        return route.fulfill({ json: { status: 'seen' } })
    })
    await page.goto('/')
    await button(page, T.skip).click()
    await expect.poll(() => tourSeen).toBe(true)
    // Een ander toestel: niets in de browser, maar de backend weet het
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(page.getByTestId('account')).toBeVisible()
    await expect(page.getByTestId('tour')).toHaveCount(0)
})
`
