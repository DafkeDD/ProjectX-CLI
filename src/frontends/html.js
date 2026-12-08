import { existsSync } from 'node:fs'
import path from 'node:path'
import { writeFiles } from '../files.js'
import { playwrightSteps } from '../playwright.js'
import { prettierSteps } from '../prettier.js'
import { timed } from '../progress.js'
import { run } from '../runner.js'
import { HTML_MESSAGES, I18N_JS } from './html-intl.js'
import {
    askPalette,
    findPalette,
    FONTS_LINK,
    PALETTE_OPTIONS,
    PALETTE_STORAGE_KEY,
    PALETTES,
    styleLine,
    TAILWIND_THEME,
    THEME_SCRIPT,
    THEME_STORAGE_KEY,
    themeCss
} from '../palettes.js'
import { BACKEND_KEYS, BASE_CSS, ICONS, starterCss } from '../starter.js'
import { API_URL } from '../backends/index.js'
import { STYLING, askStyling, stylingLine } from './styling.js'

/**
 * Een gewone HTML-site als frontend: index.html, CSS en JavaScript, zonder framework.
 * - Plain CSS: geen enkel pakket, geen build: open index.html in de browser.
 * - Tailwind: alleen de Tailwind CLI (laatste versie) die src/input.css omzet naar css/style.css.
 */

const DIR = 'frontend'

const icon = (inner, className) =>
    `<svg${className ? ` class="${className}"` : ''} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`

/** De startpagina: één kaart in het midden met de titel, de taal, de stijl, licht/donker en twee knoppen. */
const page = ({ palette, backend }) => `<!doctype html>
<html lang="nl" data-palette="${palette}">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>ProjectX</title>
        <!-- Standaardstijl ${findPalette(palette).label}; de lettertypes van alle stijlen (alleen wat gebruikt wordt laadt) -->
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
        <link rel="stylesheet" href="${FONTS_LINK}" />
        <link rel="stylesheet" href="css/style.css" />
        <!-- De bewaarde stijl en licht of donker vóór de pagina getekend wordt (anders die van het systeem) -->
        <script>
            ${THEME_SCRIPT}
        </script>
        <!-- Eerst de talen (vult alle data-i18n in), dan je eigen code -->
        <script src="js/i18n.js" defer></script>
        <script src="js/main.js" defer></script>
    </head>
    <body>
        <div class="page">
            <main class="card">
                <span class="logo" aria-hidden="true">X</span>
                <span class="badge" data-i18n="home.badge"></span>
                <h1 class="title" data-i18n="home.title">Welkom bij ProjectX</h1>
                <p class="intro" data-i18n="home.intro"></p>

                <!-- Taal, stijl en licht/donker -->
                <div class="controls">
                    <select id="language" class="select" data-i18n-label="home.language" data-testid="language"></select>
                    <select id="palette" class="select" data-i18n-label="home.palette" data-testid="palette"></select>
                    <button id="theme" type="button" class="iconButton" data-i18n-label="home.theme" data-testid="theme-toggle">
                        ${icon(ICONS.sun, 'sun')}
                        ${icon(ICONS.moon, 'moon')}
                    </button>
                </div>
${
    backend
        ? `
                <!-- Spreekt de backend aan (GET /api/health), zie js/main.js -->
                <p class="backend" data-testid="backend-status" data-state="checking" aria-live="polite">
                    <span class="dot" aria-hidden="true"></span>
                    <span id="backend-label" data-i18n="home.${BACKEND_KEYS.checking}"></span>
                </p>
`
        : ''
}
                <div class="buttons">
                    <button id="hello" type="button" class="primary" data-i18n="home.button" data-testid="home-hello">Klik mij</button>
                    <a class="secondary" href="https://developer.mozilla.org/" target="_blank" rel="noreferrer" data-i18n="home.docs" data-testid="home-docs"></a>
                </div>
            </main>
            <footer class="footer" data-i18n="home.footer"></footer>
        </div>
    </body>
</html>
`

/** Alle CSS: de kleuren van de stijl (licht en donker), de basis en de startpagina. */
const css = palette => [themeCss(palette), BASE_CSS, starterCss()].join('\n')

/** Met een backend: de status op de startpagina (de tekst volgt de taal via data-i18n). */
const BACKEND_JS = `
// De backend (./backend). Online: zet hier het adres van je API.
const API_URL = '${API_URL}'

/** Vraagt een pad van de API op en geeft de JSON terug, bv. await api('/api/health'). */
async function api(path, init) {
    const response = await fetch(API_URL + path, init)
    if (!response.ok) throw new Error(path + ': HTTP ' + response.status)
    return response.json()
}

const BACKEND_TEXTS = ${JSON.stringify(BACKEND_KEYS)}
const backendStatus = document.querySelector('[data-testid="backend-status"]')
const backendLabel = document.getElementById('backend-label')
// De tekst volgt het antwoord van /api/health: met een database meldt die ook of de database bereikbaar is
const healthText = body =>
    body.database === 'down' ? 'databaseDown' : body.status !== 'ok' ? 'down' : body.database === 'ok' ? 'databaseOk' : 'ok'
const showBackend = text => {
    backendStatus.dataset.state = text === 'databaseOk' ? 'ok' : text === 'databaseDown' ? 'down' : text
    backendLabel.dataset.i18n = 'home.' + BACKEND_TEXTS[text]
    backendLabel.textContent = window.i18n.t(backendLabel.dataset.i18n)
}
fetch(API_URL + '/api/health')
    .then(response => response.json())
    .then(body => showBackend(healthText(body)))
    .catch(() => showBackend('down'))
`

const JS = `// Je JavaScript. Wordt na het laden van de pagina uitgevoerd (defer in index.html), na js/i18n.js.
// Teksten in de huidige taal: window.i18n.t('sleutel') (de sleutels staan in js/i18n.js).
document.getElementById('hello')?.addEventListener('click', () => {
    alert(window.i18n.t('home.hello'))
})

// De stijl (kleuren en lettertype): de keuzelijst zet data-palette op <html> en onthoudt de keuze
const PALETTES = ${JSON.stringify(PALETTE_OPTIONS)}
const palette = document.getElementById('palette')
if (palette) {
    for (const { value, label } of PALETTES) palette.add(new Option(label, value))
    palette.value = document.documentElement.dataset.palette
    palette.addEventListener('change', () => {
        document.documentElement.dataset.palette = palette.value
        try {
            localStorage.setItem('${PALETTE_STORAGE_KEY}', palette.value)
        } catch {
            // localStorage kan geblokkeerd zijn: dan geldt de keuze alleen voor deze pagina
        }
    })
}

// Licht of donker: de knop wisselt en onthoudt de keuze (dezelfde sleutel als ProjectX UI)
document.getElementById('theme')?.addEventListener('click', () => {
    const root = document.documentElement
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = next
    try {
        localStorage.setItem('${THEME_STORAGE_KEY}', next)
    } catch {
        // localStorage kan geblokkeerd zijn: dan geldt de keuze alleen voor deze pagina
    }
})
`

/**
 * De package.json: altijd (voor Prettier en de tests), met Tailwind ook de scripts van de Tailwind CLI.
 * De pakketten zelf komen er met npm install @latest bij.
 */
const packageJson = ({ tailwind, backend }) =>
    JSON.stringify(
        {
            name: 'frontend',
            private: true,
            scripts: {
                ...(tailwind
                    ? {
                          build: 'tailwindcss -i ./src/input.css -o ./css/style.css --minify',
                          dev: 'tailwindcss -i ./src/input.css -o ./css/style.css --watch'
                      }
                    : {}),
                // Met een backend: de site via http (vanuit file:// laat de browser de API niet toe)
                ...(backend ? { start: 'node e2e/serve.mjs 3000' } : {})
            }
        },
        null,
        4
    ) + '\n'

/** Alle bestanden van de frontend, per styling en stijl. */
export function files({ styling, palette = PALETTES[0].id, backend = false }) {
    const tailwind = styling === 'tailwind'
    return {
        'index.html': page({ palette, backend }),
        'js/main.js': backend ? JS + BACKEND_JS : JS,
        'js/i18n.js': I18N_JS,
        'package.json': packageJson({ tailwind, backend }),
        '.gitignore': 'node_modules\n',
        ...(tailwind
            ? { 'src/input.css': `@import "tailwindcss";\n\n${TAILWIND_THEME}\n${css(palette)}` }
            : { 'css/style.css': css(palette) })
    }
}

export const html = {
    id: 'html',
    label: 'HTML',
    description: 'gewone HTML, CSS en JavaScript, zonder framework',
    dir: DIR,

    async ask({ prompts }) {
        const styling = await askStyling(prompts)
        const palette = await askPalette(prompts)
        return { styling, palette }
    },

    steps({ projectDir, answers, exec = run }) {
        const root = path.join(projectDir, DIR)
        const tailwind = answers.styling === 'tailwind'
        // Met Tailwind is css/style.css gebouwd (geminificeerd): niet formatteren
        const prettier = prettierSteps({ root, tailwind, exec, ignore: tailwind ? ['css/style.css'] : [] })
        // Met een backend (in ./backend): de startpagina spreekt hem aan, de tests starten hem mee
        const backend = Boolean(answers.backend)
        const playwright = playwrightSteps({ root, frontend: 'html', messages: HTML_MESSAGES, backend, exec })
        return [
            {
                seconds: 1,
                title: `HTML-site maken in ./${DIR} (${STYLING[answers.styling].label})`,
                run: async () => {
                    // Nooit over een bestaande frontend heen
                    if (existsSync(root))
                        throw new Error(`./${DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                    await writeFiles(root, files({ ...answers, backend }))
                }
            },
            ...(tailwind
                ? [
                      {
                          seconds: 10,
                          title: 'Tailwind CSS installeren (laatste versie)',
                          run: () =>
                              exec('npm', ['install', '--save-dev', 'tailwindcss@latest', '@tailwindcss/cli@latest'], {
                                  cwd: root
                              })
                      }
                  ]
                : []),
            timed(playwright.install, 30),
            timed(prettier.install, 10),
            // Altijd als laatste: eerst formatteren (de Tailwind-plugin sorteert de classes), dan de CSS bouwen
            timed(prettier.format, 4),
            ...(tailwind
                ? [{ seconds: 3, title: 'CSS bouwen (css/style.css)', run: () => exec('npm', ['run', 'build'], { cwd: root }) }]
                : []),
            // Altijd als laatste: de site test zichzelf (elke taal, desktop en gsm) en maakt de eerste screenshots
            // Verplicht: alles wat je kan aanklikken of invullen heeft een Playwright-test (TESTS.md)
            timed(playwright.check, 1),
            timed(playwright.selftest, 20)
        ]
    },

    summary: answers => [
        stylingLine(answers),
        styleLine(answers),
        'Talen: EN, NL, FR, DE (js/i18n.js)',
        'Prettier: ingesteld',
        'Playwright: npm run test:e2e (screenshots in e2e/screenshots)'
    ],

    next: answers =>
        answers.backend
            ? [
                  `cd ${DIR}`,
                  ...(answers.styling === 'tailwind' ? ['npm run dev        (houdt css/style.css bij, in een eigen terminal)'] : []),
                  'npm start          (de site op http://localhost:3000, nodig voor de backend)'
              ]
            : answers.styling === 'tailwind'
            ? [`cd ${DIR}`, 'npm run dev        (houdt css/style.css bij terwijl je werkt)', 'open index.html in je browser']
            : [`open ${DIR}/index.html in je browser`]
}
