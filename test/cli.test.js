import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url))
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })

test('--version en -v tonen de versie uit package.json', () => {
    for (const flag of ['--version', '-v']) {
        const result = run(flag)
        assert.equal(result.status, 0)
        assert.equal(result.stdout.trim(), version)
    }
})

test('package.json heeft geen BOM (anders faalt elke start)', () => {
    const raw = readFileSync(new URL('../package.json', import.meta.url))
    assert.notDeepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf])
})

test("--help toont de commando's", () => {
    const result = run('--help')
    assert.equal(result.status, 0)
    assert.match(result.stdout, /projectx --version/)
})

test('een onbekend commando geeft de hulp en exit code 1', () => {
    const result = run('bestaatniet')
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Onbekend commando "bestaatniet"/)
})

test('zonder argument start de wizard', async () => {
    const { main } = await import('../src/index.js')
    const lines = []
    await main({ projectDir: 'X:/test', execute: async () => {}, prompts: {
            select: async ({ message }) =>
                message.startsWith('Welke frontend') ? 'nextjs' : message.startsWith('ProjectX UI') ? 'no' : message.startsWith('Wil je het project') ? 'none' : message.startsWith('Waar wil je deployen') ? 'none' : 'tailwind'
        }, log: line => lines.push(line) })
    assert.ok(lines.some(line => line.includes('X:/test')))
})
