import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { askPush, pushSteps, REPO_NAME, repoUrl, suggestName } from '../src/github.js'
import { DEFAULT_PROMPTS, main } from '../src/index.js'
import { run } from '../src/runner.js'

const PUSH = 'Wil je het project naar een repo pushen?'
const NAME = 'Hoe wil je de repo noemen?'

/** Een nagebootste gh: ingelogd als DafkeDD; `bestaat` bestaat al op GitHub. */
const fakeGh = (calls = []) => async (cmd, args) => {
    calls.push([cmd, ...args].join(' '))
    if (args[0] === 'api') return 'DafkeDD\n'
    if (args[0] === 'repo' && args[1] === 'view' && args[2] === 'DafkeDD/bestaat') return '{}'
    if (args[0] === 'repo' && args[1] === 'view') throw new Error('Could not resolve to a Repository')
    return ''
}

test('de keuze: GitHub of niet pushen', async () => {
    let question
    const push = await askPush({
        projectDir: 'X:/mijn project',
        prompts: { select: async config => ((question = config), 'none') },
        exec: async () => assert.fail('niet pushen: gh wordt niet aangeroepen')
    })
    assert.equal(push, null)
    assert.equal(question.message, PUSH)
    assert.deepEqual(
        question.choices.map(choice => choice.value),
        ['github', 'none']
    )
})

test('GitHub: de naam zelf invullen (voorstel uit de map), en ze moet geldig en nog vrij zijn', async () => {
    let input
    const push = await askPush({
        projectDir: 'X:/mijn project',
        prompts: {
            select: async () => 'github',
            input: async config => ((input = config), '  nieuw-project ')
        },
        exec: fakeGh()
    })
    assert.deepEqual(push, { target: 'github', owner: 'DafkeDD', name: 'nieuw-project' })
    assert.equal(input.message, NAME)
    assert.equal(input.default, 'mijn-project')
    assert.equal(await input.validate('met spatie'), 'Alleen letters, cijfers, punt, koppelteken en underscore (geen spaties).')
    assert.match(await input.validate('bestaat'), /DafkeDD\/bestaat bestaat al op GitHub/)
    assert.equal(await input.validate('vrij.project_2'), true)
})

test('gh niet geïnstalleerd of niet ingelogd: zeggen wat te doen, en verder zonder push', async () => {
    for (const [fail, message] of [
        ['--version', /installeer hem via https:\/\/cli\.github\.com/],
        ['api', /gh auth login/]
    ]) {
        const lines = []
        const push = await askPush({
            projectDir: 'X:/p',
            prompts: { select: async () => 'github', input: async () => assert.fail('geen naam vragen') },
            exec: async (cmd, args) => {
                if (args[0] === fail) throw new Error('nee')
                return 'DafkeDD'
            },
            log: line => lines.push(line)
        })
        assert.equal(push, null)
        assert.match(lines.join('\n'), message)
        assert.match(lines.join('\n'), /niet gepusht/)
    }
})

test('namen: het voorstel uit de map en wat GitHub toelaat', () => {
    assert.equal(suggestName('D:/test'), 'test')
    assert.equal(suggestName('D:/Mijn Project (2)'), 'Mijn-Project-2')
    assert.ok(REPO_NAME.test('ProjectX-CLI') && REPO_NAME.test('a.b_c'))
    assert.ok(!REPO_NAME.test('met spatie') && !REPO_NAME.test('a/b') && !REPO_NAME.test(''))
    assert.equal(repoUrl({ owner: 'DafkeDD', name: 'x' }), 'https://github.com/DafkeDD/x')
})

test('de push: git init, .gitignore, de eerste commit (echte git), gh repo create --private --push, dan developer en de ticketlabels', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'projectx-push-'))
    try {
        writeFileSync(path.join(dir, 'README.md'), '# test\n')
        // nest build laat dit achter: hoort niet in git
        mkdirSync(path.join(dir, 'backend'))
        writeFileSync(path.join(dir, 'backend', 'tsconfig.build.tsbuildinfo'), '{}')
        const gh = []
        // git echt (in de tijdelijke map), gh en git push nagebootst (er is geen echte remote)
        const exec = (cmd, args, options) =>
            cmd === 'git' && args[0] === 'push'
                ? fakeGh(gh)(cmd, args, options)
                : cmd === 'git'
                ? run('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], options)
                : fakeGh(gh)(cmd, args, options)
        for (const step of pushSteps({ projectDir: dir, push: { owner: 'DafkeDD', name: 'nieuw' }, exec })) await step.run()

        assert.match(readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^node_modules\/$/m)
        assert.match(readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^\*\.tsbuildinfo$/m)
        const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim()
        assert.equal(git('branch', '--show-current'), 'main')
        assert.equal(git('log', '--format=%s'), 'Eerste versie (ProjectX CLI)')
        assert.deepEqual(git('ls-files').split('\n').sort(), ['.gitignore', 'README.md'])
        assert.deepEqual(gh, [
            'gh repo create nieuw --private --source . --remote origin --push',
            'git push origin HEAD:refs/heads/developer',
            'gh api -X PATCH repos/DafkeDD/nieuw -f default_branch=developer',
            'gh label create functie --repo DafkeDD/nieuw --color 1d76db --description Nieuwe functie of verbetering --force',
            'gh label create fout --repo DafkeDD/nieuw --color d73a4a --description Iets werkt niet zoals het hoort --force'
        ])
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('de wizard: de pushvragen na de backend, en pas na de installatie "nu pushen?"', async () => {
    for (const [answer, expectPush] of [
        ['yes', true],
        ['no', false]
    ]) {
        const asked = []
        const executed = []
        const result = await main({
            projectDir: 'X:/test',
            prompts: {
                select: async ({ message }) => {
                    asked.push(message)
                    if (message.startsWith('Welke frontend')) return 'html'
                    if (message.startsWith('Plain CSS')) return 'css'
                    if (message.startsWith('Welke stijl')) return 'bos'
                    if (message.startsWith('Welke backend')) return 'none'
                    if (message.startsWith('Wil je aanmelden')) return 'none'
                    if (message.startsWith('Waar wil je deployen')) return 'none'
                    if (message === PUSH) return 'github'
                    if (message.startsWith('Wil je nu pushen')) return answer
                    assert.fail(`onverwachte vraag: ${message}`)
                }
            },
            github: {
                askPush: async ({ prompts }) => (await prompts.select({ message: PUSH }), { owner: 'DafkeDD', name: 'nieuw' }),
                pushSteps: () => [{ title: 'push', run: async () => {} }]
            },
            execute: async steps => executed.push(steps.map(step => step.title)),
            log: () => {}
        })
        assert.equal(asked.indexOf(PUSH), asked.indexOf('Welke backend wil je installeren?') + 3)
        assert.equal(asked.at(-1), 'Wil je nu pushen naar GitHub (DafkeDD/nieuw, privé)?')
        // eerst de installatie, en de push alleen bij ja (als laatste)
        assert.equal(executed.length, expectPush ? 2 : 1)
        if (expectPush) assert.deepEqual(executed[1], ['push'])
        assert.equal(result.pushed, expectPush)
    }
})

test('de echte wizard kan de naam vragen (input), niet alleen keuzes (select)', () => {
    assert.equal(typeof DEFAULT_PROMPTS.select, 'function')
    assert.equal(typeof DEFAULT_PROMPTS.input, 'function')
})
