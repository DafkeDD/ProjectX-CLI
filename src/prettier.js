import { addScripts, writeFiles } from './files.js'

/**
 * Prettier, altijd en zonder vraag, met de vaste instellingen van ProjectX. De Tailwind-plugin (sorteert de classes)
 * komt er alleen bij met Tailwind: zonder Tailwind heeft hij niets te sorteren.
 */
export function prettierrc({ tailwind }) {
    return {
        arrowParens: 'avoid',
        singleQuote: true,
        jsxSingleQuote: true,
        tabWidth: 4,
        trailingComma: 'none',
        semi: false,
        proseWrap: 'always',
        printWidth: 120,
        ...(tailwind ? { plugins: ['prettier-plugin-tailwindcss'] } : {}),
        overrides: [
            {
                files: ['*.json', '*.jsonc'],
                options: { tabWidth: 4, printWidth: 120, trailingComma: 'none' }
            }
        ]
    }
}

/** Wat Prettier nooit aanraakt (gebouwde en gegenereerde bestanden). */
export const PRETTIER_IGNORE = [
    'node_modules',
    '.next',
    'out',
    'build',
    'package-lock.json',
    'next-env.d.ts',
    // schrijft `next dev` zelf opnieuw (agent-instructies van Next.js)
    'AGENTS.md',
    'test-results',
    'playwright-report',
    'blob-report'
]

/** De pakketten (altijd de laatste versie). */
export const prettierPackages = ({ tailwind }) => [
    'prettier@latest',
    ...(tailwind ? ['prettier-plugin-tailwindcss@latest'] : [])
]

/**
 * De stappen: Prettier installeren en instellen, en (als laatste stap van de installatie) alles één keer formatteren.
 * `root` is de map van de frontend.
 */
export function prettierSteps({ root, tailwind, exec, ignore = [] }) {
    return {
        install: {
            title: 'Prettier installeren en instellen',
            run: async () => {
                await exec('npm', ['install', '--save-dev', ...prettierPackages({ tailwind })], { cwd: root })
                await writeFiles(root, {
                    '.prettierrc': JSON.stringify(prettierrc({ tailwind }), null, 4) + '\n',
                    '.prettierignore': [...PRETTIER_IGNORE, ...ignore].join('\n') + '\n'
                })
                await addScripts(root, { format: 'prettier --write .', 'format:check': 'prettier --check .' })
            }
        },
        format: {
            title: 'Alles formatteren met Prettier',
            run: () => exec('npm', ['run', 'format'], { cwd: root })
        }
    }
}
