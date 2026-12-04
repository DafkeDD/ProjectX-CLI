import { test } from 'node:test'
import assert from 'node:assert/strict'
import { main } from '../src/index.js'
import { frontends } from '../src/frontends/index.js'

/** Antwoordt op de vragen zonder toetsenbord en onthoudt wat er gevraagd werd. */
function fakePrompts(answer) {
    const asked = []
    return {
        asked,
        select: async config => {
            asked.push(config)
            return answer
        }
    }
}

test('de eerste vraag is welke frontend, met alleen Next.js', async () => {
    const prompts = fakePrompts('nextjs')
    await main({ projectDir: 'X:/test', prompts, log: () => {} })
    assert.equal(prompts.asked.length, 1)
    assert.equal(prompts.asked[0].message, 'Welke frontend wil je installeren?')
    assert.deepEqual(
        prompts.asked[0].choices.map(choice => choice.value),
        ['nextjs']
    )
})

test('de gekozen frontend wordt teruggegeven en gemeld', async () => {
    const lines = []
    const result = await main({ projectDir: 'X:/test', prompts: fakePrompts('nextjs'), log: line => lines.push(line) })
    assert.equal(result.frontend, frontends.nextjs)
    assert.ok(lines.some(line => line.includes('Next.js')))
})
