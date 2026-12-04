import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DEFAULT_LOCALE, intlFiles, intlStep, LOCALES, MESSAGES, patchNextConfig } from '../src/frontends/nextjs-intl.js'

/** Alle sleutels van een berichtenobject, als 'home.title' enz. */
const keys = (object, prefix = '') =>
    Object.entries(object).flatMap(([key, value]) =>
        typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    )

test('altijd vier talen: EN, NL, FR en DE, standaard NL (zoals de UI-website)', () => {
    assert.deepEqual(LOCALES, ['en', 'nl', 'fr', 'de'])
    assert.equal(DEFAULT_LOCALE, 'nl')
    const routing = intlFiles({ tailwind: true })['src/i18n/routing.ts']
    assert.match(routing, /locales: \['en', 'nl', 'fr', 'de'\]/)
    assert.match(routing, /localePrefix: 'never'/)
})

test('elke taal heeft exact dezelfde sleutels en geen lege tekst', () => {
    const reference = keys(MESSAGES.en).sort()
    for (const locale of LOCALES) {
        assert.deepEqual(keys(MESSAGES[locale]).sort(), reference, locale)
        for (const key of reference) {
            const value = key.split('.').reduce((node, part) => node[part], MESSAGES[locale])
            assert.ok(value.trim().length > 0, `${locale}: ${key}`)
        }
    }
})

test('de bestanden: routing, request, navigation, proxy.ts, [locale] en een messages-bestand per taal', () => {
    for (const tailwind of [true, false]) {
        const files = intlFiles({ tailwind })
        for (const rel of [
            'src/i18n/routing.ts',
            'src/i18n/request.ts',
            'src/i18n/navigation.ts',
            'src/proxy.ts',
            'src/app/[locale]/layout.tsx',
            'src/app/[locale]/page.tsx',
            'src/app/[locale]/language-switcher.tsx',
            'src/app/[locale]/theme-toggle.tsx',
            'src/app/[locale]/page.module.css',
            'src/app/globals.css',
            ...LOCALES.map(locale => `messages/${locale}.json`)
        ])
            assert.ok(rel in files, `${rel} (tailwind: ${tailwind})`)
        assert.equal(files['src/app/globals.css'].startsWith('@import "tailwindcss";'), tailwind)
    }
})

test('patchNextConfig zet de plugin rond de bestaande config en laat de rest staan', () => {
    const original = `import type { NextConfig } from 'next'\n\nconst nextConfig: NextConfig = {\n    cacheComponents: true\n}\n\nexport default nextConfig\n`
    const patched = patchNextConfig(original)
    assert.match(patched, /^import createNextIntlPlugin from 'next-intl\/plugin'/)
    assert.match(patched, /cacheComponents: true/)
    assert.match(patched, /export default withNextIntl\(nextConfig\)/)
    assert.equal(patchNextConfig(patched), patched, 'twee keer toepassen verandert niets')
    assert.throws(() => patchNextConfig('module.exports = {}'), /export default nextConfig/)
})

test('de stap installeert next-intl@latest, vervangt layout/page en past next.config.ts aan', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'projectx-intl-'))
    try {
        mkdirSync(path.join(root, 'src/app'), { recursive: true })
        for (const rel of ['src/app/layout.tsx', 'src/app/page.tsx']) writeFileSync(path.join(root, rel), '// oud')
        writeFileSync(path.join(root, 'next.config.ts'), 'const nextConfig = {}\nexport default nextConfig\n')
        const calls = []
        await intlStep({ root, tailwind: true, exec: async (cmd, args) => calls.push([cmd, ...args].join(' ')) }).run()
        assert.deepEqual(calls, ['npm install next-intl@latest'])
        assert.ok(!existsSync(path.join(root, 'src/app/layout.tsx')))
        assert.ok(!existsSync(path.join(root, 'src/app/page.tsx')))
        assert.ok(existsSync(path.join(root, 'src/app/[locale]/page.tsx')))
        assert.deepEqual(JSON.parse(readFileSync(path.join(root, 'messages/fr.json'), 'utf8')), MESSAGES.fr)
        assert.match(readFileSync(path.join(root, 'next.config.ts'), 'utf8'), /withNextIntl\(nextConfig\)/)
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('de stijl en licht/donker zonder ProjectX UI: eigen kleuren, eigen script en eigen knop', () => {
    const files = intlFiles({ tailwind: false, ui: false, palette: 'roos' })
    const layout = files['src/app/[locale]/layout.tsx']
    assert.match(layout, /const PALETTE = 'roos'/)
    assert.ok(layout.includes('family=Nunito'))
    assert.match(layout, /dangerouslySetInnerHTML=\{\{ __html: THEME_SCRIPT \}\}/)
    assert.ok(!layout.includes('components/ui'))
    assert.match(files['src/app/globals.css'], /--accent: #e11d48/)
    assert.match(files['src/app/[locale]/theme-toggle.tsx'], /localStorage\.setItem\(STORAGE_KEY/)
    assert.match(files['src/app/[locale]/page.module.css'], /:global\(:root\[data-theme='dark'\]\) \.sun/)
})

test('de stijl en licht/donker met ProjectX UI: eigen script in de layout, ThemeProvider en de knop van de UI', () => {
    for (const tailwind of [true, false]) {
        const files = intlFiles({ tailwind, ui: true, palette: 'bos' })
        const layout = files['src/app/[locale]/layout.tsx']
        assert.match(layout, /import \{ ThemeProvider \} from '@\/components\/ui\/theme'/)
        // niet de ThemeScript van de UI (client-component): "Encountered a script tag" in npm run dev
        assert.ok(!layout.includes('ThemeScript'))
        assert.match(layout, /<script dangerouslySetInnerHTML=\{\{ __html: THEME_SCRIPT \}\} \/>/)
        assert.ok(layout.includes('lui-theme-palette'))
        assert.match(layout, /<ThemeProvider storageKey=\{THEME_KEY\} defaultPalette=\{PALETTE\}>/)
        assert.match(layout, /const THEME_KEY = 'lui-theme'/)
        // de kleuren komen uit de UI, niet dubbel
        assert.ok(!files['src/app/globals.css'].includes('--accent'))
        assert.match(files['src/app/[locale]/theme-toggle.tsx'], /from '@\/components\/ui\/theme'/)
    }
})

test('de startpagina: elke tekst die de pagina gebruikt bestaat in elke taal', () => {
    const page = intlFiles({})['src/app/[locale]/page.tsx']
    const used = [...page.matchAll(/\bt\('([a-z.]+)'\)/g)].map(match => match[1])
    assert.ok(used.length >= 8)
    for (const locale of LOCALES)
        for (const key of used) assert.ok(MESSAGES[locale].home[key], `${locale}: home.${key}`)
    // taal, stijl en licht/donker staan in de kaart in het midden
    assert.match(
        page,
        /className=\{styles\.controls\}>\s*<LanguageSwitcher[^>]*\/>\s*<PaletteSwitcher[^>]*\/>\s*<ThemeToggle/
    )
})

test('de stijlkeuze: met UI via useTheme(), zonder UI zelf (alle stijlen in globals.css)', () => {
    const withUi = intlFiles({ ui: true, palette: 'oceaan' })
    assert.match(withUi['src/app/[locale]/palette-switcher.tsx'], /const \{ palette, setPalette \} = useTheme\(\)/)
    const without = intlFiles({ ui: false, palette: 'oceaan' })
    const switcher = without['src/app/[locale]/palette-switcher.tsx']
    assert.match(switcher, /const DEFAULT_PALETTE = 'oceaan'/)
    assert.match(switcher, /localStorage\.setItem\(STORAGE_KEY, next\)/)
    assert.match(switcher, /const STORAGE_KEY = 'lui-theme-palette'/)
    for (const id of ['dafkedd', 'neutraal', 'oceaan', 'roos', 'bos', 'terra'])
        assert.ok(without['src/app/globals.css'].includes(`:root[data-palette='${id}']`), id)
    for (const files of [withUi, without]) {
        assert.match(files['src/app/[locale]/palette-switcher.tsx'], /data-testid='palette'/)
        assert.match(files['src/app/[locale]/language-switcher.tsx'], /data-testid='language'/)
    }
})
