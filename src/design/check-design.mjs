#!/usr/bin/env node
/**
 * npm run check:design: controleert of de frontend het ProjectX-design volgt (zie DESIGN.md). Elke fout zegt wat je in
 * de plaats doet. Faalt (exit 1) bij één fout. Gemaakt door ProjectX CLI; pas de regels aan in DESIGN.md én hier.
 *
 * Een regel die echt niet anders kan: zet er `design-ok: <waarom>` in een commentaar op dezelfde regel bij.
 * Met --hook (de Stop-hook van Claude Code): de fouten gaan naar stderr en exit 2, zodat Claude ze eerst oplost.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOOK = process.argv.includes('--hook')

/** De componenten van ProjectX UI zelf (bijgewerkt met projectx-ui update) controleren we niet. */
const SKIP_DIRS = new Set(['node_modules', '.next', 'ui'])
const CODE = /\.(tsx?|jsx?|css|scss)$/

/** Andere componentenbibliotheken en icoonsets: het design heeft er al een (ProjectX UI). */
const FORBIDDEN_IMPORTS = [
    '@mui/',
    '@material-ui/',
    'antd',
    '@chakra-ui/',
    '@mantine/',
    'react-bootstrap',
    'bootstrap',
    '@headlessui/',
    '@radix-ui/',
    'primereact',
    '@nextui-org/',
    '@heroui/',
    'semantic-ui-react',
    'flowbite-react',
    'daisyui',
    'lucide-react',
    'react-icons',
    '@heroicons/',
    '@fortawesome/',
    '@tabler/icons-react',
    '@phosphor-icons/',
    'styled-components',
    '@emotion/'
]

/** Tailwind-kleuren met een tint (bg-red-500, text-slate-700 ...) en zwart/wit: gebruik de tokens. */
const TW_COLORS =
    'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const TW_PREFIX =
    'bg|text|border|border-[trblxy]|ring|ring-offset|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret|divide|placeholder'
const TW_COLOR_CLASS = new RegExp(
    `(?<![\\w-])(?:[a-z-]+:)*(?:${TW_PREFIX})-(?:(?:${TW_COLORS})-\\d{2,3}|black|white)(?:\\/\\d+)?(?![\\w-])`,
    'g'
)
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/

/** De terugvalwaarde in var(--x, #fff) mag: de kleur komt dan toch uit de tokens. */
function stripVarFallbacks(text) {
    let out = ''
    for (let i = 0; i < text.length; i++) {
        const close = text.startsWith('var(', i) ? matching(text, i + 3) : -1
        const comma = close === -1 ? -1 : text.indexOf(',', i)
        if (comma !== -1 && comma < close) {
            // De naam houden, de terugval wissen (met evenveel regels, zodat de regelnummers kloppen)
            out += text.slice(i, comma) + text.slice(comma, close).replace(/[^\n]/g, ' ') + ')'
            i = close
        } else out += text[i]
    }
    return out
}

function matching(text, open) {
    let depth = 0
    for (let i = open; i < text.length; i++) {
        if (text[i] === '(') depth++
        else if (text[i] === ')' && --depth === 0) return i
    }
    return -1
}

function files(dir) {
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap(name => {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) return SKIP_DIRS.has(name) ? [] : files(full)
        return CODE.test(name) ? [full] : []
    })
}

const problems = []
const report = (file, line, rule, fix) =>
    problems.push(`${path.relative(ROOT, file).replaceAll('\\', '/')}${line ? `:${line}` : ''}  ${rule}\n    → ${fix}`)

for (const file of files(path.join(ROOT, 'src'))) {
    const text = readFileSync(file, 'utf8')
    const original = text.split('\n')
    const css = /\.s?css$/.test(file)
    stripVarFallbacks(text)
        .split('\n')
        .forEach((line, index) => {
            if (original[index].includes('design-ok:')) return
            const at = index + 1
            const comment = /^\s*(\/\/|\*|\/\*)/.test(line)
            // 1. Alleen ProjectX UI
            const imported = [...line.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*|@import\s+|^\s*import\s+)['"]([^'"]+)['"]/g)]
            for (const [, name] of imported)
                if (FORBIDDEN_IMPORTS.some(lib => (lib.endsWith('/') ? name.startsWith(lib) : name === lib || name.startsWith(`${lib}/`))))
                    report(file, at, `andere bibliotheek: ${name}`, 'gebruik de componenten en iconen van ProjectX UI (@/components/ui)')
            if (comment) return
            // 2. Kleuren alleen uit de tokens
            const raw = line.match(RAW_COLOR)
            if (raw)
                report(file, at, `vaste kleur: ${raw[0]}`, 'gebruik een token: var(--accent), var(--text-2), var(--red) ... (in Tailwind: bg-accent, text-text-2)')
            if (!css)
                for (const [name] of line.matchAll(TW_COLOR_CLASS))
                    report(file, at, `Tailwind-kleur: ${name}`, 'gebruik de kleuren van het design: bg-accent, text-text-2, bg-red-tint, border-border ...')
            // 3. Geen eigen lettertypes
            if (/font-family\s*:/.test(line) && !/var\(--font/.test(line))
                report(file, at, 'eigen lettertype', 'het lettertype komt uit de stijl (var(--font)): geen font-family in een pagina of component')
            if (/from\s+['"]next\/font\//.test(line))
                report(file, at, 'eigen lettertype (next/font)', 'het lettertype komt uit de stijl van ProjectX UI (var(--font))')
        })
}

// 4. Elke tekst in de vier talen: dezelfde sleutels in messages/en, nl, fr en de
const LOCALES = ['en', 'nl', 'fr', 'de']
const keys = (value, prefix = '') =>
    value && typeof value === 'object' && !Array.isArray(value)
        ? Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key))
        : [prefix]
const messageFile = locale => path.join(ROOT, 'messages', `${locale}.json`)
if (LOCALES.some(locale => existsSync(messageFile(locale)))) {
    const messages = Object.fromEntries(
        LOCALES.filter(locale => existsSync(messageFile(locale))).map(locale => [
            locale,
            new Set(keys(JSON.parse(readFileSync(messageFile(locale), 'utf8'))))
        ])
    )
    const all = new Set(Object.values(messages).flatMap(set => [...set]))
    for (const locale of LOCALES) {
        if (!messages[locale]) {
            report(messageFile(locale), 0, 'taal ontbreekt', `maak messages/${locale}.json met dezelfde sleutels als de andere talen`)
            continue
        }
        const missing = [...all].filter(key => !messages[locale].has(key))
        if (missing.length)
            report(
                messageFile(locale),
                0,
                `${missing.length} tekst(en) ontbreken: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ' ...' : ''}`,
                'elke tekst staat in de vier talen (en, nl, fr, de)'
            )
    }
}

// 5. Elke pagina in de schil (AppFrame): de layout zet ze erin, en er is geen tweede schil
const FRAME = path.join(ROOT, 'src', 'components', 'app', 'app-frame.tsx')
if (existsSync(FRAME)) {
    const layouts = ['src/app/[locale]/layout.tsx', 'src/app/layout.tsx'].map(rel => path.join(ROOT, rel)).filter(existsSync)
    const root = layouts[0]
    if (root && !/<AppFrame[\s>]/.test(readFileSync(root, 'utf8')))
        report(root, 0, 'pagina’s buiten de schil', 'zet {children} in <AppFrame> (uit @/components/app/app-frame): elke pagina in dezelfde schil')
    for (const file of files(path.join(ROOT, 'src')))
        if (!file.startsWith(path.dirname(FRAME)) && /\.[jt]sx$/.test(file))
            readFileSync(file, 'utf8')
                .split('\n')
                .forEach((line, index) => {
                    if (/<(AppShell|Sidebar|Topbar)[\s>]/.test(line) && !line.includes('design-ok:'))
                        report(file, index + 1, 'een eigen schil', 'de schil staat in src/components/app (AppFrame); een pagina erbij: een regel in src/lib/nav.ts')
                })
}

// 6. Elke app heeft een rondleiding bij de eerste aanmelding, met een stap voor elke pagina van de zijbalk
const sources = files(path.join(ROOT, 'src')).filter(file => /\.[jt]sx$/.test(file))
const uses = tag => sources.some(file => new RegExp(`<${tag}[\\s>]`).test(readFileSync(file, 'utf8')))
if (uses('AppShell') && !uses('Tour'))
    report(FRAME, 0, 'geen rondleiding', 'elke app toont bij de eerste aanmelding een rondleiding (Tour uit @/components/ui/tour), over te slaan en opnieuw te starten via het accountmenu')
const NAV = path.join(ROOT, 'src', 'lib', 'nav.ts')
if (existsSync(FRAME) && existsSync(NAV) && uses('Tour') && existsSync(messageFile('en'))) {
    const steps = JSON.parse(readFileSync(messageFile('en'), 'utf8')).app?.tour?.steps ?? {}
    for (const [, label] of readFileSync(NAV, 'utf8').matchAll(/\blabel:\s*['"]([\w-]+)['"]/g))
        if (!steps[label]?.title || !steps[label]?.body)
            report(NAV, 0, `geen stap in de rondleiding: ${label}`, `zet app.tour.steps.${label}.title en .body in messages/ (vier talen)`)
}

if (!problems.length) {
    if (!HOOK) console.log('check:design: alles volgt het design van ProjectX (DESIGN.md).')
    process.exit(0)
}
const message = `check:design: ${problems.length} afwijking(en) van het design (zie DESIGN.md):\n\n${problems.join('\n')}\n`
if (HOOK) {
    // Claude Code: niet stoppen zolang het design niet klopt (één keer: kan het echt niet, dan blijft hij niet hangen)
    let input = {}
    try {
        input = JSON.parse(readFileSync(0, 'utf8') || '{}')
    } catch {
        // geen invoer: gewoon blokkeren
    }
    if (input.stop_hook_active) process.exit(0)
    console.error(`${message}\nLos dit eerst op (zie DESIGN.md) en voer daarna npm run check:design uit in ./frontend.`)
    process.exit(2)
}
console.error(message)
process.exit(1)
