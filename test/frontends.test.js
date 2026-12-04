import { test } from 'node:test'
import assert from 'node:assert/strict'
import { main } from '../src/index.js'
import { frontends } from '../src/frontends/index.js'

/** Antwoordt op de vragen zonder toetsenbord (antwoord per vraag) en onthoudt wat er gevraagd werd. */
function fakePrompts(answers) {
    const asked = []
    return {
        asked,
        select: async config => {
            asked.push(config)
            assert.ok(config.message in answers, `onverwachte vraag: ${config.message}`)
            return answers[config.message]
        }
    }
}

const FRONTEND = 'Welke frontend wil je installeren?'
const STYLING = 'Plain CSS of Tailwind?'

test('de eerste vraag is welke frontend: Next.js of HTML', async () => {
    const prompts = fakePrompts({ [FRONTEND]: 'nextjs', [STYLING]: 'tailwind' })
    await main({ projectDir: 'X:/test', execute: async () => {}, prompts, log: () => {} })
    assert.equal(prompts.asked[0].message, FRONTEND)
    assert.deepEqual(
        prompts.asked[0].choices.map(choice => choice.value),
        ['nextjs', 'html']
    )
})

test('na HTML komt ook de vraag plain CSS of Tailwind', async () => {
    const prompts = fakePrompts({ [FRONTEND]: 'html', [STYLING]: 'css' })
    const lines = []
    const result = await main({ projectDir: 'X:/test', execute: async () => {}, prompts, log: line => lines.push(line) })
    assert.equal(prompts.asked[1].message, STYLING)
    assert.equal(result.frontend, frontends.html)
    assert.equal(result.answers.styling, 'css')
    assert.ok(lines.some(line => line.includes('index.html')))
})

test('na de frontend komt de vraag plain CSS of Tailwind', async () => {
    const prompts = fakePrompts({ [FRONTEND]: 'nextjs', [STYLING]: 'css' })
    await main({ projectDir: 'X:/test', execute: async () => {}, prompts, log: () => {} })
    assert.equal(prompts.asked.length, 2)
    assert.equal(prompts.asked[1].message, STYLING)
    assert.deepEqual(
        prompts.asked[1].choices.map(choice => choice.value),
        ['tailwind', 'css']
    )
    assert.match(prompts.asked[1].choices[0].name, /laatste versie/)
})

test('de keuzes worden teruggegeven en gemeld', async () => {
    for (const [styling, label] of [
        ['tailwind', 'Tailwind CSS'],
        ['css', 'Plain CSS']
    ]) {
        const lines = []
        const result = await main({
            projectDir: 'X:/test', execute: async () => {},
            prompts: fakePrompts({ [FRONTEND]: 'nextjs', [STYLING]: styling }),
            log: line => lines.push(line)
        })
        assert.equal(result.frontend, frontends.nextjs)
        assert.equal(result.answers.styling, styling)
        assert.ok(lines.some(line => line.includes('Next.js')))
        assert.ok(lines.some(line => line.includes(label)))
    }
})
