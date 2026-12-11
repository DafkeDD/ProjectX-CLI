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
const UI = 'ProjectX UI installeren?'
const STYLE = 'Welke stijl?'
const BACKEND = 'Welke backend wil je installeren?'
const PUSH = 'Wil je het project naar een repo pushen?'
const DATABASE = 'Welke database wil je gebruiken?'
const OIDC = 'Wil je aanmelden via een OIDC-server (Pasport)?'
const TERRAFORM = 'Wil je een Terraform-script (Docker) aanmaken?'

/** Zonder backend of push in `answers`: geen backend, niet pushen. `steps` krijgt alle stappen die uitgevoerd zouden worden. */
const run = (answers, lines = [], steps = []) => {
    const prompts = fakePrompts({ [BACKEND]: 'none', [DATABASE]: 'none', [OIDC]: 'none', [TERRAFORM]: 'no', [PUSH]: 'none', ...answers })
    return main({
        projectDir: 'X:/test',
        execute: async all => steps.push(...all),
        prompts,
        log: line => lines.push(line)
    }).then(result => ({ ...result, asked: prompts.asked.map(item => item.message), prompts, lines, steps }))
}

test('de eerste vraag is welke frontend: Next.js of HTML', async () => {
    const { prompts } = await run({ [FRONTEND]: 'nextjs', [STYLING]: 'tailwind', [UI]: 'no', [STYLE]: 'dafkedd' })
    assert.equal(prompts.asked[0].message, FRONTEND)
    assert.deepEqual(
        prompts.asked[0].choices.map(choice => choice.value),
        ['nextjs', 'html']
    )
})

test('Next.js: frontend, dan plain CSS of Tailwind, dan de stijl (ProjectX UI is verplicht, geen vraag)', async () => {
    const { prompts, asked, answers } = await run({ [FRONTEND]: 'nextjs', [STYLING]: 'css', [STYLE]: 'oceaan' })
    assert.deepEqual(asked, [FRONTEND, STYLING, STYLE, BACKEND, OIDC, TERRAFORM, PUSH])
    assert.ok(!asked.includes(UI))
    assert.equal(answers.ui, true)
    assert.deepEqual(
        prompts.asked[1].choices.map(choice => choice.value),
        ['tailwind', 'css']
    )
    assert.match(prompts.asked[1].choices[0].name, /laatste versie/)
    // de kleurthema's van ProjectX UI, DafkeDD eerst (standaard)
    assert.deepEqual(
        prompts.asked[2].choices.map(choice => choice.value),
        ['dafkedd', 'neutraal', 'oceaan', 'roos', 'bos', 'terra']
    )
})

test('HTML: geen ProjectX UI-vraag (de projectx-ui CLI kopieert React-componenten)', async () => {
    const lines = []
    const result = await run({ [FRONTEND]: 'html', [STYLING]: 'css', [STYLE]: 'bos' }, lines)
    assert.deepEqual(result.asked, [FRONTEND, STYLING, STYLE, BACKEND, OIDC, TERRAFORM, PUSH])
    assert.equal(result.frontend, frontends.html)
    assert.equal(result.answers.styling, 'css')
    assert.equal(result.answers.palette, 'bos')
    assert.ok(lines.some(line => line.includes('Stijl: Bos')))
    assert.ok(lines.some(line => line.includes('index.html')))
})

test('de keuzes worden teruggegeven en gemeld', async () => {
    for (const [styling, label] of [
        ['tailwind', 'Tailwind CSS'],
        ['css', 'Plain CSS']
    ]) {
        const lines = []
        const result = await run({ [FRONTEND]: 'nextjs', [STYLING]: styling, [STYLE]: 'roos' }, lines)
        assert.equal(result.frontend, frontends.nextjs)
        assert.equal(result.answers.styling, styling)
        assert.equal(result.answers.ui, true)
        assert.ok(lines.some(line => line.includes('Next.js')))
        assert.ok(lines.some(line => line.includes(label)))
        assert.ok(lines.some(line => line.includes('EN, NL, FR, DE')))
        assert.ok(lines.some(line => line.includes('Stijl: Roos')))
        assert.ok(lines.some(line => line.includes('src/components/ui')))
        assert.ok(lines.some(line => line.includes('Design: verplicht')))
    }
})

test('na de frontend: welke backend (NestJS, Express of geen)', async () => {
    const { prompts, backend, steps } = await run({ [FRONTEND]: 'html', [STYLING]: 'css', [STYLE]: 'bos' })
    const question = prompts.asked.find(item => item.message === BACKEND)
    assert.deepEqual(
        question.choices.map(choice => choice.value),
        ['nestjs', 'express', 'none']
    )
    assert.equal(backend, null)
    assert.ok(!steps.some(step => step.title.includes('NestJS')))
})

test('met NestJS: eerst de backend, dan de frontend (gekoppeld); startregels voor allebei', async () => {
    const lines = []
    const steps = []
    const result = await run({ [FRONTEND]: 'html', [STYLING]: 'css', [STYLE]: 'bos', [BACKEND]: 'nestjs' }, lines, steps)
    assert.equal(result.backend.id, 'nestjs')
    // met een backend: de databasevraag, meteen na de backend
    assert.equal(result.asked[result.asked.indexOf(BACKEND) + 1], DATABASE)
    assert.equal(result.database, null)
    // de frontend weet dat er een backend is (de startpagina spreekt hem aan)
    assert.equal(result.answers.backend, 'nestjs')
    const titles = steps.map(step => step.title)
    assert.match(titles[0], /NestJS installeren/)
    assert.ok(titles.findIndex(title => title.includes('HTML-site maken')) > titles.findIndex(title => title.includes('/api/health')))
    assert.ok(lines.some(line => line.includes('npm start')))
    assert.ok(lines.some(line => line.includes('NestJS geïnstalleerd in')))
    assert.ok(lines.some(line => line.includes('Starten (NestJS, eigen terminal)')))
    assert.ok(lines.some(line => line.includes('npm run dev')))
})

test('de schil zoals Pasport: accent-tooltips bij een ingeklapte zijbalk, de bel van ProjectX UI (xs), het account met naam en e-mail', async () => {
    const { shellFiles } = await import('../src/frontends/nextjs-shell.js')
    const files = shellFiles({ backend: true })
    assert.match(files['src/components/app/app-frame.tsx'], /<Sidebar hideCollapse tooltipTone='accent'/)
    const bell = files['src/components/app/notification-bell.tsx']
    assert.match(bell, /from '@\/components\/ui\/notification-bell'/)
    assert.match(bell, /size='xs'/)
    assert.match(bell, /data-unread=\{unread\}/)
    const account = files['src/components/app/account-menu.tsx']
    assert.match(account, /styles\.userName/)
    assert.match(account, /styles\.userEmail/)
    assert.match(account, /name='chevronDown'/)
})
