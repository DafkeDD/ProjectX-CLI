import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { files, html } from '../src/frontends/html.js'

const temp = () => mkdtempSync(path.join(tmpdir(), 'projectx-html-'))

test('plain CSS: index.html, css/style.css, js/main.js en een package.json zonder pakketten', () => {
    const all = files({ styling: 'css' })
    assert.deepEqual(Object.keys(all).sort(), [
        '.gitignore',
        'css/style.css',
        'index.html',
        'js/i18n.js',
        'js/main.js',
        'package.json'
    ])
    assert.deepEqual(JSON.parse(all['package.json']).scripts, {})
    assert.match(all['index.html'], /href="css\/style.css"/)
    assert.match(all['index.html'], /src="js\/main.js"/)
    assert.doesNotMatch(all['index.html'], /bg-zinc|text-lg/, 'geen Tailwind-classes zonder Tailwind')
})

test('Tailwind: src/input.css en de scripts van de Tailwind CLI', () => {
    const all = files({ styling: 'tailwind' })
    assert.ok(all['src/input.css'].startsWith('@import "tailwindcss";\n'))
    // dark: volgt de knop licht/donker, en de kleuren van de stijl zitten erin
    assert.match(all['src/input.css'], /@custom-variant dark/)
    assert.match(all['src/input.css'], /--accent: #0d9488/)
    assert.ok(!('css/style.css' in all), 'de CSS wordt gebouwd, niet meegeleverd')
    const pkg = JSON.parse(all['package.json'])
    assert.match(pkg.scripts.build, /tailwindcss -i \.\/src\/input\.css -o \.\/css\/style\.css/)
    assert.match(pkg.scripts.dev, /--watch/)
    assert.match(all['index.html'], /class="/)
})

test('de stijl: lettertype, kleuren in licht en donker, en de knop licht/donker', () => {
    const all = files({ styling: 'css', palette: 'oceaan' })
    assert.match(all['index.html'], /data-palette="oceaan"/)
    assert.ok(all['index.html'].includes('family=Plus+Jakarta+Sans'))
    assert.match(all['index.html'], /data-testid="theme-toggle"/)
    // het script dat licht/donker zet staat in <head>, vóór de pagina getekend wordt
    assert.ok(all['index.html'].indexOf('lui-theme') < all['index.html'].indexOf('<body>'))
    assert.match(all['css/style.css'], /--accent: #2563eb/)
    assert.match(all['css/style.css'], /:root\[data-palette='oceaan'\]\[data-theme='dark'\] \{[^}]*--accent: #60a5fa/)
    assert.ok(all['js/main.js'].includes("localStorage.setItem('lui-theme'"))
})

test('de stijlkeuze op de pagina: alle 6 stijlen in de CSS, keuzelijst en bewaarde keuze', () => {
    const all = files({ styling: 'css', palette: 'bos' })
    for (const id of ['dafkedd', 'neutraal', 'oceaan', 'roos', 'bos', 'terra'])
        assert.ok(all['css/style.css'].includes(`:root[data-palette='${id}']`), id)
    assert.match(all['index.html'], /<select id="palette"[^>]*data-testid="palette"/)
    assert.ok(all['js/main.js'].includes("localStorage.setItem('lui-theme-palette'"))
    // het script in <head> zet ook de bewaarde stijl
    assert.ok(all['index.html'].indexOf('lui-theme-palette') < all['index.html'].indexOf('<body>'))
})

test('plain CSS: schrijft de bestanden, daarna alleen Prettier (zonder Tailwind-plugin)', async () => {
    const dir = temp()
    try {
        const calls = []
        const steps = html.steps({
            projectDir: dir,
            answers: { styling: 'css' },
            exec: async (cmd, args) => calls.push([cmd, ...args].join(' '))
        })
        for (const step of steps) await step.run()
        assert.deepEqual(calls, [
            'npm install --save-dev @playwright/test@latest',
            'npx playwright install chromium',
            'npm install --save-dev prettier@latest',
            'npm run format',
            'npm run check:tests',
            'npx playwright test --update-snapshots=missing'
        ])
        for (const rel of ['index.html', 'css/style.css', 'js/main.js', 'js/i18n.js', '.prettierrc', '.prettierignore', 'playwright.config.mjs', 'e2e/home.spec.mjs', 'e2e/serve.mjs'])
            assert.ok(existsSync(path.join(dir, 'frontend', rel)), rel)
        const prettierrc = JSON.parse(readFileSync(path.join(dir, 'frontend', '.prettierrc'), 'utf8'))
        assert.equal(prettierrc.plugins, undefined)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('Tailwind: installeert tailwindcss en @tailwindcss/cli op @latest en bouwt de CSS', async () => {
    const dir = temp()
    try {
        const calls = []
        const steps = html.steps({
            projectDir: dir,
            answers: { styling: 'tailwind' },
            exec: async (cmd, args, options) => calls.push({ cmd, args, cwd: options.cwd })
        })
        for (const step of steps) await step.run()
        const root = path.join(dir, 'frontend')
        assert.deepEqual(calls, [
            { cmd: 'npm', args: ['install', '--save-dev', 'tailwindcss@latest', '@tailwindcss/cli@latest'], cwd: root },
            { cmd: 'npm', args: ['install', '--save-dev', '@playwright/test@latest'], cwd: root },
            { cmd: 'npx', args: ['playwright', 'install', 'chromium'], cwd: root },
            {
                cmd: 'npm',
                args: ['install', '--save-dev', 'prettier@latest', 'prettier-plugin-tailwindcss@latest'],
                cwd: root
            },
            { cmd: 'npm', args: ['run', 'format'], cwd: root },
            { cmd: 'npm', args: ['run', 'build'], cwd: root },
            { cmd: 'npm', args: ['run', 'check:tests'], cwd: root },
            { cmd: 'npx', args: ['playwright', 'test', '--update-snapshots=missing'], cwd: root }
        ])
        assert.ok(readFileSync(path.join(root, 'package.json'), 'utf8').includes('"build"'))
        // de gebouwde CSS wordt nooit geformatteerd
        assert.match(readFileSync(path.join(root, '.prettierignore'), 'utf8'), /^css\/style\.css$/m)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('een bestaande ./frontend wordt nooit overschreven', async () => {
    const dir = temp()
    try {
        mkdirSync(path.join(dir, 'frontend'))
        const [step] = html.steps({ projectDir: dir, answers: { styling: 'css' }, exec: async () => {} })
        await assert.rejects(step.run(), /bestaat al/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})
