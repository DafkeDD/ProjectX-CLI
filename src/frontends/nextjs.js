import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { designCheckStep, designStep } from '../design.js'
import { devCheckStep } from '../devcheck.js'
import { playwrightSteps } from '../playwright.js'
import { prettierSteps } from '../prettier.js'
import { timed } from '../progress.js'
import { UI_PRETTIER_IGNORE, uiStep } from '../projectx-ui.js'
import { intlStep } from './nextjs-intl.js'
import { askPalette, styleLine } from '../palettes.js'
import { run } from '../runner.js'
import { STYLING, askStyling, stylingLine } from './styling.js'

/**
 * Next.js als frontend. Elke frontend is één object met:
 * - id, label, description: wat het keuzemenu toont
 * - dir: de map waarin hij in het project komt (altijd ./frontend)
 * - ask(): de extra vragen van deze frontend (na de frontendvraag)
 * - steps(): wat er geïnstalleerd wordt, als lijst van { title, run }
 * - summary() en next: de regels na afloop
 */

const DIR = 'frontend'

/**
 * De argumenten voor create-next-app. Alles expliciet, zodat opgeslagen voorkeuren van create-next-app op deze pc
 * (--yes gebruikt die) het resultaat nooit veranderen.
 */
export const createArgs = ({ styling }) => [
    '--yes',
    'create-next-app@latest',
    DIR,
    '--ts',
    styling === 'tailwind' ? '--tailwind' : '--no-tailwind',
    '--eslint',
    '--app',
    '--src-dir',
    '--import-alias',
    '@/*',
    '--use-npm',
    '--disable-git',
    '--no-agent-feedback',
    '--yes'
]

/** De Tailwind-pakketten van een package.json (tailwindcss en alles onder @tailwindcss/), in elke sectie. */
export const tailwindPackages = pkg =>
    [...new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})])]
        .filter(name => name === 'tailwindcss' || name.startsWith('@tailwindcss/'))
        .sort()

export const nextjs = {
    id: 'nextjs',
    label: 'Next.js',
    description: 'React-framework met App Router',
    dir: DIR,

    async ask({ prompts }) {
        const styling = await askStyling(prompts)
        const palette = await askPalette(prompts)
        // ProjectX UI is verplicht (geen vraag meer): elke app krijgt dezelfde componenten en de schil van Pasport
        return { styling, ui: true, palette }
    },

    steps({ projectDir, answers, exec = run, fetch, start }) {
        const root = path.join(projectDir, DIR)
        const tailwind = answers.styling === 'tailwind'
        const prettier = prettierSteps({ root, tailwind, exec, ignore: answers.ui ? UI_PRETTIER_IGNORE : [] })
        // Met een backend (in ./backend): de startpagina spreekt hem aan, de tests starten hem mee
        const backend = Boolean(answers.backend)
        const playwright = playwrightSteps({ root, frontend: 'nextjs', backend, exec })
        return [
            {
                seconds: 45,
                title: `Next.js installeren in ./${DIR} (${STYLING[answers.styling].label})`,
                run: async () => {
                    // Nooit over een bestaande frontend heen installeren
                    if (existsSync(path.join(projectDir, DIR)))
                        throw new Error(`./${DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                    await exec('npx', createArgs(answers), { cwd: projectDir })
                }
            },
            // create-next-app zet zijn eigen (vaak iets oudere) Tailwind-versie vast: alles van Tailwind naar @latest
            ...(answers.styling === 'tailwind'
                ? [
                      {
                          seconds: 12,
                          title: 'Tailwind CSS naar de laatste versie',
                          run: async () => {
                              const packages = tailwindPackages(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')))
                              if (packages.length)
                                  await exec('npm', ['install', ...packages.map(name => `${name}@latest`)], { cwd: root })
                          }
                      }
                  ]
                : []),
            // Altijd vier talen (EN, NL, FR, DE), zoals de UI-website, en de startpagina in de gekozen stijl (licht en donker)
            timed(intlStep({ root, tailwind, ui: answers.ui, palette: answers.palette, backend, exec }), 10),
            ...(answers.ui
                ? [timed(uiStep({ root, tailwind, exec, fetch }), 35), timed(designStep({ root, projectDir }), 1)]
                : []),
            timed(playwright.install, 30),
            timed(prettier.install, 10),
            // Alles wat hierboven gemaakt werd in de stijl van Prettier
            timed(prettier.format, 6),
            // npm run dev moet werken: sommige fouten (zoals ongeldige CSS) toont alleen de dev-server
            timed(
                devCheckStep({
                    root,
                    backendRoot: backend ? path.join(projectDir, 'backend') : null,
                    start,
                    ...(fetch && { fetch })
                }),
                20
            ),
            // Met ProjectX UI: de nieuwe app volgt zelf het verplichte design (DESIGN.md)
            ...(answers.ui ? [timed(designCheckStep({ root, exec }), 2)] : []),
            // Verplicht: alles wat je kan aanklikken of invullen heeft een Playwright-test (TESTS.md)
            timed(playwright.check, 1),
            // Altijd als laatste: de app test zichzelf (elke taal, desktop en gsm) en maakt de eerste screenshots
            timed(playwright.selftest, 70)
        ]
    },

    summary: answers => [
        stylingLine(answers),
        styleLine(answers),
        'Talen: EN, NL, FR, DE (next-intl)',
        'Prettier: ingesteld',
        'Playwright: npm run test:e2e (screenshots in e2e/screenshots)',
        `ProjectX UI: ${answers.ui ? 'alle componenten in src/components/ui' : 'niet geïnstalleerd'}`,
        ...(answers.ui ? ['Design: verplicht (DESIGN.md, npm run check:design, Claude stopt niet zolang het faalt)'] : [])
    ],

    next: [`cd ${DIR}`, 'npm run dev', 'open http://localhost:3000']
}
