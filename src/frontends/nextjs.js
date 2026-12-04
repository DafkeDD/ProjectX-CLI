import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { run } from '../runner.js'

/**
 * Next.js als frontend. Elke frontend is één object met:
 * - id, label, description: wat het keuzemenu toont
 * - dir: de map waarin hij in het project komt (altijd ./frontend)
 * - ask(): de extra vragen van deze frontend (na de frontendvraag)
 * - steps(): wat er geïnstalleerd wordt, als lijst van { title, run }
 * - summary() en next: de regels na afloop
 */

/** De keuzes voor de styling. Tailwind is altijd de laatste versie: create-next-app@latest neemt de nieuwste mee. */
export const STYLING = {
    tailwind: { label: 'Tailwind CSS (laatste versie)', description: 'utility-classes, geen eigen CSS-bestanden nodig' },
    css: { label: 'Plain CSS', description: 'gewone CSS-bestanden (CSS Modules), geen extra pakketten' }
}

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
        const styling = await prompts.select({
            message: 'Plain CSS of Tailwind?',
            choices: Object.entries(STYLING).map(([value, item]) => ({
                name: item.label,
                value,
                description: item.description
            }))
        })
        return { styling }
    },

    steps({ projectDir, answers, exec = run }) {
        return [
            {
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
                          title: 'Tailwind CSS naar de laatste versie',
                          run: async () => {
                              const root = path.join(projectDir, DIR)
                              const packages = tailwindPackages(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')))
                              if (packages.length)
                                  await exec('npm', ['install', ...packages.map(name => `${name}@latest`)], { cwd: root })
                          }
                      }
                  ]
                : [])
        ]
    },

    summary: answers => [`Styling: ${STYLING[answers.styling].label}`],

    next: [`cd ${DIR}`, 'npm run dev', 'open http://localhost:3000']
}
