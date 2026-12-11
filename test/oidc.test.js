import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EXPRESS_FILES } from '../src/backends/express.js'
import { NEST_FILES } from '../src/backends/nestjs.js'
import { writeFiles } from '../src/files.js'
import { main } from '../src/index.js'
import {
    askOidc,
    LINK_CODE_MESSAGE,
    OIDC_MESSAGE,
    oidcBackendStep,
    oidcEnv,
    PASPORT_BRANCH,
    pasportSteps,
    suggestClientId
} from '../src/oidc.js'

/** Nagebootste vragen: een antwoord per vraag, en wat er gevraagd werd. */
function fakePrompts(answers) {
    const asked = []
    const answer = async config => {
        asked.push(config)
        // Een lijst: een antwoord per keer dat de vraag komt
        const value = Array.isArray(answers[config.message]) ? answers[config.message].shift() : answers[config.message]
        if (value === undefined) assert.fail(`onverwachte vraag: ${config.message}`)
        if (config.validate) assert.equal(await config.validate(value), true)
        return value
    }
    return { asked, select: answer, input: answer, password: answer }
}

const tempDir = () => mkdtempSync(path.join(os.tmpdir(), 'projectx-oidc-'))

test('de vraag: nieuwe OIDC-server (Pasport), aansluiten of niets; zonder backend geen aansluiten', async () => {
    const withBackend = fakePrompts({ [OIDC_MESSAGE]: 'none' })
    assert.equal(await askOidc({ projectDir: 'X:/p', prompts: withBackend }), null)
    assert.deepEqual(
        withBackend.asked[0].choices.map(choice => choice.value),
        ['pasport', 'connect', 'none']
    )
    const without = fakePrompts({ [OIDC_MESSAGE]: 'none' })
    await askOidc({ projectDir: 'X:/p', prompts: without, backend: false })
    assert.deepEqual(
        without.asked[0].choices.map(choice => choice.value),
        ['pasport', 'none']
    )
})

test('nieuwe Pasport: de app heet zoals de map, met een sterk geheim', async () => {
    const oidc = await askOidc({
        projectDir: 'X:/Mijn App',
        prompts: fakePrompts({ [OIDC_MESSAGE]: 'pasport' })
    })
    assert.deepEqual(
        { mode: oidc.mode, issuer: oidc.issuer, clientId: oidc.clientId },
        {
            mode: 'pasport',
            issuer: 'http://localhost:4000',
            clientId: 'Mijn-App'
        }
    )
    assert.ok(oidc.clientSecret.length >= 40)
    assert.equal(suggestClientId('X:/a'), 'a--')
})

test('aansluiten: adres, client_id en geheim; de discovery wordt gecontroleerd (maar blokkeert niet)', async () => {
    for (const [ok, message] of [
        [true, /OIDC-server gevonden: https:\/\/pasport\.dafkedd\.be/],
        [false, /antwoordt nu niet/]
    ]) {
        const lines = []
        const fetched = []
        const oidc = await askOidc({
            projectDir: 'X:/notities',
            prompts: fakePrompts({
                [OIDC_MESSAGE]: 'connect',
                'Adres van de OIDC-server (issuer)?': 'https://pasport.dafkedd.be/',
                'client_id van deze app?': 'notities',
                'client_secret (leeg = later zelf in backend/.env)?': ' geheim '
            }),
            log: line => lines.push(line),
            fetch: async url => {
                fetched.push(url)
                if (!ok) throw new Error('ECONNREFUSED')
                return { ok: true }
            }
        })
        assert.deepEqual(oidc, {
            mode: 'connect',
            issuer: 'https://pasport.dafkedd.be',
            clientId: 'notities',
            clientSecret: 'geheim'
        })
        assert.deepEqual(fetched, ['https://pasport.dafkedd.be/.well-known/openid-configuration'])
        assert.match(lines.join('\n'), message)
    }
})

test('aansluiten met een koppelcode: een foute code opnieuw vragen, dan client_id en geheim van Pasport', async () => {
    const lines = []
    const posted = []
    const prompts = fakePrompts({
        [OIDC_MESSAGE]: 'connect',
        'Adres van de OIDC-server (issuer)?': 'http://localhost:4000',
        [LINK_CODE_MESSAGE]: ['PSP-FOUT', ' psp-abcd-efgh-jkmn-pqrs ']
    })
    const oidc = await askOidc({
        projectDir: 'X:/notities',
        prompts,
        backendPort: 3001,
        log: line => lines.push(line),
        fetch: async (url, init) => {
            if (!init) return { ok: true, json: async () => ({ registration_endpoint: 'http://localhost:4000/oidc/register' }) }
            const body = JSON.parse(init.body)
            posted.push({ url, ...body })
            if (body.code !== 'psp-abcd-efgh-jkmn-pqrs')
                return { ok: false, status: 401, json: async () => ({ error: 'invalid_link_code' }) }
            return { ok: true, status: 201, json: async () => ({ client_id: 'notities-a1b2c3', client_secret: 'geheim' }) }
        }
    })
    assert.deepEqual(oidc, { mode: 'connect', issuer: 'http://localhost:4000', clientId: 'notities-a1b2c3', clientSecret: 'geheim' })
    assert.equal(posted.length, 2)
    assert.deepEqual(posted[1], {
        url: 'http://localhost:4000/oidc/register',
        code: 'psp-abcd-efgh-jkmn-pqrs',
        client_name: 'notities',
        redirect_uris: ['http://localhost:3001/api/auth/callback'],
        post_logout_redirect_uris: ['http://localhost:3000/']
    })
    assert.match(lines.join(' '), /koppelcode werkt niet/)
    assert.match(lines.join(' '), /Gekoppeld aan de OIDC-server als notities-a1b2c3/)
    // Geen client_id of geheim gevraagd
    assert.ok(!prompts.asked.some(question => /^(client_id van|client_secret \(leeg)/.test(question.message)))
})

test('aansluiten met een koppelcode: leeg laten, dan client_id en geheim zelf', async () => {
    const oidc = await askOidc({
        projectDir: 'X:/notities',
        prompts: fakePrompts({
            [OIDC_MESSAGE]: 'connect',
            'Adres van de OIDC-server (issuer)?': 'http://localhost:4000',
            [LINK_CODE_MESSAGE]: '',
            'client_id van deze app?': 'notities',
            'client_secret (leeg = later zelf in backend/.env)?': 'geheim'
        }),
        log: () => {},
        fetch: async () => ({ ok: true, json: async () => ({ registration_endpoint: 'http://localhost:4000/oidc/register' }) })
    })
    assert.deepEqual(oidc, { mode: 'connect', issuer: 'http://localhost:4000', clientId: 'notities', clientSecret: 'geheim' })
})

test('.env: de instellingen van de OIDC-server', () => {
    const env = oidcEnv({ issuer: 'http://localhost:4000', clientId: 'app', clientSecret: 's' }, 3001)
    assert.match(env, /^OIDC_ISSUER=http:\/\/localhost:4000$/m)
    assert.match(env, /^OIDC_CLIENT_SECRET=s$/m)
    assert.match(env, /^OIDC_REDIRECT_URI=http:\/\/localhost:3001\/api\/auth\/callback$/m)
})

test('Express: /api/auth in app.ts, CORS met cookies, .env en een test', async () => {
    const root = tempDir()
    try {
        await writeFiles(root, EXPRESS_FILES)
        await oidcBackendStep({
            root,
            framework: 'express',
            oidc: {
                mode: 'pasport',
                issuer: 'http://localhost:4000',
                clientId: 'app',
                clientSecret: 's'
            },
            backendPort: 3001
        }).run()
        const app = readFileSync(path.join(root, 'src/app.ts'), 'utf8')
        assert.match(app, /app\.use\('\/api\/auth', authRouter\)/)
        assert.match(app, /credentials: true/)
        assert.match(readFileSync(path.join(root, 'src/auth/oidc.ts'), 'utf8'), /code_challenge_method: 'S256'/)
        assert.ok(existsSync(path.join(root, 'test/auth.test.ts')))
        assert.match(readFileSync(path.join(root, '.env'), 'utf8'), /^OIDC_CLIENT_ID=app$/m)
        assert.match(readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\.env$/m)
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('NestJS: de AuthController in de module, CORS met cookies in main.ts', async () => {
    const root = tempDir()
    try {
        await writeFiles(root, NEST_FILES)
        writeFileSync(path.join(root, '.env'), 'DATABASE_URL=x\n')
        await oidcBackendStep({
            root,
            framework: 'nestjs',
            oidc: {
                mode: 'connect',
                issuer: 'https://p.be',
                clientId: 'app',
                clientSecret: ''
            },
            backendPort: 3001
        }).run()
        assert.match(
            readFileSync(path.join(root, 'src/app.module.ts'), 'utf8'),
            /controllers: \[AppController, HealthController, AuthController\]/
        )
        assert.match(readFileSync(path.join(root, 'src/main.ts'), 'utf8'), /credentials: true/)
        assert.match(readFileSync(path.join(root, 'src/auth/auth.controller.ts'), 'utf8'), /@Controller\('api\/auth'\)/)
        const env = readFileSync(path.join(root, '.env'), 'utf8')
        assert.match(env, /^DATABASE_URL=x$/m)
        assert.match(env, /^OIDC_ISSUER=https:\/\/p\.be$/m)
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('Pasport: ophalen (zonder .git), eigen database in Docker, installeren, en de app registreren', async () => {
    const projectDir = tempDir()
    const calls = []
    const queries = []
    try {
        const exec = async (cmd, args, options = {}) => {
            calls.push({
                line: [cmd, ...args].join(' '),
                cwd: path.relative(projectDir, options.cwd ?? projectDir),
                env: options.env
            })
            if (cmd === 'gh')
                mkdirSync(path.join(projectDir, 'pasport', '.git', 'x'), {
                    recursive: true
                })
        }
        const connect = async () => ({
            query: async sql => (queries.push(sql), { rows: [], rowCount: 0 }),
            escapeLiteral: value => `'${value}'`,
            end: async () => {}
        })
        const oidc = {
            mode: 'pasport',
            clientId: 'mijn-app',
            clientSecret: 'geheim'
        }
        for (const step of pasportSteps({
            projectDir,
            oidc,
            backendPort: 3001,
            exec,
            portFree: async port => port === 5434,
            connect
        }))
            await step.run()

        assert.equal(calls[0].line, `gh repo clone DafkeDD/ProjectX-Pasport pasport -- --depth 1 --branch ${PASPORT_BRANCH}`)
        assert.ok(!existsSync(path.join(projectDir, 'pasport', '.git')))
        // De database: een vrije poort vanaf 5433, de .env van Pasport en een eigen gebruiker
        const env = readFileSync(path.join(projectDir, 'pasport/backend/.env'), 'utf8')
        assert.match(env, /^DATABASE_URL=postgres:\/\/pasport_app:.+@localhost:5434\/pasport$/m)
        assert.ok(queries.some(sql => sql.includes('CREATE DATABASE "pasport" OWNER "pasport_app"')))
        const lines = calls.map(call => `${call.cwd}: ${call.line}`)
        for (const expected of [
            'pasport\\backend: docker compose up -d --wait',
            'pasport\\backend: npm install',
            'pasport\\frontend: npm install',
            'pasport\\backend: npm run setup',
            'pasport\\backend: npm run db:migrate',
            'pasport\\backend: npm run db:seed:test'
        ])
            assert.ok(lines.includes(expected.replaceAll('\\', path.sep)), `${expected} ontbreekt in\n${lines.join('\n')}`)
        const register = calls.at(-1)
        assert.equal(
            register.line,
            'npm run oidc:client -- add --id mijn-app --name mijn-app --redirect http://localhost:3001/api/auth/callback --logout http://localhost:3000/'
        )
        // Het geheim gaat via de omgeving, nooit op de opdrachtregel
        assert.deepEqual(register.env, { OIDC_CLIENT_SECRET: 'geheim' })
    } finally {
        rmSync(projectDir, { recursive: true, force: true })
    }
})

test('de wizard: de vraag na de backend; Pasport eerst, en de backend krijgt de keuze mee', async () => {
    const order = []
    let backendOidc
    const oidc = {
        mode: 'pasport',
        issuer: 'http://localhost:4000',
        clientId: 'test',
        clientSecret: 's'
    }
    const result = await main({
        projectDir: 'X:/test',
        prompts: {
            select: async ({ message }) => {
                order.push(message)
                if (message.startsWith('Welke frontend')) return 'html'
                if (message.startsWith('Plain CSS')) return 'css'
                if (message.startsWith('Welke stijl')) return 'bos'
                if (message.startsWith('Welke backend')) return 'express'
                if (message.startsWith('Welke database')) return 'none'
                if (message.startsWith('Wil je het project')) return 'none'
                if (message.startsWith('Wil je een Terraform')) return 'no'
                assert.fail(`onverwachte vraag: ${message}`)
            }
        },
        backendRegistry: {
            express: {
                id: 'express',
                label: 'Express',
                dir: 'backend',
                steps: ({ oidc }) => ((backendOidc = oidc), [{ title: 'backend' }])
            }
        },
        oidcApi: {
            askOidc: async () => (order.push('oidc'), oidc),
            pasportSteps: () => [{ title: 'pasport' }]
        },
        execute: async steps => order.push(steps.map(step => step.title).join(',')),
        log: () => {}
    })
    assert.deepEqual(order.slice(-5, -1), [
        'Welke database wil je gebruiken?',
        'oidc',
        'Wil je een Terraform-script (Docker) aanmaken?',
        'Wil je het project naar een repo pushen?'
    ])
    assert.match(order.at(-1), /^pasport,backend,/)
    assert.equal(backendOidc, oidc)
    assert.equal(result.oidc, oidc)
})
