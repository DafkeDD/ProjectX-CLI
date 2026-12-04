import { existsSync } from 'node:fs'
import path from 'node:path'
import { writeFiles } from '../files.js'
import { playwrightSteps } from '../playwright.js'
import { prettierSteps } from '../prettier.js'
import { timed } from '../progress.js'
import { run } from '../runner.js'
import { HTML_MESSAGES, I18N_JS } from './html-intl.js'
import { STYLING, askStyling, stylingLine } from './styling.js'

/**
 * Een gewone HTML-site als frontend: index.html, CSS en JavaScript, zonder framework.
 * - Plain CSS: geen enkel pakket, geen build: open index.html in de browser.
 * - Tailwind: alleen de Tailwind CLI (laatste versie) die src/input.css omzet naar css/style.css.
 */

const DIR = 'frontend'

const page = ({ tailwind }) => `<!doctype html>
<html lang="nl">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>ProjectX</title>
        <link rel="stylesheet" href="css/style.css" />
        <!-- Eerst de talen (vult alle data-i18n in), dan je eigen code -->
        <script src="js/i18n.js" defer></script>
        <script src="js/main.js" defer></script>
    </head>
    <body${tailwind ? ' class="min-h-screen bg-zinc-50 text-zinc-900 antialiased"' : ''}>
        <main${tailwind ? ' class="mx-auto max-w-2xl px-6 py-24"' : ''}>
            <h1 data-i18n="home.title"${tailwind ? ' class="text-4xl font-bold tracking-tight"' : ''}>Welkom bij ProjectX</h1>
            <p data-i18n="home.intro"${tailwind ? ' class="mt-4 text-lg text-zinc-600"' : ''}></p>
            <button id="hello" type="button" data-i18n="home.button"${
                tailwind
                    ? ' class="mt-8 rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700"'
                    : ''
            }>Klik mij</button>
            <label${tailwind ? ' class="mt-8 flex items-center gap-3 text-sm"' : ' class="language"'}>
                <span data-i18n="home.language">Taal</span>
                <select id="language"${tailwind ? ' class="rounded-lg border border-zinc-300 bg-white px-3 py-2"' : ''}></select>
            </label>
        </main>
    </body>
</html>
`

const CSS = `*,
*::before,
*::after {
    box-sizing: border-box;
}

body {
    margin: 0;
    min-height: 100vh;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    background: #fafafa;
    color: #18181b;
}

main {
    max-width: 42rem;
    margin: 0 auto;
    padding: 6rem 1.5rem;
}

h1 {
    font-size: 2.25rem;
    margin: 0;
}

p {
    margin-top: 1rem;
    font-size: 1.125rem;
    color: #52525b;
}

button {
    margin-top: 2rem;
    padding: 0.5rem 1rem;
    border: 0;
    border-radius: 0.5rem;
    background: #18181b;
    color: #fff;
    font: inherit;
    cursor: pointer;
}

button:hover {
    background: #3f3f46;
}

.language {
    margin-top: 2rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.875rem;
}

select {
    padding: 0.5rem 0.75rem;
    border: 1px solid #d4d4d8;
    border-radius: 0.5rem;
    background: #fff;
    font: inherit;
}
`

const JS = `// Je JavaScript. Wordt na het laden van de pagina uitgevoerd (defer in index.html), na js/i18n.js.
// Teksten in de huidige taal: window.i18n.t('sleutel') (de sleutels staan in js/i18n.js).
document.getElementById('hello')?.addEventListener('click', () => {
    alert(window.i18n.t('home.hello'))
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

/** Alle bestanden van de frontend, per styling. */
export function files({ styling }) {
    const tailwind = styling === 'tailwind'
    return {
        'index.html': page({ tailwind }),
        'js/main.js': JS,
        'js/i18n.js': I18N_JS,
        'package.json': packageJson({ tailwind }),
        '.gitignore': 'node_modules\n',
        ...(tailwind ? { 'src/input.css': '@import "tailwindcss";\n' } : { 'css/style.css': CSS })
    }
}

export const html = {
    id: 'html',
    label: 'HTML',
    description: 'gewone HTML, CSS en JavaScript, zonder framework',
    dir: DIR,

    async ask({ prompts }) {
        return { styling: await askStyling(prompts) }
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
        'Talen: EN, NL, FR, DE (js/i18n.js)',
        'Prettier: ingesteld',
        'Playwright: npm run test:e2e (screenshots in e2e/screenshots)'
    ],

    next: answers =>
        answers.styling === 'tailwind'
            ? [`cd ${DIR}`, 'npm run dev        (houdt css/style.css bij terwijl je werkt)', 'open index.html in je browser']
            : [`open ${DIR}/index.html in je browser`]
}
