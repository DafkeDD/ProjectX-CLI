import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { files as htmlFiles } from '../src/frontends/html.js'
import { intlFiles } from '../src/frontends/nextjs-intl.js'
import { fallbackCss } from '../src/palettes.js'
import { currentPalette, findFrontend, styleCommand } from '../src/style-command.js'

const temp = () => mkdtempSync(path.join(tmpdir(), 'projectx-stijl-'))

/** Schrijft een gegenereerde frontend naar <tijdelijke map>/frontend. */
function project(all) {
    const dir = temp()
    for (const [rel, content] of Object.entries(all)) {
        const file = path.join(dir, 'frontend', rel)
        mkdirSync(path.dirname(file), { recursive: true })
        writeFileSync(file, content)
    }
    return dir
}

const read = (dir, rel) => readFileSync(path.join(dir, 'frontend', rel), 'utf8')
const run = (dir, args, prompts) => styleCommand({ args, dir, prompts, log: () => {} })

test('Next.js zonder UI: neutraal → dafkedd in layout, keuzelijst en globals.css', async () => {
    const dir = project(intlFiles({ tailwind: false, ui: false, palette: 'neutraal' }))
    try {
        assert.equal(currentPalette(findFrontend(dir)), 'neutraal')
        const { changed } = await run(dir, ['dafkedd'])
        assert.deepEqual(changed.sort(), [
            'src/app/[locale]/layout.tsx',
            'src/app/[locale]/palette-switcher.tsx',
            'src/app/globals.css'
        ])
        assert.match(read(dir, 'src/app/[locale]/layout.tsx'), /const PALETTE = 'dafkedd'/)
        assert.match(read(dir, 'src/app/[locale]/palette-switcher.tsx'), /const DEFAULT_PALETTE = 'dafkedd'/)
        const css = read(dir, 'src/app/globals.css')
        assert.ok(css.includes(fallbackCss('dafkedd')))
        assert.ok(!css.includes(fallbackCss('neutraal')))
        // de andere stijlen blijven staan
        assert.ok(css.includes(":root[data-palette='neutraal']"))
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('Next.js met UI: alleen de layout (de kleuren komen uit de UI)', async () => {
    const dir = project(intlFiles({ tailwind: true, ui: true, palette: 'bos' }))
    try {
        const { changed } = await run(dir, ['Terra'])
        assert.deepEqual(changed, ['src/app/[locale]/layout.tsx'])
        assert.match(read(dir, 'src/app/[locale]/layout.tsx'), /const PALETTE = 'terra'/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('HTML met Tailwind: index.html en src/input.css; zonder naam kies je uit de lijst', async () => {
    const dir = project(htmlFiles({ styling: 'tailwind', palette: 'neutraal' }))
    try {
        const { changed } = await run(dir, [], { select: async () => 'roos' })
        assert.deepEqual(changed.sort(), ['index.html', 'src/input.css'])
        assert.match(read(dir, 'index.html'), /<html lang="nl" data-palette="roos">/)
        assert.ok(read(dir, 'src/input.css').includes(fallbackCss('roos')))
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('ook vanuit de frontend-map zelf; dezelfde stijl verandert niets', async () => {
    const dir = project(htmlFiles({ styling: 'css', palette: 'oceaan' }))
    try {
        assert.deepEqual((await run(path.join(dir, 'frontend'), ['oceaan'])).changed, [])
        const { changed } = await run(path.join(dir, 'frontend'), ['bos'])
        assert.deepEqual(changed.sort(), ['css/style.css', 'index.html'])
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('een onbekende stijl of geen frontend geeft een duidelijke fout', async () => {
    const dir = project(htmlFiles({ styling: 'css' }))
    const empty = temp()
    try {
        await assert.rejects(run(dir, ['paars']), /Onbekende stijl "paars"\. Kies uit: dafkedd, neutraal/)
        await assert.rejects(run(empty, ['bos']), /Geen frontend van ProjectX gevonden/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
        rmSync(empty, { recursive: true, force: true })
    }
})
