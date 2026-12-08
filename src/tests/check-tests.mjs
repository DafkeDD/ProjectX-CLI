#!/usr/bin/env node
/**
 * npm run check:tests: alles wat je in de app kan aanklikken of invullen heeft een Playwright-test (zie TESTS.md).
 * - elke knop, link, veld, menu-item, keuze ... heeft een data-testid;
 * - elke data-testid in de app staat in een test in e2e/.
 * Faalt (exit 1) bij één fout, en zegt wat je in de plaats doet. Gemaakt door ProjectX CLI.
 *
 * Kan het echt niet anders: zet `test-ok: <waarom>` in een commentaar in het element (of op dezelfde regel).
 * Met --hook (de Stop-hook van Claude Code): de fouten gaan naar stderr en exit 2, zodat Claude ze eerst oplost.
 *
 * Dit kijkt of er een test bestaat, niet of hij slaagt: dat doet npm run test:e2e.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOOK = process.argv.includes('--hook')
const E2E = path.join(ROOT, 'e2e')

/** Niet de tests zelf, niet wat gebouwd of geïnstalleerd is, en niet de componenten van ProjectX UI (die zijn getest). */
const SKIP_DIRS = new Set([
    'node_modules',
    '.next',
    'out',
    'dist',
    'build',
    'e2e',
    'scripts',
    'public',
    'test-results',
    'playwright-report',
    'blob-report',
    '.claude',
    '.git',
    'ui'
])
const SOURCE = /\.(tsx|jsx|html)$/

/** Wat je kan aanklikken of invullen (HTML en ProjectX UI). Elk ander element met onClick telt ook. */
const INTERACTIVE = new Set([
    'a',
    'button',
    'input',
    'select',
    'textarea',
    'Link',
    'Button',
    'IconButton',
    'Input',
    'Textarea',
    'Select',
    'SelectTrigger',
    'Checkbox',
    'Radio',
    'Switch',
    'Slider',
    'Segmented',
    'TabsTrigger',
    'Tab',
    'DropdownMenuItem',
    'DropdownMenuTrigger',
    'CommandItem',
    'CommandInput',
    'CommandTrigger',
    'PopoverTrigger',
    'DialogTrigger',
    'OtpInput',
    'SidebarItem',
    'ThemeToggle'
])

function files(dir, match, skip = SKIP_DIRS) {
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap(name => {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) return skip.has(name) ? [] : files(full, match, skip)
        return match.test(name) ? [full] : []
    })
}

/** Het einde van een openingstag (de `>`), met {...}, strings en `=>` erin. */
function tagEnd(text, start) {
    let depth = 0
    let quote = null
    for (let i = start; i < text.length; i++) {
        const c = text[i]
        if (quote) {
            if (c === '\\') i++
            else if (c === quote) quote = null
        } else if (c === '"' || c === "'" || c === '`') quote = c
        else if (c === '{') depth++
        else if (c === '}') depth--
        else if (c === '>' && depth === 0 && text[i - 1] !== '=') return i
    }
    return -1
}

/** De data-testid in een openingstag: letterlijk ('x'), een begin ('x-' + y of `x-${y}`), of onbekend ({id}). */
function testIdIn(text) {
    const m = /data-testid=(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)\s*(\+?)|\{)/.exec(text)
    if (!m) return null
    if (m[1] !== undefined || m[2] !== undefined) return { kind: 'literal', value: m[1] ?? m[2] }
    const value = m[3] ?? m[4] ?? m[5]
    if (value === undefined) return { kind: 'dynamic' }
    if (m[5] !== undefined && value.includes('${')) return { kind: 'prefix', value: value.split('${')[0] }
    return m[6] ? { kind: 'prefix', value } : { kind: 'literal', value }
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const problems = []
const rel = file => path.relative(ROOT, file).replaceAll('\\', '/') || '.'
const report = (file, line, what, fix) => problems.push(`  ${rel(file)}${line ? `:${line}` : ''}  ${what}\n      → ${fix}`)

const specs = files(E2E, /\.[cm]?[jt]s$/, new Set(['node_modules']))
    .map(file => readFileSync(file, 'utf8'))
    .join('\n')
if (!specs.trim()) report(E2E, 0, 'geen tests', 'zet de Playwright-tests in e2e/ (npm run test:e2e)')

/** Staat deze testid in een test? Letterlijk als geheel woord, of het begin ervan (voor een lijst). */
function tested(id) {
    if (id.kind === 'dynamic') return true
    const pattern = id.kind === 'literal' ? `${escape(id.value)}(?![\\w-])` : escape(id.value)
    return new RegExp(`(?<![\\w-])${pattern}`).test(specs)
}

for (const file of files(ROOT, SOURCE)) {
    const text = readFileSync(file, 'utf8')
    const html = file.endsWith('.html')
    const lines = text.split('\n')
    const exempt = new Set()
    const tag = /<([A-Za-z][\w.]*)(?=[\s/>])/g
    for (let m; (m = tag.exec(text)); ) {
        // Geen tag maar een type (useState<Me>, Promise<T>)
        if (/[\w$)\]]/.test(text[m.index - 1] ?? '')) continue
        const end = tagEnd(text, m.index)
        if (end === -1) continue
        const attrs = text.slice(m.index, end + 1)
        const name = m[1]
        const line = lineOf(text, m.index)
        const ok = attrs.includes('test-ok:') || lines[line - 1].includes('test-ok:')
        const id = testIdIn(attrs)

        // Een element met asChild geeft zijn testid door aan het kind (of het kind heeft er zelf een)
        if (/\basChild\b/.test(attrs) && !attrs.endsWith('/>')) {
            const child = /^\s*<([A-Za-z][\w.]*)/.exec(text.slice(end + 1))
            if (child && id) exempt.add(end + 1 + child[0].indexOf('<'))
            if (!id) continue
        }

        if (id && !ok && !tested(id))
            report(
                file,
                line,
                `data-testid '${id.value}${id.kind === 'prefix' ? '…' : ''}' staat in geen enkele test`,
                'klik het aan (of vul het in) in een Playwright-test in e2e/ en kijk het resultaat na'
            )

        const interactive =
            (INTERACTIVE.has(name) || (!html && /\bonClick=/.test(attrs))) &&
            !(name === 'input' && /type=["']hidden["']/.test(attrs)) &&
            !(name === 'a' && !/\bhref=/.test(attrs) && !/\bonClick=/.test(attrs))
        if (interactive && !id && !ok && !exempt.has(m.index))
            report(
                file,
                line,
                `<${name}> zonder data-testid`,
                `geef het een data-testid (bv. data-testid='${name.toLowerCase()}-…') en test het in e2e/`
            )
    }
}

if (!problems.length) {
    if (!HOOK) console.log('check:tests: alles wat je kan aanklikken of invullen heeft een test (TESTS.md).')
    process.exit(0)
}
const message = `check:tests: ${problems.length} keer zonder test (zie TESTS.md):\n\n${problems.join('\n')}\n`
if (HOOK) {
    // Claude Code: niet stoppen zolang er iets zonder test is (één keer: kan het echt niet, dan blijft hij niet hangen)
    let input = {}
    try {
        input = JSON.parse(readFileSync(0, 'utf8') || '{}')
    } catch {
        // geen invoer: gewoon blokkeren
    }
    if (input.stop_hook_active) process.exit(0)
    console.error(`${message}\nSchrijf eerst de tests (zie TESTS.md) en voer daarna npm run check:tests uit in ./frontend.`)
    process.exit(2)
}
console.error(message)
process.exit(1)
