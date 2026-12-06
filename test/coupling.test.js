import { test } from 'node:test'
import assert from 'node:assert/strict'
import { API_URL } from '../src/backends/index.js'
import { EXPRESS_FILES } from '../src/backends/express.js'
import { NEST_FILES } from '../src/backends/nestjs.js'
import net from 'node:net'
import { devCheckStep, isPortFree } from '../src/devcheck.js'
import { files as htmlFiles } from '../src/frontends/html.js'
import { intlFiles, LOCALES, MESSAGES } from '../src/frontends/nextjs-intl.js'
import { playwrightFiles } from '../src/playwright.js'

test('de backend draait op http://localhost:3001', () => {
    assert.equal(API_URL, 'http://localhost:3001')
})

test('Next.js met backend: api.ts, de status op de startpagina en de teksten in elke taal', () => {
    const files = intlFiles({ backend: true })
    assert.match(files['src/lib/api.ts'], /process\.env\.NEXT_PUBLIC_API_URL \?\? 'http:\/\/localhost:3001'/)
    assert.match(files['src/app/[locale]/backend-status.tsx'], /fetch\(`\$\{API_URL\}\/api\/health`\)/)
    // met een database meldt /api/health ook de database
    assert.match(files['src/app/[locale]/backend-status.tsx'], /body\.database === 'ok' \? 'databaseOk'/)
    assert.match(files['src/app/[locale]/page.tsx'], /<BackendStatus/)
    for (const locale of LOCALES)
        for (const key of ['backendChecking', 'backendOk', 'backendDown', 'databaseOk', 'databaseDown']) assert.ok(MESSAGES[locale].home[key], `${locale}: ${key}`)
    // zonder backend: niets van dat alles
    const without = intlFiles({})
    assert.ok(!('src/lib/api.ts' in without))
    assert.doesNotMatch(without['src/app/[locale]/page.tsx'], /BackendStatus/)
})

test('HTML met backend: de status, de API in main.js en npm start (de site via http)', () => {
    const files = htmlFiles({ styling: 'css', backend: true })
    assert.match(files['index.html'], /data-testid="backend-status"/)
    assert.match(files['js/main.js'], /const API_URL = 'http:\/\/localhost:3001'/)
    assert.match(files['js/main.js'], /body\.database === 'ok' \? 'databaseOk'/)
    assert.equal(JSON.parse(files['package.json']).scripts.start, 'node e2e/serve.mjs 3000')
    const without = htmlFiles({ styling: 'css' })
    assert.doesNotMatch(without['index.html'], /backend-status/)
    assert.doesNotMatch(without['js/main.js'], /API_URL/)
    assert.deepEqual(JSON.parse(without['package.json']).scripts, {})
})

test('Playwright met backend: start de backend mee en wacht op "verbonden" vóór de screenshots', () => {
    for (const frontend of ['nextjs', 'html']) {
        const files = playwrightFiles({ frontend, messages: { nl: { home: { title: 't', button: 'b' } } }, backend: true })
        const config = files[frontend === 'nextjs' ? 'playwright.config.ts' : 'playwright.config.mjs']
        assert.match(config, /command: 'npm --prefix \.\.\/backend run start:dev'/)
        // de testbackend op een eigen poort (3300), niet op 3001 (je eigen npm run dev)
        assert.match(config, /env: \{ PORT: '3300' \}/)
        assert.match(config, /url: 'http:\/\/localhost:3300\/api\/health'/)
        const spec = files[frontend === 'nextjs' ? 'e2e/home.spec.ts' : 'e2e/home.spec.mjs']
        assert.match(spec, /getByTestId\('backend-status'\)\)\.toHaveAttribute\('data-state', 'ok'\)/)
        // de app spreekt 3001 aan: in de tests gaat dat naar 3300
        assert.ok(spec.includes("context.route('http://localhost:3001/**'"))
        assert.ok(spec.includes(".replace('http://localhost:3001', 'http://localhost:3300')"))
        const without = playwrightFiles({ frontend, messages: { nl: { home: { title: 't', button: 'b' } } } })
        assert.doesNotMatch(Object.values(without).join('\n'), /backend/)
    }
})

test('CORS: online FRONTEND_URL, tijdens het ontwikkelen elke poort op localhost', () => {
    for (const code of [NEST_FILES['src/main.ts'], EXPRESS_FILES['src/app.ts']]) {
        assert.ok(code.includes("process.env.FRONTEND_URL?.split(',')"))
        assert.ok(code.includes(String.raw`/^http:\/\/localhost(:\d+)?$/`))
    }
    const localhost = /^http:\/\/localhost(:\d+)?$/
    assert.ok(localhost.test('http://localhost:3000') && localhost.test('http://localhost:3100'))
    assert.ok(!localhost.test('https://evil.example') && !localhost.test('http://localhost.evil.example'))
})

test('de dev-controle start eerst de backend (of gebruikt die die al draait) en stopt hem daarna', async () => {
    const started = []
    const stopped = []
    let backendUp = false
    const start = (cmd, args, options) => {
        started.push(`${args.join(' ')} @ ${options.cwd}`)
        if (args.includes('start:dev')) backendUp = true
        return { output: () => '', stop: async () => stopped.push(args.join(' ')) }
    }
    const fetch = async url => {
        if (url.includes('/api/health') && !backendUp) throw new Error('ECONNREFUSED')
        return { status: 200, text: async () => 'ok' }
    }
    const options = { root: 'F', backendRoot: 'B', start, fetch, browse: async () => [], interval: 1, portFree: async () => true }
    await devCheckStep(options).run()
    assert.deepEqual(started, ['run start:dev @ B', 'run dev -- -p 3101 @ F'])
    assert.deepEqual(stopped.sort(), ['run dev -- -p 3101', 'run start:dev'])

    // draait de backend al: niet nog eens starten
    started.length = 0
    await devCheckStep(options).run()
    assert.deepEqual(started, ['run dev -- -p 3101 @ F'])
})

test('de dev-controle wacht tot de backend van de Playwright-tests gestopt is (poort 3001 even nog bezet)', async () => {
    const started = []
    let backendUp = false
    let busy = 3
    const start = (cmd, args) => {
        started.push(args.join(' '))
        if (args.includes('start:dev')) backendUp = true
        return { output: () => '', stop: async () => {} }
    }
    const fetch = async url => {
        if (url.includes('/api/health') && !backendUp) throw new Error('ECONNREFUSED')
        return { status: 200, text: async () => 'ok' }
    }
    // de poort is de eerste drie keer nog bezet, daarna vrij
    const portFree = async () => busy-- <= 0
    await devCheckStep({ root: 'F', backendRoot: 'B', start, fetch, browse: async () => [], interval: 1, portFree }).run()
    assert.deepEqual(started, ['run start:dev', 'run dev -- -p 3101'])

    // blijft de poort bezet (een ander programma): een duidelijke fout, niets gestart
    started.length = 0
    backendUp = false
    const step = devCheckStep({ root: 'F', backendRoot: 'B', start, fetch, interval: 1, portFree: async () => false, portWait: 20 })
    await assert.rejects(step.run(), /poort 3001 is bezet door een ander programma/)
    assert.deepEqual(started, [])
})

test('isPortFree: vrij of bezet', async () => {
    const server = net.createServer().listen(0)
    await new Promise(resolve => server.once('listening', resolve))
    const { port } = server.address()
    assert.equal(await isPortFree(port), false)
    await new Promise(resolve => server.close(resolve))
    assert.equal(await isPortFree(port), true)
})
