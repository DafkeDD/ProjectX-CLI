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
import { BASE_CSS, ICONS, starterCss } from '../starter.js'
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
const page = ({ palette }) => `<!doctype html>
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

                <div class="buttons">
                    <button id="hello" type="button" class="primary" data-i18n="home.button">Klik mij</button>
                    <a class="secondary" href="https://developer.mozilla.org/" target="_blank" rel="noreferrer" data-i18n="home.docs"></a>
                </div>
            </main>
            <footer class="footer" data-i18n="home.footer"></footer>
        </div>
    </body>
</html>
`

/** Alle CSS: de kleuren van de stijl (licht en donker), de basis en de startpagina. */
const css = palette => [themeCss(palette), BASE_CSS, starterCss()].join('\n')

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
const packageJson = ({ tailwind }) =>
    JSON.stringify(
        {
            name: 'frontend',
            private: true,
            scripts: tailwind
                ? {
                      build: 'tailwindcss -i ./src/input.css -o ./css/style.css --minify',
                      dev: 'tailwindcss -i ./src/input.css -o ./css/style.css --watch'
                  }
                : {}
        },
        null,
        4
    ) + '\n'

/** Alle bestanden van de frontend, per styling en stijl. */
export function files({ styling, palette = PALETTES[0].id }) {
    const tailwind = styling === 'tailwind'
    return {
        'index.html': page({ palette }),
        'js/main.js': JS,
        'js/i18n.js': I18N_JS,
        'package.json': packageJson({ tailwind }),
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
        const playwright = playwrightSteps({ root, frontend: 'html', messages: HTML_MESSAGES, exec })
        return [
            {
                seconds: 1,
                title: `HTML-site maken in ./${DIR} (${STYLING[answers.styling].label})`,
                run: async () => {
                    // Nooit over een bestaande frontend heen
                    if (existsSync(root))
                        throw new Error(`./${DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                    await writeFiles(root, files(answers))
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
        answers.styling === 'tailwind'
            ? [`cd ${DIR}`, 'npm run dev        (houdt css/style.css bij terwijl je werkt)', 'open index.html in je browser']
            : [`open ${DIR}/index.html in je browser`]
}
