import { test } from 'node:test'
import assert from 'node:assert/strict'
import { devCheckStep } from '../src/devcheck.js'

/** Een nep-dev-server die de gegeven output toont en onthoudt of hij gestopt werd. */
function fakeServer(output = '') {
    const server = { started: [], stopped: false }
    server.start = (cmd, args, options) => {
        server.started.push({ command: [cmd, ...args].join(' '), cwd: options.cwd })
        return { output: () => output, stop: async () => void (server.stopped = true) }
    }
    return server
}

const answer = status => async () => ({ status, text: async () => 'pagina' })

test('npm run dev start en de startpagina geeft 200: in orde, en de server stopt weer', async () => {
    const server = fakeServer()
    await devCheckStep({ root: 'X:/app', start: server.start, fetch: answer(200) }).run()
    assert.deepEqual(server.started, [{ command: 'npm run dev -- -p 3101', cwd: 'X:/app' }])
    assert.equal(server.stopped, true)
})

test('wacht tot de server luistert', async () => {
    let tries = 0
    const fetch = async () => {
        if (++tries < 3) throw new Error('ECONNREFUSED')
        return { status: 200, text: async () => '' }
    }
    await devCheckStep({ root: 'X:/app', start: fakeServer().start, fetch, interval: 1 }).run()
    assert.equal(tries, 3)
})

test('HTTP 500 of een CSS-fout in de output: de stap faalt met de output erbij', async () => {
    const broken = fakeServer('Error: Parsing CSS source code failed\n:is(.x)a {')
    await assert.rejects(
        devCheckStep({ root: 'X:/app', start: broken.start, fetch: answer(500) }).run(),
        /HTTP 500[\s\S]*Parsing CSS/
    )
    assert.equal(broken.stopped, true)
    const cssOnly = fakeServer('Parsing CSS source code failed')
    await assert.rejects(devCheckStep({ root: 'X:/app', start: cssOnly.start, fetch: answer(200) }).run(), /HTTP 200/)
})

test('antwoordt de server nooit: de stap faalt na de wachttijd', async () => {
    const server = fakeServer()
    const fetch = async () => {
        throw new Error('ECONNREFUSED')
    }
    await assert.rejects(
        devCheckStep({ root: 'X:/app', start: server.start, fetch, timeout: 20, interval: 5 }).run(),
        /niet binnen/
    )
    assert.equal(server.stopped, true)
})

test('in de browser: fouten in de console laten de stap falen, en de server stopt weer', async () => {
    const server = fakeServer()
    const visited = []
    const browse = async ({ root, url }) => {
        visited.push({ root, url })
        return ['Encountered a script tag while rendering React component.']
    }
    await assert.rejects(
        devCheckStep({ root: 'X:/app', start: server.start, fetch: answer(200), browse }).run(),
        /console van de browser[\s\S]*Encountered a script tag/
    )
    assert.deepEqual(visited, [{ root: 'X:/app', url: 'http://localhost:3101/' }])
    assert.equal(server.stopped, true)
})

test('in de browser zonder fouten: in orde', async () => {
    await devCheckStep({ root: 'X:/app', start: fakeServer().start, fetch: answer(200), browse: async () => [] }).run()
})

test('ruimt de lege map cache op die Next.js maakt met CI=1, maar nooit een map met inhoud', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const path = await import('node:path')
    const empty = mkdtempSync(path.join(tmpdir(), 'cli-cache-'))
    const full = mkdtempSync(path.join(tmpdir(), 'cli-cache-'))
    try {
        mkdirSync(path.join(empty, 'cache'))
        mkdirSync(path.join(full, 'cache'))
        writeFileSync(path.join(full, 'cache', 'iets.json'), '{}')
        await devCheckStep({ root: empty, start: fakeServer().start, fetch: answer(200) }).run()
        await devCheckStep({ root: full, start: fakeServer().start, fetch: answer(200) }).run()
        assert.equal(existsSync(path.join(empty, 'cache')), false)
        assert.equal(existsSync(path.join(full, 'cache', 'iets.json')), true)
    } finally {
        rmSync(empty, { recursive: true, force: true })
        rmSync(full, { recursive: true, force: true })
    }
})
