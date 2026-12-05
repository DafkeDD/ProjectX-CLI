import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import pc from 'picocolors'
import { select } from './prompts.js'
import { run } from './runner.js'
import { askPalette, FALLBACK_CSS_PATTERN, fallbackCss, PALETTES } from './palettes.js'

/**
 * `projectx stijl [naam]`: zet de standaardstijl van een bestaand project om (bv. neutraal → dafkedd), zonder opnieuw
 * te installeren. Zoekt de frontend in ./frontend of in de map zelf. Alleen de standaard verandert: een keuze die een
 * browser al bewaard heeft (de keuzelijst op de pagina) blijft daar staan.
 */

/** Per bestand: waar de standaardstijl staat. Bestanden die niet bestaan, worden overgeslagen. */
const TARGETS = [
    // HTML
    { file: 'index.html', pattern: /(<html\b[^>]*\bdata-palette=")([a-z]+)(")/ },
    { file: 'css/style.css', css: true },
    { file: 'src/input.css', css: true },
    // Next.js
    { file: 'src/app/[locale]/layout.tsx', pattern: /(const PALETTE = ')([a-z]+)(')/ },
    { file: 'src/app/[locale]/palette-switcher.tsx', pattern: /(const DEFAULT_PALETTE = ')([a-z]+)(')/ },
    { file: 'src/app/globals.css', css: true }
]

/** De frontend: ./frontend als die bestaat, anders de map zelf. */
export function findFrontend(dir) {
    for (const root of [path.join(dir, 'frontend'), dir])
        if (TARGETS.some(target => target.pattern && existsSync(path.join(root, target.file)))) return root
    return null
}

/** De huidige standaardstijl van een frontend (of null). */
export function currentPalette(root) {
    for (const target of TARGETS.filter(target => target.pattern)) {
        const file = path.join(root, target.file)
        if (existsSync(file)) return readFileSync(file, 'utf8').match(target.pattern)?.[2] ?? null
    }
    return null
}

/** Zet de standaardstijl om. Geeft de aangepaste bestanden terug (relatief aan root). */
export function setPalette(root, id) {
    const changed = []
    for (const target of TARGETS) {
        const file = path.join(root, target.file)
        if (!existsSync(file)) continue
        const before = readFileSync(file, 'utf8')
        const after = target.css
            ? before.replace(FALLBACK_CSS_PATTERN, () => fallbackCss(id))
            : before.replace(target.pattern, (_, start, _old, end) => `${start}${id}${end}`)
        if (after !== before) {
            writeFileSync(file, after)
            changed.push(target.file)
        }
    }
    return changed
}

/** Prettier van het project zelf (als het er staat), zodat `npm run format:check` groen blijft. */
async function format(root, changed, exec) {
    if (!changed.length || !existsSync(path.join(root, 'node_modules', 'prettier'))) return
    await exec('npx', ['prettier', '--write', ...changed], { cwd: root })
}

export async function styleCommand({
    args = [],
    dir = process.cwd(),
    prompts = { select },
    log = console.log,
    exec = run
} = {}) {
    const root = findFrontend(dir)
    if (!root) throw new Error(`Geen frontend van ProjectX gevonden in ${dir} (of in ./frontend).`)

    const [name] = args
    const id = name ? name.toLowerCase() : await askPalette(prompts)
    const palette = PALETTES.find(palette => palette.id === id)
    if (!palette)
        throw new Error(`Onbekende stijl "${name}". Kies uit: ${PALETTES.map(palette => palette.id).join(', ')}.`)

    const from = currentPalette(root)
    if (from === palette.id) {
        log(`${pc.green('✔')} De stijl is al ${pc.bold(palette.label)}.`)
        return { root, changed: [] }
    }

    const changed = setPalette(root, palette.id)
    await format(root, changed, exec)
    const fromLabel = PALETTES.find(item => item.id === from)?.label ?? from
    log(`${pc.green('✔')} Stijl: ${fromLabel ? `${fromLabel} → ` : ''}${pc.bold(palette.label)}`)
    for (const file of changed) log(pc.dim(`  ${path.relative(dir, path.join(root, file)) || file}`))
    if (changed.includes('src/input.css'))
        log(pc.dim('\nTailwind: draai `npm run build` (of laat `npm run dev` lopen) om css/style.css bij te werken.'))
    log(pc.dim('De screenshots van de Playwright-test kloppen niet meer: vernieuw ze met `npm run test:e2e:update`.'))
    log(
        pc.dim(
            'Een stijl die je al in de browser koos (de keuzelijst op de pagina), blijft daar staan tot je een andere kiest.'
        )
    )
    return { root, changed }
}
