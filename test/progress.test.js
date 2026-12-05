import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatTime, HIDE_CURSOR, NO_WRAP, progressOf, renderBar, runSteps, SHOW_CURSOR, WRAP } from '../src/progress.js'

// eslint-disable-next-line no-control-regex
const plain = text => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')

test('tijd: seconden, daarna minuten', () => {
    assert.equal(formatTime(9.7), '9s')
    assert.equal(formatTime(75), '1m 15s')
})

test('de balk: gevuld volgens de voortgang, met percentage, titel en tijd', () => {
    const line = plain(renderBar({ fraction: 0.5, title: 'Prettier', seconds: 12, width: 10 }))
    assert.equal(line, '█████░░░░░  50%  Prettier  12s')
    assert.match(plain(renderBar({ fraction: 2, title: 'x', seconds: 0, width: 4 })), /^████ 100%/)
})

test('voortgang: afgewerkte stappen plus een deel van de huidige, nooit voorbij de huidige stap', () => {
    const weights = [10, 30, 60]
    assert.equal(progressOf(weights, 0, 0), 0)
    assert.equal(progressOf(weights, 1, 0), 0.1)
    assert.equal(progressOf(weights, 1, 15), 0.25)
    assert.equal(progressOf(weights, 1, 999), (10 + 30 * 0.95) / 100)
})

/** Een nep-terminal die alles onthoudt wat er geschreven wordt. */
const terminal = () => {
    const stream = { isTTY: true, columns: 100, output: '', write: text => (stream.output += text) }
    return stream
}

test('in een terminal: één balk die zich bijwerkt (geen regel per stap), en op het einde "Klaar"', async () => {
    const stream = terminal()
    const ran = []
    await runSteps(
        [
            { title: 'Stap een', seconds: 1, run: async () => ran.push(1) },
            { title: 'Stap twee', seconds: 3, run: async () => ran.push(2) }
        ],
        { stream, log: () => assert.fail('geen losse regels in een terminal') }
    )
    assert.deepEqual(ran, [1, 2])
    const lines = plain(stream.output).split('\n')
    assert.equal(lines.length, 2, 'alles op één regel, plus de slotregel')
    assert.match(lines[0], /Stap een[\s\S]*Stap twee[\s\S]*100%  Klaar/)
    assert.ok(stream.output.endsWith('\x1b[?25h'), 'de cursor komt terug')
})

test('een te brede regel springt nooit naar een nieuwe regel (autowrap uit, daarna terug aan)', async () => {
    const stream = terminal()
    stream.columns = 90
    const title = 'Controle: npm run dev zonder fouten (ook in de browser)'
    await runSteps([{ title, run: async () => {} }], { stream, log: () => {} })
    assert.ok(stream.output.startsWith(`${HIDE_CURSOR}${NO_WRAP}`), 'autowrap uit tijdens de balk')
    assert.ok(stream.output.endsWith(`${WRAP}${SHOW_CURSOR}`), 'autowrap terug aan')
    // ook als █ en ░ twee cellen breed zijn, past de regel (balk dubbel geteld)
    const drawn = plain(stream.output).split('\r').find(line => line.includes('Controle'))
    const cells = [...drawn].reduce((sum, char) => sum + ('█░'.includes(char) ? 2 : 1), 0)
    assert.ok(cells <= 90, `${cells} cellen in een terminal van 90`)
})

test('zonder terminal (logbestand, CI): één regel per stap', async () => {
    const lines = []
    await runSteps([{ title: 'Stap een', run: async () => {} }], {
        stream: { isTTY: false },
        log: line => lines.push(plain(line))
    })
    assert.deepEqual(lines, ['[1/1] Stap een ...'])
})

test('een stap faalt: ✖ met de stap, de fout gaat door en de cursor komt terug', async () => {
    const stream = terminal()
    await assert.rejects(
        runSteps([{ title: 'Kapot', run: async () => Promise.reject(new Error('oei')) }], { stream }),
        /oei/
    )
    assert.match(plain(stream.output), /✖ Kapot\n$/)
    assert.ok(stream.output.endsWith('\x1b[?25h'))
})
