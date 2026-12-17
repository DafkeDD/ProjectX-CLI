import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { main } from '../src/index.js'
import { claudeMd, PR_TEMPLATE, ticketFiles, ticketsStep, withTicketRules, writeTicketRules } from '../src/tickets.js'

const tmp = () => mkdtempSync(path.join(tmpdir(), 'projectx-tickets-'))

test('writeTicketRules: CLAUDE.md, de issue-sjablonen, het PR-sjabloon en de controle Ticket in de hoofdmap', async () => {
    const dir = tmp()
    try {
        await writeTicketRules({ projectDir: dir })
        for (const file of Object.keys(await ticketFiles())) assert.ok(existsSync(path.join(dir, file)), file)
        const rules = readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')
        assert.match(rules, /Geen wijziging zonder ticket/)
        assert.match(rules, /Branch vanaf `developer`/)
        assert.match(rules, /`npm test` in de hoofdmap slaagt vóór elke commit/)
        assert.equal(readFileSync(path.join(dir, '.github/ISSUE_TEMPLATE/config.yml'), 'utf8'), 'blank_issues_enabled: false\n')
        assert.match(readFileSync(path.join(dir, '.github/ISSUE_TEMPLATE/functie.yml'), 'utf8'), /label: Acceptatiecriteria/)
        assert.match(readFileSync(path.join(dir, '.github/ISSUE_TEMPLATE/fout.yml'), 'utf8'), /label: Acceptatiecriteria/)
        assert.match(readFileSync(path.join(dir, '.github/pull_request_template.md'), 'utf8'), /^Closes #/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('een bestaande CLAUDE.md houdt zijn inhoud en krijgt de regels maar één keer', async () => {
    const dir = tmp()
    try {
        writeFileSync(path.join(dir, 'CLAUDE.md'), '# Mijn project\n\nEigen regel.\n')
        await writeTicketRules({ projectDir: dir })
        await writeTicketRules({ projectDir: dir })
        const text = readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')
        assert.ok(text.startsWith('# Mijn project\n\nEigen regel.\n\n'))
        assert.equal(text.split('Geen wijziging zonder ticket').length, 2)
        assert.equal(withTicketRules('', 'x'), 'x')
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('claudeMd: de branch en de docsregel zijn instelbaar (develop voor KidiCare, docs.dafkedd.be)', () => {
    const text = claudeMd({ dev: 'develop', docs: 'Werk docs.dafkedd.be bij.' })
    assert.match(text, /Branch vanaf `develop`/)
    assert.match(text, /`develop` → `qa` → `acc` → `main`/)
    assert.match(text, /- Werk docs\.dafkedd\.be bij\./)
})

test('het PR-sjabloon heeft de checklist: tests, check:tests, check:api, check:design, docs, schermafdrukken', () => {
    for (const item of ['npm test', 'check:tests', 'check:api', 'check:design', 'Documentatie', 'Schermafdrukken'])
        assert.match(PR_TEMPLATE, new RegExp(`- \\[ \\] .*${item.replace(':', '\\:')}`))
})

/** Draait het script van de controle Ticket (bash) met een nagebootste gh. */
async function checkTicket({ body, head = '12-iets', draft = 'false', issue = { title: 'Iets', body: '### Acceptatiecriteria\n\n- [ ] Klaar als het werkt' } }) {
    const files = await ticketFiles()
    const workflow = files['.github/workflows/ticket.yml']
    const script = workflow
        .split('run: |\n')[1]
        .split('\n\n    sluiten:')[0]
        .split('\n')
        .map(line => line.replace(/^ {18}/, ''))
        .join('\n')
    const dir = tmp()
    try {
        const bin = path.join(dir, 'bin')
        spawnSync('mkdir', [bin])
        writeFileSync(path.join(dir, 'issue.json'), JSON.stringify(issue ?? {}))
        writeFileSync(
            path.join(bin, 'gh'),
            `#!/bin/bash\n${issue ? `cat "${path.join(dir, 'issue.json')}"` : 'exit 1'}\n`,
            { mode: 0o755 }
        )
        const result = spawnSync('bash', ['-e', '-c', script], {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, BODY: body, HEAD: head, DRAFT: draft, REPO: 'o/r' }
        })
        return { status: result.status, out: result.stdout + result.stderr }
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
}

const hasJq = spawnSync('jq', ['--version']).status === 0

test('controle Ticket: faalt zonder "Closes #n", slaagt met een ticket met criteria en alles afgevinkt', { skip: !hasJq && 'jq ontbreekt' }, async () => {
    assert.equal((await checkTicket({ body: 'geen ticket' })).status, 1)
    const ok = await checkTicket({ body: 'Closes #12\r\n\r\n- [x] getest\r\n- [x] n.v.t. docs' })
    assert.equal(ok.status, 0, ok.out)
    assert.match(ok.out, /Ticket #12: Iets/)
    const open = await checkTicket({ body: 'Closes #12\n\n- [x] getest\n- [ ] docs' })
    assert.equal(open.status, 1)
    assert.match(open.out, /- \[ \] docs/)
    assert.equal((await checkTicket({ body: 'Closes #12\n\n- [ ] docs', draft: 'true' })).status, 0)
    assert.equal((await checkTicket({ body: 'Closes #12', issue: { title: 'x', body: 'geen criteria' } })).status, 1)
    assert.equal((await checkTicket({ body: 'Closes #12', issue: null })).status, 1)
    assert.equal((await checkTicket({ body: 'Closes #12', issue: { title: 'x', body: '- [ ] a', pull_request: {} } })).status, 1)
    assert.equal((await checkTicket({ body: '', head: 'developer' })).status, 0)
})

test('de wizard zet de ticketregels altijd, na de frontend, zonder vraag', async () => {
    const executed = []
    const asked = []
    await main({
        projectDir: 'X:/test',
        prompts: {
            select: async ({ message }) => {
                asked.push(message)
                if (message.startsWith('Welke frontend')) return 'html'
                if (message.startsWith('Plain CSS')) return 'css'
                if (message.startsWith('Welke stijl')) return 'bos'
                return 'none'
            }
        },
        execute: async steps => executed.push(...steps.map(step => step.title)),
        log: () => {},
        oidcApi: { askOidc: async () => null, pasportSteps: () => [] },
        terraformApi: { askTerraform: async () => null, terraformSteps: () => [] }
    })
    assert.equal(executed.at(-1), ticketsStep({ projectDir: 'X:/test' }).title)
    assert.ok(!asked.some(message => /ticket/i.test(message)))
})
