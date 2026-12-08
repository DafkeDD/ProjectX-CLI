import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { backendCheckStep } from '../src/backend-check.js'
import { createArgs, nestjs, PORT } from '../src/backends/nestjs.js'
import { DEV_PACKAGES, express } from '../src/backends/express.js'

const temp = () => mkdtempSync(path.join(tmpdir(), 'projectx-backend-'))

test('nest new: laatste versie, ./backend, npm, zonder git en zonder vragen', () => {
    const args = createArgs()
    assert.deepEqual(args.slice(0, 4), ['--yes', '@nestjs/cli@latest', 'new', 'backend'])
    for (const flag of ['--skip-git', '--strict', '--no-interactive', '--no-observe', '--skip-skills'])
        assert.ok(args.includes(flag), flag)
    assert.equal(args[args.indexOf('--package-manager') + 1], 'npm')
})

test('NestJS: installeren, eigen bestanden, Prettier, controle en de dev-server', async () => {
    const dir = temp()
    try {
        const calls = []
        const exec = async (cmd, args, options) => {
            calls.push(`${[cmd, ...args].join(' ')} @ ${path.relative(dir, options.cwd) || '.'}`)
            // nest new maakt de map
            if (args.includes('new')) {
                mkdirSync(path.join(dir, 'backend', 'src'), { recursive: true })
                writeFileSync(path.join(dir, 'backend', 'package.json'), '{"scripts":{"start:dev":"nest start --watch"}}')
            }
        }
        const started = []
        const start = (cmd, args, options) => {
            started.push({ cmd, args, options })
            return { output: () => '', stop: async () => {} }
        }
        const fetch = async () => ({ status: 200, text: async () => '{"status":"ok"}' })
        const steps = nestjs.steps({ projectDir: dir, answers: {}, exec, start, fetch })
        for (const step of steps) await step.run()

        assert.deepEqual(calls, [
            `npx ${createArgs().join(' ')} @ .`,
            'npm run check:api @ backend',
            'npm install --save-dev prettier@latest @ backend',
            'npm run format @ backend',
            'npm run build @ backend',
            'npm run lint @ backend',
            'npm run test @ backend',
            'npm run test:e2e @ backend'
        ])
        const root = path.join(dir, 'backend')
        const main = readFileSync(path.join(root, 'src/main.ts'), 'utf8')
        assert.match(main, new RegExp(`process\\.env\\.PORT \\?\\? ${PORT}`))
        assert.match(main, /enableCors/)
        assert.match(readFileSync(path.join(root, 'src/app.module.ts'), 'utf8'), /HealthController/)
        for (const rel of ['src/health/health.controller.ts', 'src/health/health.controller.spec.ts', 'test/health.e2e-spec.ts'])
            assert.ok(existsSync(path.join(root, rel)), rel)
        assert.match(readFileSync(path.join(root, '.prettierignore'), 'utf8'), /^dist$/m)
        // npm run dev, net als de frontend
        assert.equal(JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts.dev, 'nest start --watch')
        // de dev-server op een eigen poort
        assert.deepEqual(started[0].args, ['run', 'start:dev'])
        assert.equal(started[0].options.env.PORT, '3201')
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('NestJS: een bestaande ./backend wordt nooit overschreven', async () => {
    const dir = temp()
    try {
        mkdirSync(path.join(dir, 'backend'))
        const [step] = nestjs.steps({ projectDir: dir, answers: {}, exec: async () => {} })
        await assert.rejects(step.run(), /bestaat al/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('de controle van de backend: wacht tot de server luistert, faalt op een fout antwoord', async () => {
    const server = { output: () => 'Nest application successfully started', stop: async () => {} }
    let tries = 0
    const slow = async () => {
        if (++tries < 3) throw new Error('ECONNREFUSED')
        return { status: 200, text: async () => '{"status":"ok"}' }
    }
    await backendCheckStep({ root: '.', start: () => server, fetch: slow, interval: 1 }).run()
    assert.equal(tries, 3)

    const broken = async () => ({ status: 404, text: async () => 'Not Found' })
    await assert.rejects(
        backendCheckStep({ root: '.', start: () => server, fetch: broken, interval: 1 }).run(),
        /\/api\/health geeft HTTP 404/
    )
    await assert.rejects(
        backendCheckStep({
            root: '.',
            start: () => server,
            fetch: async () => {
                throw new Error('ECONNREFUSED')
            },
            timeout: 20,
            interval: 1
        }).run(),
        /antwoordde niet binnen/
    )
})

test('Express: eigen bestanden, pakketten op @latest, Prettier, controle en de dev-server', async () => {
    const dir = temp()
    try {
        const calls = []
        const exec = async (cmd, args, options) => calls.push(`${[cmd, ...args].join(' ')} @ ${path.relative(dir, options.cwd)}`)
        const started = []
        const start = (cmd, args, options) => {
            started.push({ args, options })
            return { output: () => '', stop: async () => {} }
        }
        const fetch = async () => ({ status: 200, text: async () => '{"status":"ok"}' })
        for (const step of express.steps({ projectDir: dir, answers: {}, exec, start, fetch })) await step.run()

        assert.deepEqual(calls, [
            'npm install express@latest cors@latest @ backend',
            `npm install --save-dev ${DEV_PACKAGES.join(' ')} @ backend`,
            'npm run check:api @ backend',
            'npm install --save-dev prettier@latest @ backend',
            'npm run format @ backend',
            'npm run build @ backend',
            'npm run lint @ backend',
            'npm run test @ backend'
        ])
        assert.ok(DEV_PACKAGES.every(name => name.endsWith('@latest')))
        const root = path.join(dir, 'backend')
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.type, 'module')
        assert.equal(pkg.scripts['start:dev'], 'tsx watch src/server.ts')
        assert.equal(pkg.scripts.dev, 'tsx watch src/server.ts')
        assert.ok(readFileSync(path.join(root, 'src/server.ts'), 'utf8').includes(`process.env.PORT ?? ${PORT}`))
        assert.match(readFileSync(path.join(root, 'src/app.ts'), 'utf8'), /cors\(/)
        for (const rel of ['src/routes/health.ts', 'test/app.test.ts', 'tsconfig.json', '.gitignore'])
            assert.ok(existsSync(path.join(root, rel)), rel)
        assert.deepEqual(started[0].args, ['run', 'start:dev'])
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('Express: een bestaande ./backend wordt nooit overschreven', async () => {
    const dir = temp()
    try {
        mkdirSync(path.join(dir, 'backend'))
        const [step] = express.steps({ projectDir: dir, answers: {}, exec: async () => {} })
        await assert.rejects(step.run(), /bestaat al/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})
