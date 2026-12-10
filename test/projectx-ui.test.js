import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
    fixElementVariants,
    latestUiPackage,
    patchEslintConfig,
    patchGlobalsCss,
    uiConfig,
    UI_PRETTIER_IGNORE,
    uiStep
} from '../src/projectx-ui.js'

const TGZ = 'https://github.com/DafkeDD/ProjectX-UI/releases/download/v9.9.9/projectx-ui-9.9.9.tgz'
const RELEASE = {
    tag_name: 'v9.9.9',
    assets: [
        { name: 'projectx-ui-docs-site-v9.9.9.zip', browser_download_url: 'https://example.invalid/site.zip' },
        { name: 'projectx-ui-9.9.9.tgz', browser_download_url: TGZ }
    ]
}

/** Een nep-fetch met een release zoals de GitHub-API die geeft. */
const fakeFetch =
    (release = RELEASE, status = 200) =>
    async url => {
        assert.equal(url, 'https://api.github.com/repos/DafkeDD/ProjectX-UI/releases/latest')
        return { ok: status === 200, status, json: async () => release }
    }

test('de CLI komt uit de laatste release (de .tgz, niet de docs-site)', async () => {
    assert.deepEqual(await latestUiPackage({ fetch: fakeFetch() }), { url: TGZ, version: 'v9.9.9' })
    await assert.rejects(
        latestUiPackage({ fetch: fakeFetch({ tag_name: 'v1', assets: [] }) }),
        /geen projectx-ui-\*\.tgz/
    )
    await assert.rejects(latestUiPackage({ fetch: fakeFetch(RELEASE, 404) }), /HTTP 404/)
})

test('de componenten komen in src/components/ui, met de gekozen stijl en de Claude-skill', () => {
    assert.deepEqual(uiConfig({ tailwind: true }), {
        componentsDir: 'src/components/ui',
        cssEntry: 'src/components/ui/ui.css',
        importAlias: '@/components/ui',
        style: 'tailwind',
        skill: true
    })
    assert.equal(uiConfig({ tailwind: false }).style, 'css')
})

test('globals.css: plain CSS bovenaan, Tailwind na @import "tailwindcss"', () => {
    assert.equal(patchGlobalsCss(':root {}\n', { tailwind: false }), '@import "../components/ui/ui.css";\n:root {}\n')
    const tailwind = patchGlobalsCss('@import "tailwindcss";\n\n:root {}\n', { tailwind: true })
    assert.equal(
        tailwind,
        '@import "tailwindcss";\n@import "../components/ui/ui.css";\n@import "../components/ui/tailwind.css";\n@source "../components/ui";\n\n:root {}\n'
    )
    assert.equal(patchGlobalsCss(tailwind, { tailwind: true }), tailwind, 'twee keer toepassen verandert niets')
})

test('ESLint en Prettier laten de gekopieerde componenten met rust', () => {
    const config = "const eslintConfig = defineConfig([\n    globalIgnores([\n        '.next/**'\n    ])\n])\n"
    const patched = patchEslintConfig(config)
    assert.match(patched, /'src\/components\/ui\/\*\*',/)
    assert.equal(patchEslintConfig(patched), patched)
    assert.throws(() => patchEslintConfig('export default []'), /globalIgnores/)
    assert.ok(UI_PRETTIER_IGNORE.includes('src/components/ui'))
})

test('Tailwind: [&a]/[&button] (ongeldige CSS in npm run dev) wordt [a&]/[button&], de rest blijft', () => {
    assert.equal(
        fixElementVariants('[&a]:cursor-pointer [&a:hover]:text-text [&button:focus-visible]:shadow-ring'),
        '[a&]:cursor-pointer [a&:hover]:text-text [button&:focus-visible]:shadow-ring'
    )
    const untouched = '[&_svg]:w-4 [&>*]:mt-2 [&:hover]:bg-x [&[role=button]]:cursor-pointer [.ui-x_&]:h-6 [a&]:p-1'
    assert.equal(fixElementVariants(untouched), untouched)
})

test('de stap: config, init, add --all (npm 12: --allow-remote), tailwind-merge en de CSS', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'projectx-ui-'))
    try {
        mkdirSync(path.join(root, 'src/app'), { recursive: true })
        mkdirSync(path.join(root, 'src/components/ui'), { recursive: true })
        writeFileSync(path.join(root, 'src/components/ui/bar-list.tsx'), 'className="x [&a]:cursor-pointer"\n')
        writeFileSync(path.join(root, 'src/app/globals.css'), '@import "tailwindcss";\n')
        writeFileSync(path.join(root, 'eslint.config.mjs'), 'defineConfig([globalIgnores([])])\n')
        const calls = []
        await uiStep({
            root,
            tailwind: true,
            fetch: fakeFetch(),
            exec: async (cmd, args) => calls.push([cmd, ...args].join(' '))
        }).run()
        assert.deepEqual(calls, [
            `npx --yes --allow-remote=all ${TGZ} init --yes`,
            `npx --yes --allow-remote=all ${TGZ} add --all --yes`,
            'npm install tailwind-merge@latest'
        ])
        assert.equal(JSON.parse(readFileSync(path.join(root, 'projectx-ui.json'), 'utf8')).style, 'tailwind')
        assert.match(readFileSync(path.join(root, 'src/app/globals.css'), 'utf8'), /components\/ui\/ui\.css/)
        assert.match(readFileSync(path.join(root, 'eslint.config.mjs'), 'utf8'), /src\/components\/ui\/\*\*/)
        assert.equal(readFileSync(path.join(root, 'src/components/ui/bar-list.tsx'), 'utf8'), 'className="x [a&]:cursor-pointer"\n')
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('PROJECTX_UI_TGZ: een eigen build van ProjectX UI in plaats van de laatste release (zonder GitHub te vragen)', async () => {
    const before = process.env.PROJECTX_UI_TGZ
    process.env.PROJECTX_UI_TGZ = 'C:/build/projectx-ui-0.5.0.tgz'
    try {
        const pkg = await latestUiPackage({
            fetch: () => {
                throw new Error('GitHub hoort niet gevraagd te worden')
            }
        })
        assert.deepEqual(pkg, { url: 'file:C:/build/projectx-ui-0.5.0.tgz', version: 'lokaal' })
    } finally {
        if (before === undefined) delete process.env.PROJECTX_UI_TGZ
        else process.env.PROJECTX_UI_TGZ = before
    }
})
