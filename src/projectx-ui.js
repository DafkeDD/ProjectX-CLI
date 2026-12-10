import fs from 'node:fs/promises'
import path from 'node:path'
import { writeFiles } from './files.js'

/**
 * ProjectX UI: de componenten van de UI-website (github.com/DafkeDD/ProjectX-UI), via de eigen CLI `projectx-ui`.
 * Die CLI kopieert React-componenten, dus dit kan alleen bij Next.js. Hij staat (nog) niet op npm: we nemen het
 * pakket (.tgz) van de laatste GitHub-release, zodat je altijd de nieuwste versie krijgt.
 */
export const UI_REPO = 'DafkeDD/ProjectX-UI'
export const UI_QUESTION = 'ProjectX UI installeren?'

/** Waar de componenten komen: onder src/, zodat de alias @/components/ui werkt (create-next-app --src-dir). */
export const uiConfig = ({ tailwind }) => ({
    componentsDir: 'src/components/ui',
    cssEntry: 'src/components/ui/ui.css',
    importAlias: '@/components/ui',
    style: tailwind ? 'tailwind' : 'css',
    skill: true
})

/** Wat Prettier niet mag aanraken: anders ziet `projectx-ui update` de componenten als zelf aangepast. */
export const UI_PRETTIER_IGNORE = [
    'src/components/ui',
    '.claude/skills/projectx-ui',
    'projectx-ui.json',
    'projectx-ui.lock.json'
]

/** De vraag ja/nee. */
export const askUi = async prompts =>
    (await prompts.select({
        message: UI_QUESTION,
        choices: [
            { name: 'Ja', value: 'yes', description: 'alle componenten van ProjectX UI (zoals op de UI-website)' },
            { name: 'Nee', value: 'no' }
        ]
    })) === 'yes'

/** De downloadlink van de CLI in de laatste release van ProjectX UI. */
export async function latestUiPackage({ fetch = globalThis.fetch } = {}) {
    // Testen met een eigen build van ProjectX UI (npm pack in packages/cli, met de registry erbij): PROJECTX_UI_TGZ=<pad>
    if (process.env.PROJECTX_UI_TGZ) return { url: 'file:' + process.env.PROJECTX_UI_TGZ, version: 'lokaal' }
    const response = await fetch(`https://api.github.com/repos/${UI_REPO}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'projectx-cli' }
    })
    if (!response.ok) throw new Error(`Kan de laatste release van ${UI_REPO} niet ophalen (HTTP ${response.status})`)
    const release = await response.json()
    const asset = release.assets?.find(item => /^projectx-ui-.+\.tgz$/.test(item.name))
    if (!asset) throw new Error(`De release ${release.tag_name} van ${UI_REPO} heeft geen projectx-ui-*.tgz`)
    return { url: asset.browser_download_url, version: release.tag_name }
}

/** Zet de CSS van ProjectX UI in src/app/globals.css (bovenaan; met Tailwind na @import "tailwindcss"). */
export function patchGlobalsCss(content, { tailwind }) {
    if (content.includes('components/ui/ui.css')) return content
    const ui = '@import "../components/ui/ui.css";'
    if (!tailwind) return `${ui}\n${content}`
    const lines = [ui, '@import "../components/ui/tailwind.css";', '@source "../components/ui";']
    const anchor = /@import ["']tailwindcss["'];?\n?/
    if (!anchor.test(content)) return `@import "tailwindcss";\n${lines.join('\n')}\n${content}`
    return content.replace(anchor, match => `${match.endsWith('\n') ? match : match + '\n'}${lines.join('\n')}\n`)
}

/**
 * ESLint slaat de gekopieerde componenten over (zoals het voorbeeld-CLI): ze zijn van ProjectX UI en worden met
 * `projectx-ui update` bijgewerkt, niet in dit project. Werkt op de eslint.config.mjs van create-next-app.
 */
export function patchEslintConfig(content) {
    if (content.includes('src/components/ui/**')) return content
    const patched = content.replace(
        /globalIgnores\(\[/,
        "globalIgnores([\n        // ProjectX UI: gekopieerd door projectx-ui, bijgewerkt met `npx projectx-ui update`\n        'src/components/ui/**',"
    )
    if (patched === content) throw new Error('eslint.config.mjs heeft geen globalIgnores([...]): kan ProjectX UI niet uitsluiten')
    return patched
}

/**
 * De Tailwind-versie van ProjectX UI bevat klassen als `[&a]:cursor-pointer` ("als dit element een <a> is"). Tailwind
 * maakt daar `:is(.klasse)a` van: ongeldige CSS, waardoor `npm run dev` faalt met "Parsing CSS source code failed"
 * (`next build` slikt het wel). De juiste schrijfwijze is `[a&]:cursor-pointer` → `a.klasse`. Dit zet ze recht.
 * Te verwijderen zodra ProjectX UI het zelf goed doet.
 */
export const fixElementVariants = content => content.replace(/\[&([a-z][a-z0-9]*)(?=[\]:])/g, '[$1&')

/** Past fixElementVariants toe op alle componenten; geeft de aangepaste bestanden terug. */
export async function fixUiTailwind(root) {
    const dir = path.join(root, uiConfig({ tailwind: true }).componentsDir)
    const fixed = []
    for (const name of await fs.readdir(dir, { recursive: true })) {
        if (!/\.(tsx?|jsx?)$/.test(name)) continue
        const file = path.join(dir, name)
        const content = await fs.readFile(file, 'utf8')
        const patched = fixElementVariants(content)
        if (patched === content) continue
        await fs.writeFile(file, patched)
        fixed.push(name.replaceAll('\\', '/'))
    }
    return fixed
}

/** De stap: config schrijven, init en add --all met de CLI van de laatste release, CSS en ESLint koppelen. */
export function uiStep({ root, tailwind, exec, fetch }) {
    return {
        title: 'ProjectX UI installeren (alle componenten, laatste release)',
        run: async () => {
            const { url } = await latestUiPackage({ fetch })
            await writeFiles(root, { 'projectx-ui.json': JSON.stringify(uiConfig({ tailwind }), null, 2) + '\n' })
            // npm 12 weigert pakketten via een URL zonder --allow-remote
            const cli = ['--yes', '--allow-remote=all', url]
            await exec('npx', [...cli, 'init', '--yes'], { cwd: root })
            await exec('npx', [...cli, 'add', '--all', '--yes'], { cwd: root })
            if (tailwind) {
                await exec('npm', ['install', 'tailwind-merge@latest'], { cwd: root })
                await fixUiTailwind(root)
            }
            const css = path.join(root, 'src/app/globals.css')
            await fs.writeFile(css, patchGlobalsCss(await fs.readFile(css, 'utf8'), { tailwind }))
            const eslint = path.join(root, 'eslint.config.mjs')
            await fs.writeFile(eslint, patchEslintConfig(await fs.readFile(eslint, 'utf8')))
        }
    }
}
