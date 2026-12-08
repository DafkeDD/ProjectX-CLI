import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createArgs, nextjs, tailwindPackages } from '../src/frontends/nextjs.js'
import { quote } from '../src/runner.js'

test('create-next-app@latest in ./frontend, met Tailwind of zonder', () => {
    const tailwind = createArgs({ styling: 'tailwind' })
    assert.ok(tailwind.includes('create-next-app@latest'))
    assert.equal(tailwind[tailwind.indexOf('create-next-app@latest') + 1], 'frontend')
    assert.ok(tailwind.includes('--tailwind') && !tailwind.includes('--no-tailwind'))

    const css = createArgs({ styling: 'css' })
    assert.ok(css.includes('--no-tailwind') && !css.includes('--tailwind'))
})

test('alle keuzes staan expliciet vast (opgeslagen voorkeuren tellen niet mee)', () => {
    for (const flag of ['--ts', '--app', '--src-dir', '--eslint', '--use-npm', '--disable-git', '--no-agent-feedback'])
        assert.ok(createArgs({ styling: 'css' }).includes(flag), flag)
})

test('de stap roept npx create-next-app aan in de projectmap', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-'))
    try {
        const calls = []
        const steps = nextjs.steps({
            projectDir: dir,
            answers: { styling: 'css' },
            exec: async (cmd, args, options) => calls.push({ cmd, args, options })
        })
        assert.deepEqual(
            steps.map(step => step.title),
            [
                'Next.js installeren in ./frontend (Plain CSS)',
                'next-intl installeren (EN, NL, FR, DE)',
                'Playwright installeren (tests + Chromium)',
                'Prettier installeren en instellen',
                'Alles formatteren met Prettier',
                'Controle: npm run dev zonder fouten (ook in de browser)',
                'Elke knop heeft een test (npm run check:tests)',
                'Zelftest: elke taal, desktop en gsm, met screenshots'
            ]
        )
        await steps[0].run()
        assert.equal(calls[0].cmd, 'npx')
        assert.deepEqual(calls[0].args, createArgs({ styling: 'css' }))
        assert.equal(calls[0].options.cwd, dir)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('met Tailwind komen alle Tailwind-pakketten daarna op @latest', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-'))
    try {
        const calls = []
        const exec = async (cmd, args, options) => {
            calls.push({ cmd, args, options })
            // doet alsof create-next-app de frontend maakte
            if (cmd === 'npx' && args.includes('create-next-app@latest')) {
                mkdirSync(path.join(dir, 'frontend'))
                writeFileSync(
                    path.join(dir, 'frontend', 'package.json'),
                    JSON.stringify({
                        dependencies: { next: '16.5.0', '@tailwindcss/turbopack': '4.3.3' },
                        devDependencies: { tailwindcss: '4.3.3', typescript: '^5' }
                    })
                )
                writeFileSync(path.join(dir, 'frontend', 'next.config.ts'), 'export default nextConfig\n')
            }
        }
        // nep-dev-server: start niets, antwoordt meteen 200
        const started = []
        const start = (cmd, args) => {
            started.push([cmd, ...args].join(' '))
            return { output: () => '', stop: async () => {} }
        }
        const fetch = async () => ({ status: 200, text: async () => '' })
        const steps = nextjs.steps({ projectDir: dir, answers: { styling: 'tailwind' }, exec, start, fetch })
        for (const step of steps) await step.run()
        assert.deepEqual(started, ['npm run dev -- -p 3101'])
        const root = path.join(dir, 'frontend')
        assert.deepEqual(
            calls.map(call => [call.cmd, ...call.args].join(' ')),
            [
                `npx ${createArgs({ styling: 'tailwind' }).join(' ')}`,
                'npm install @tailwindcss/turbopack@latest tailwindcss@latest',
                'npm install next-intl@latest',
                'npm install --save-dev @playwright/test@latest',
                'npx playwright install chromium',
                'npm install --save-dev prettier@latest prettier-plugin-tailwindcss@latest',
                'npm run format',
                'npm run check:tests',
                'npx playwright test --update-snapshots=missing'
            ]
        )
        assert.ok(calls.slice(1).every(call => call.options.cwd === root))
        const prettierrc = JSON.parse(readFileSync(path.join(root, '.prettierrc'), 'utf8'))
        assert.deepEqual(prettierrc.plugins, ['prettier-plugin-tailwindcss'])
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts.format, 'prettier --write .')
        assert.equal(pkg.scripts['test:e2e'], 'playwright test')
        assert.ok(existsSync(path.join(root, 'e2e/home.spec.ts')))
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('een bestaande ./frontend wordt nooit overschreven', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-'))
    try {
        mkdirSync(path.join(dir, 'frontend'))
        let called = false
        const [step] = nextjs.steps({ projectDir: dir, answers: { styling: 'css' }, exec: async () => (called = true) })
        await assert.rejects(step.run(), /bestaat al/)
        assert.equal(called, false)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('tailwindPackages vindt tailwindcss en @tailwindcss/*, niets anders', () => {
    assert.deepEqual(
        tailwindPackages({
            dependencies: { next: '1', '@tailwindcss/postcss': '4' },
            devDependencies: { tailwindcss: '4', 'tailwind-merge': '3' }
        }),
        ['@tailwindcss/postcss', 'tailwindcss']
    )
    assert.deepEqual(tailwindPackages({}), [])
})

test('quote laat gewone argumenten met rust en zet de rest tussen aanhalingstekens', () => {
    assert.equal(quote('@/*'), '@/*')
    assert.equal(quote('create-next-app@latest'), 'create-next-app@latest')
    assert.equal(quote('C:\\Mijn map'), '"C:\\Mijn map"')
})
