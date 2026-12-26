import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { freePort, newPassword, postgresSteps } from './databases/postgres.js'
import { writeFiles } from './files.js'
import { suggestName } from './github.js'
import { tenantFiles } from './databases/tenants-files.js'
import { run } from './runner.js'

/**
 * Aanmelden (OpenID Connect). Eén vraag, drie keuzes:
 * - Nieuwe OIDC-server: Pasport (DafkeDD/ProjectX-Pasport) in ./pasport, met een eigen PostgreSQL in Docker, en de
 *   app meteen geregistreerd. Registreren gebeurt bij Pasport; de app meldt alleen aan.
 * - Aansluiten op een OIDC-server die al draait (bv. je Pasport): het adres en de gegevens van de app.
 * - Niets.
 * Met een backend krijgt die /api/auth/login, /register, /callback, /logout en /me (zonder extra pakketten).
 */

export const PASPORT_REPO = 'DafkeDD/ProjectX-Pasport'
// De branch met de OIDC-server (main krijgt hem bij de volgende release)
export const PASPORT_BRANCH = 'developer'
export const PASPORT_DIR = 'pasport'
export const PASPORT_URL = 'http://localhost:4000'
export const OIDC_MESSAGE = 'Wil je aanmelden via een OIDC-server (Pasport)?'

/** De client_id van de app: de mapnaam, zoals Pasport hem toelaat. */
export const suggestClientId = projectDir => suggestName(projectDir).slice(0, 64).padEnd(3, '-')

const isUrl = value => {
    try {
        return ['http:', 'https:'].includes(new URL(value).protocol)
    } catch {
        return false
    }
}

/**
 * De vraag. Geeft null (niets), { mode: 'pasport', clientId, clientSecret } of
 * { mode: 'connect', issuer, clientId, clientSecret }. Aansluiten kan alleen met een backend (die doet het aanmelden).
 */
export async function askOidc({ projectDir, prompts, log = console.log, backend = true, fetch = globalThis.fetch, backendPort = 3001 }) {
    const mode = await prompts.select({
        message: OIDC_MESSAGE,
        choices: [
            {
                name: 'Nieuwe OIDC-server (Pasport)',
                value: 'pasport',
                description: `Pasport in ./${PASPORT_DIR}: registreren met eID, 2FA, en aanmelden voor al je apps`
            },
            ...(backend
                ? [
                      {
                          name: 'Aansluiten op een OIDC-server',
                          value: 'connect',
                          description: 'een Pasport (of andere OIDC-server) die al draait'
                      }
                  ]
                : []),
            { name: 'Niets', value: 'none', description: 'geen aanmelden' }
        ]
    })
    if (mode !== 'pasport' && mode !== 'connect') return null
    const clientId = suggestClientId(projectDir)
    if (mode === 'pasport')
        return {
            mode,
            issuer: PASPORT_URL,
            clientId,
            clientSecret: randomBytes(32).toString('base64url')
        }

    const issuer = (
        await prompts.input({
            message: 'Adres van de OIDC-server (issuer)?',
            default: PASPORT_URL,
            validate: value => (isUrl(value.trim()) ? true : 'Een adres met http:// of https://.')
        })
    )
        .trim()
        .replace(/\/+$/, '')
    let registration
    try {
        const response = await fetch(`${issuer}/.well-known/openid-configuration`)
        if (!response.ok) throw new Error(String(response.status))
        log(`OIDC-server gevonden: ${issuer}`)
        registration = (await response.json?.().catch(() => undefined))?.registration_endpoint
    } catch {
        log(`Let op: ${issuer}/.well-known/openid-configuration antwoordt nu niet. De app probeert het pas bij het aanmelden.`)
    }
    // Pasport kent koppelcodes: een superadmin maakt er een (Apps beheren), de CLI ruilt hem in voor client_id en geheim
    if (registration) {
        const linked = await redeemLinkCode({ registration, projectDir, prompts, log, fetch, backendPort })
        if (linked) return { mode, issuer, ...linked }
    }
    const id = (
        await prompts.input({
            message: 'client_id van deze app?',
            default: clientId,
            validate: value =>
                /^[A-Za-z0-9._-]{3,64}$/.test(value.trim()) ? true : '3 tot 64 letters, cijfers, punt, koppelteken of underscore.'
        })
    ).trim()
    const secret = await prompts.password({
        message: 'client_secret (leeg = later zelf in backend/.env)?',
        mask: '*'
    })
    return { mode, issuer, clientId: id, clientSecret: secret.trim() }
}

export const LINK_CODE_MESSAGE = 'Koppelcode van Pasport (leeg = client_id en geheim zelf invullen)?'

/**
 * Een koppelcode inruilen (POST /oidc/register). Een foute code: opnieuw vragen; leeg of de server onbereikbaar:
 * undefined, dan vraagt de CLI client_id en geheim zoals vroeger.
 */
async function redeemLinkCode({ registration, projectDir, prompts, log, fetch, backendPort }) {
    for (;;) {
        const code = (await prompts.input({ message: LINK_CODE_MESSAGE, default: '' })).trim()
        if (!code) return undefined
        let response
        try {
            response = await fetch(registration, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    code,
                    client_name: suggestName(projectDir),
                    redirect_uris: [`http://localhost:${backendPort}/api/auth/callback`],
                    post_logout_redirect_uris: ['http://localhost:3000/']
                })
            })
        } catch {
            log(`Let op: ${registration} antwoordt niet. Vul client_id en geheim zelf in.`)
            return undefined
        }
        const body = await response.json().catch(() => ({}))
        if (response.ok && body.client_id) {
            log(`Gekoppeld aan de OIDC-server als ${body.client_id}`)
            return { clientId: body.client_id, clientSecret: body.client_secret ?? '' }
        }
        if (response.status === 401)
            log('Die koppelcode werkt niet: al gebruikt, verlopen of onbekend. Vraag een nieuwe in Pasport (Apps beheren).')
        else {
            log(`De OIDC-server weigerde de koppeling (${response.status}${body.error ? `: ${body.error}` : ''}).`)
            return undefined
        }
    }
}

/** De regels voor backend/.env. */
export const oidcEnv = ({ issuer, clientId, clientSecret }, backendPort) => `
# Aanmelden via OIDC (ProjectX CLI)
OIDC_ISSUER=${issuer}
OIDC_CLIENT_ID=${clientId}
OIDC_CLIENT_SECRET=${clientSecret}
OIDC_REDIRECT_URI=http://localhost:${backendPort}/api/auth/callback
OIDC_AFTER_LOGIN=http://localhost:3000/
`

/** Het commando om de app bij Pasport te registreren (bij Aansluiten doe je het zelf). */
export const registerCommand = ({ clientId }, backendPort) =>
    `npm run oidc:client -- add --id ${clientId} --name ${clientId} --redirect http://localhost:${backendPort}/api/auth/callback --logout http://localhost:3000/`

/** De stappen voor Pasport in ./pasport: ophalen, een eigen database in Docker, installeren, en de app registreren. */
export function pasportSteps({ projectDir, oidc, backendPort, exec = run, portFree, connect }) {
    const dir = path.join(projectDir, PASPORT_DIR)
    const backend = path.join(dir, 'backend')
    return [
        {
            seconds: 10,
            title: `Pasport ophalen (${PASPORT_REPO}) in ./${PASPORT_DIR}`,
            run: async () => {
                if (existsSync(dir)) throw new Error(`./${PASPORT_DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                await exec('gh', ['repo', 'clone', PASPORT_REPO, PASPORT_DIR, '--', '--depth', '1', '--branch', PASPORT_BRANCH], {
                    cwd: projectDir
                })
                // Een gewone map in je project, geen repo in een repo
                rmSync(path.join(dir, '.git'), { recursive: true, force: true })
            }
        },
        {
            seconds: 25,
            title: 'De database van Pasport: PostgreSQL in Docker',
            run: async () => {
                const database = {
                    database: 'postgres',
                    where: 'docker',
                    name: 'pasport',
                    host: 'localhost',
                    port: await freePort(portFree, 5433),
                    adminUser: 'postgres',
                    adminPassword: newPassword(),
                    appPassword: newPassword()
                }
                // Alleen de eerste stap van PostgreSQL: .env, docker-compose.yml en de database met eigen gebruiker
                await postgresSteps({
                    root: backend,
                    database,
                    files: {},
                    devCommand: '',
                    exec,
                    ...(connect && { connect })
                })[0].run()
            }
        },
        {
            seconds: 60,
            title: 'Pasport installeren (backend en frontend), de geheimen en de migraties',
            run: async () => {
                await exec('npm', ['install'], { cwd: backend })
                await exec('npm', ['install'], { cwd: path.join(dir, 'frontend') })
                await exec('npm', ['run', 'setup'], { cwd: backend })
                await exec('npm', ['run', 'db:migrate'], { cwd: backend })
                await exec('npm', ['run', 'db:seed:test'], { cwd: backend })
            }
        },
        {
            seconds: 3,
            title: `De app ${oidc.clientId} registreren bij Pasport`,
            run: () =>
                exec('npm', ['run', 'oidc:client', '--', ...registerCommand(oidc, backendPort).split(' ').slice(4)], {
                    cwd: backend,
                    env: { OIDC_CLIENT_SECRET: oidc.clientSecret }
                })
        }
    ]
}

/** De aanmelding zelf, zonder framework en zonder pakketten: in elke backend hetzelfde. */
export const OIDC_TS = `import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'
import { existsSync } from 'node:fs'
import type { Request, Response } from 'express'

/**
 * Aanmelden via een OIDC-server (Pasport): Authorization Code met PKCE, het ID-token gecontroleerd met de sleutel
 * van de server. Registreren gebeurt bij de server (/api/auth/register stuurt erheen).
 * De instellingen staan in .env (OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_REDIRECT_URI, OIDC_AFTER_LOGIN).
 * De sessies staan in het geheugen: na een herstart meld je opnieuw aan (snel, want de server onthoudt je 8 uur).
 */
if (existsSync('.env')) process.loadEnvFile('.env')

const config = () => ({
    issuer: (process.env.OIDC_ISSUER ?? '').replace(/\\/+$/, ''),
    clientId: process.env.OIDC_CLIENT_ID ?? '',
    clientSecret: process.env.OIDC_CLIENT_SECRET ?? '',
    redirectUri: process.env.OIDC_REDIRECT_URI ?? 'http://localhost:3001/api/auth/callback',
    afterLogin: process.env.OIDC_AFTER_LOGIN ?? 'http://localhost:3000/'
})

/** Een praktijk (tenant) waarin je de app mag gebruiken, met je rol en de naam van haar database (van Pasport). */
export interface Tenant {
    id: string
    name: string
    role: 'admin' | 'user'
    database: string
    /** Een demo: tot wanneer ze loopt (ISO). Daarna alleen nog lezen, tot de praktijk een licentie koopt. */
    demoEndsAt?: string
    /** Van Pasport: de demo is afgelopen (alleen nog lezen) */
    readOnly?: boolean
}

/** Alleen nog lezen: de demo van de praktijk is afgelopen (volgens Pasport, of de einddatum is voorbij). */
export function isReadOnly(tenant: Tenant) {
    return !!tenant.readOnly || (!!tenant.demoEndsAt && Date.parse(tenant.demoEndsAt) <= Date.now())
}

export interface User {
    sub: string
    name?: string
    email?: string
    organizations?: { name: string; role: string }[]
    tenants?: Tenant[]
}

interface Discovery {
    issuer: string
    authorization_endpoint: string
    token_endpoint: string
    jwks_uri: string
    end_session_endpoint?: string
}

// Een sleutel van de OIDC-server zoals createPublicKey hem wil (het type verschilt tussen versies van @types/node)
type Jwk = Extract<Parameters<typeof createPublicKey>[0], { format: 'jwk' }>['key']

const STATE_COOKIE = 'app_oidc_state'
const SESSION_COOKIE = 'app_session'
const flows = new Map<string, { verifier: string; nonce: string }>()
const sessions = new Map<string, { user: User; idToken: string; expires: number; tenant?: string }>()
let discovery: Promise<Discovery> | undefined

function openid() {
    discovery ??= fetch(\`\${config().issuer}/.well-known/openid-configuration\`).then(async response => {
        if (!response.ok) throw new Error(\`De OIDC-server antwoordt niet (\${response.status})\`)
        return (await response.json()) as Discovery
    })
    discovery.catch(() => (discovery = undefined))
    return discovery
}

const token = (bytes = 32) => randomBytes(bytes).toString('base64url')

function readCookie(req: Request, name: string) {
    for (const part of (req.headers.cookie ?? '').split(';')) {
        const [key, ...rest] = part.trim().split('=')
        if (key === name) return decodeURIComponent(rest.join('='))
    }
    return undefined
}

const cookie = (maxAgeSeconds?: number) => ({
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    ...(maxAgeSeconds && { maxAge: maxAgeSeconds * 1000 })
})

/** Het ID-token controleren: handtekening, issuer, deze app, nonce en vervaldatum. */
async function checkIdToken(idToken: string, nonce: string): Promise<User> {
    const [header, payload, signature] = idToken.split('.')
    const head = JSON.parse(Buffer.from(header, 'base64url').toString()) as { kid?: string; alg?: string }
    const { keys } = (await (await fetch((await openid()).jwks_uri)).json()) as { keys: (Jwk & { kid?: string })[] }
    const jwk = keys.find(key => key.kid === head.kid)
    if (head.alg !== 'RS256' || !jwk) throw new Error('Onbekende sleutel')
    const key = createPublicKey({ key: jwk, format: 'jwk' })
    if (!verify('sha256', Buffer.from(\`\${header}.\${payload}\`), key, Buffer.from(signature, 'base64url')))
        throw new Error('De handtekening van het ID-token klopt niet')
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as User & Record<string, unknown>
    const { issuer, clientId } = config()
    if (claims.iss !== issuer || claims.aud !== clientId || claims.nonce !== nonce || Number(claims.exp) < Date.now() / 1000)
        throw new Error('Het ID-token is niet voor deze app')
    return { sub: claims.sub, name: claims.name, email: claims.email, organizations: claims.organizations, tenants: claims.tenants }
}

async function start(res: Response, prompt?: string) {
    const { clientId, redirectUri } = config()
    const state = token(16)
    const nonce = token(16)
    const verifier = token()
    flows.set(state, { verifier, nonce })
    const url = new URL((await openid()).authorization_endpoint)
    url.search = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'openid profile email organizations',
        state,
        nonce,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        ...(prompt && { prompt })
    }).toString()
    res.cookie(STATE_COOKIE, state, cookie(10 * 60))
    res.redirect(url.toString())
}

function currentSession(req: Request) {
    const session = sessions.get(readCookie(req, SESSION_COOKIE) ?? '')
    return session && session.expires > Date.now() ? session : undefined
}

/** De gebruiker van dit verzoek, of undefined. */
export function currentUser(req: Request) {
    return currentSession(req)?.user
}

/** De praktijk waarin de gebruiker nu werkt (de eerste, of de gekozen via /api/auth/tenant/:id), of undefined. */
export function currentTenant(req: Request) {
    const session = currentSession(req)
    const tenants = session?.user.tenants ?? []
    return tenants.find(tenant => tenant.id === session?.tenant) ?? tenants[0]
}

/** De routes, voor elke backend dezelfde: /api/auth/login, /register, /callback, /logout en /me. */
export const auth = {
    login: (_req: Request, res: Response) => start(res),
    register: (_req: Request, res: Response) => start(res, 'create'),

    async callback(req: Request, res: Response) {
        const params = new URLSearchParams(req.url.split('?')[1] ?? '')
        const state = params.get('state') ?? ''
        const flow = flows.get(state)
        res.clearCookie(STATE_COOKIE, { path: '/' })
        if (!flow || readCookie(req, STATE_COOKIE) !== state) return res.status(400).json({ error: 'unknown-login' })
        flows.delete(state)
        if (params.get('error')) return res.status(400).json({ error: params.get('error') })
        const { clientId, clientSecret, redirectUri, afterLogin } = config()
        const response = await fetch((await openid()).token_endpoint, {
            method: 'POST',
            headers: {
                'content-type': 'application/x-www-form-urlencoded',
                authorization: \`Basic \${Buffer.from(\`\${encodeURIComponent(clientId)}:\${encodeURIComponent(clientSecret)}\`).toString('base64')}\`
            },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code: params.get('code') ?? '',
                redirect_uri: redirectUri,
                code_verifier: flow.verifier
            })
        })
        const tokens = (await response.json()) as { id_token?: string; error?: string }
        if (!response.ok || !tokens.id_token) return res.status(502).json({ error: tokens.error ?? 'token-failed' })
        const user = await checkIdToken(tokens.id_token, flow.nonce)
        const id = token()
        sessions.set(id, { user, idToken: tokens.id_token, expires: Date.now() + 8 * 60 * 60 * 1000 })
        res.cookie(SESSION_COOKIE, id, cookie(8 * 60 * 60))
        res.redirect(afterLogin)
    },

    /** Afmelden: hier en bij de OIDC-server. */
    async logout(req: Request, res: Response) {
        const id = readCookie(req, SESSION_COOKIE) ?? ''
        const session = sessions.get(id)
        sessions.delete(id)
        res.clearCookie(SESSION_COOKIE, { path: '/' })
        const { end_session_endpoint } = await openid()
        if (!end_session_endpoint || !session) return res.redirect(config().afterLogin)
        const url = new URL(end_session_endpoint)
        url.searchParams.set('id_token_hint', session.idToken)
        url.searchParams.set('post_logout_redirect_uri', config().afterLogin)
        res.redirect(url.toString())
    },

    me(req: Request, res: Response) {
        const user = currentUser(req)
        if (!user) return res.status(401).json({ error: 'not-signed-in' })
        const tenant = currentTenant(req)
        res.json({
            ...user,
            tenant: tenant ? { ...tenant, readOnly: isReadOnly(tenant) } : null,
            // Waar de praktijk licenties koopt (de winkel van Pasport)
            storeUrl: config().issuer + '/dashboard/store'
        })
    },

    /** In een andere praktijk werken (een van de tenants van Pasport): vanaf nu met haar database. */
    tenant(req: Request, res: Response) {
        const session = currentSession(req)
        if (!session) return res.status(401).json({ error: 'not-signed-in' })
        const tenant = session.user.tenants?.find(item => item.id === req.params.id)
        if (!tenant) return res.status(404).json({ error: 'unknown-tenant' })
        session.tenant = tenant.id
        res.json(tenant)
    }
}
`

export const EXPRESS_AUTH_TS = `import { Router } from 'express'
import { auth } from '../auth/oidc.js'

/** /api/auth: aanmelden via de OIDC-server (zie src/auth/oidc.ts). */
export const authRouter = Router()

authRouter.get('/login', auth.login)
authRouter.get('/register', auth.register)
authRouter.get('/callback', auth.callback)
authRouter.get('/logout', auth.logout)
authRouter.get('/me', auth.me)
authRouter.post('/tenant/:id', auth.tenant)
`

export const NEST_AUTH_TS = `import { Controller, Get, Post, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { auth } from './oidc.js'

/** /api/auth: aanmelden via de OIDC-server (zie src/auth/oidc.ts). */
@Controller('api/auth')
export class AuthController {
    @Get('login')
    login(@Req() req: Request, @Res() res: Response) {
        return auth.login(req, res)
    }

    @Get('register')
    register(@Req() req: Request, @Res() res: Response) {
        return auth.register(req, res)
    }

    @Get('callback')
    callback(@Req() req: Request, @Res() res: Response) {
        return auth.callback(req, res)
    }

    @Get('logout')
    logout(@Req() req: Request, @Res() res: Response) {
        return auth.logout(req, res)
    }

    @Get('me')
    me(@Req() req: Request, @Res() res: Response) {
        return auth.me(req, res)
    }

    @Post('tenant/:id')
    tenant(@Req() req: Request, @Res() res: Response) {
        return auth.tenant(req, res)
    }
}
`

/** De tests van /api/auth: elke route (login, register, callback, logout, me), zonder echte OIDC-server. */
const AUTH_CASES = (server, tour) => `    // De OIDC-server nagebootst: alleen zijn discovery is nodig voor deze routes
    const realFetch = globalThis.fetch
    const DISCOVERY = {
        issuer: 'https://pasport.test',
        authorization_endpoint: 'https://pasport.test/oidc/authorize',
        token_endpoint: 'https://pasport.test/oidc/token',
        jwks_uri: 'https://pasport.test/oidc/jwks',
        end_session_endpoint: 'https://pasport.test/oidc/logout'
    }

    beforeAll(() => {
        globalThis.fetch = (async () => new Response(JSON.stringify(DISCOVERY), { status: 200 })) as typeof fetch
    })

    afterAll(() => {
        globalThis.fetch = realFetch
    })

    it('GET /api/auth/me zonder aanmelding: 401', async () => {
        const response = await request(${server}).get('/api/auth/me')
        expect(response.status).toBe(401)
        expect(response.body).toEqual({ error: 'not-signed-in' })
    })

    it('GET /api/auth/login: naar de OIDC-server, met PKCE en een state-cookie', async () => {
        const response = await request(${server}).get('/api/auth/login')
        expect(response.status).toBe(302)
        const url = new URL(response.headers.location)
        expect(url.origin + url.pathname).toBe(DISCOVERY.authorization_endpoint)
        expect(url.searchParams.get('response_type')).toBe('code')
        expect(url.searchParams.get('code_challenge_method')).toBe('S256')
        expect(url.searchParams.get('prompt')).toBeNull()
        expect(String(response.headers['set-cookie'])).toContain(\`app_oidc_state=\${url.searchParams.get('state')}\`)
    })

    it('GET /api/auth/register: naar de OIDC-server om een account te maken', async () => {
        const response = await request(${server}).get('/api/auth/register')
        expect(response.status).toBe(302)
        expect(new URL(response.headers.location).searchParams.get('prompt')).toBe('create')
    })

    it('GET /api/auth/callback: een onbekende aanmelding of een fout van de server geeft 400', async () => {
        const unknown = await request(${server}).get('/api/auth/callback?state=onbekend&code=x')
        expect(unknown.status).toBe(400)
        expect(unknown.body).toEqual({ error: 'unknown-login' })

        // Een echte aanmelding, maar de gebruiker weigert bij de server
        const login = await request(${server}).get('/api/auth/login')
        const state = new URL(login.headers.location).searchParams.get('state')
        const denied = await request(${server})
            .get(\`/api/auth/callback?state=\${state}&error=access_denied\`)
            .set('Cookie', \`app_oidc_state=\${state}\`)
        expect(denied.status).toBe(400)
        expect(denied.body).toEqual({ error: 'access_denied' })
    })

    it('POST /api/auth/tenant/:id zonder aanmelding: 401', async () => {
        const response = await request(${server}).post('/api/auth/tenant/abc')
        expect(response.status).toBe(401)
        expect(response.body).toEqual({ error: 'not-signed-in' })
    })

    it('GET /api/auth/logout zonder sessie: terug naar de app, de sessie-cookie gewist', async () => {
        const response = await request(${server}).get('/api/auth/logout')
        expect(response.status).toBe(302)
        expect(response.headers.location).not.toContain('pasport.test')
        expect(String(response.headers['set-cookie'])).toContain('app_session=;')
    })
${tour ? TOUR_CASES(server) : ''}`

const TOUR_IMPORTS = `import { generateKeyPairSync, sign } from 'node:crypto'
import { tour } from '../src/auth/tour.js'
`

/** De tests van /api/auth (Express: Vitest; NestJS: de e2e-tests van Nest). */
export const authTest = (framework, { tour = false } = {}) =>
    framework === 'express'
        ? `${tour ? TOUR_IMPORTS : ''}import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

describe('aanmelden (OIDC)', () => {
    const app = createApp()

${AUTH_CASES('app', tour)}})
`
        : `${tour ? TOUR_IMPORTS : ''}import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { App } from 'supertest/types.js'
import { AppModule } from './../src/app.module.js'

describe('/api/auth (e2e)', () => {
    let app: INestApplication<App>

    beforeEach(async () => {
        const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile()
        app = moduleFixture.createNestApplication()
        await app.init()
    })

    afterEach(async () => {
        await app.close()
    })

${AUTH_CASES('app.getHttpServer()', tour)}})
`

// CORS met cookies: de frontend vraagt /api/auth/me met credentials
const CORS_FROM = String.raw`?? /^http:\/\/localhost(:\d+)?$/ }`
const CORS_TO = String.raw`?? /^http:\/\/localhost(:\d+)?$/, credentials: true }`

/** Past een bestand van de backend aan (de tekst moet erin staan, anders is het sjabloon veranderd). */
function patch(file, changes) {
    let text = readFileSync(file, 'utf8')
    for (const [from, to] of changes) {
        if (!text.includes(from)) throw new Error(`${path.basename(file)}: "${from}" niet gevonden`)
        text = text.replace(from, to)
    }
    return text
}

/** Vervangt stukken van een sjabloon (elk stuk moet er precies één keer in staan). */
function change(text, changes) {
    for (const [from, to] of changes) {
        if (text.split(from).length !== 2) throw new Error(`Sjabloon: "${from}" niet precies één keer gevonden`)
        text = text.replace(from, () => to)
    }
    return text
}

/** Met een database onthoudt de backend per gebruiker of de rondleiding gezien is: tourSeen in /me en POST /api/auth/tour. */
const oidcWithTour = () =>
    change(OIDC_TS, [
        ["import type { Request, Response } from 'express'\n", "import type { Request, Response } from 'express'\nimport { tour } from './tour.js'\n"],
        ['    me(req: Request, res: Response) {', '    async me(req: Request, res: Response) {'],
        [
            '            // Waar de praktijk licenties koopt',
            '            // Nog niet gezien: de app toont de rondleiding\n            tourSeen: await tour.seen(user.sub),\n            // Waar de praktijk licenties koopt'
        ],
        [
            '    /** In een andere praktijk werken',
            `    /** De rondleiding is afgerond of overgeslagen: vanaf nu komt ze niet meer vanzelf. */
    async tourSeen(req: Request, res: Response) {
        const user = currentUser(req)
        if (!user) return res.status(401).json({ error: 'not-signed-in' })
        await tour.markSeen(user.sub)
        res.json({ status: 'seen' })
    },

    /** In een andere praktijk werken`
        ]
    ])

/** De test van de rondleiding: een volledige aanmelding, met een nagebootste OIDC-server die echt ondertekent. */
const TOUR_CASES = server => `
    it('POST /api/auth/tour zonder aanmelding: 401', async () => {
        const response = await request(${server}).post('/api/auth/tour')
        expect(response.status).toBe(401)
        expect(response.body).toEqual({ error: 'not-signed-in' })
    })

    it('de rondleiding: na de eerste aanmelding nog niet gezien, daarna wel, ook bij een volgende aanmelding', async () => {
        const sub = \`tour-\${process.pid}-\${Date.now()}\`
        const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
        const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
        const nagebootst = globalThis.fetch
        const signIn = async () => {
            const login = await request(${server}).get('/api/auth/login')
            const url = new URL(login.headers.location)
            const claims = {
                iss: process.env.OIDC_ISSUER?.replace(/\\/+$/, ''),
                aud: url.searchParams.get('client_id'),
                nonce: url.searchParams.get('nonce'),
                exp: Date.now() / 1000 + 60,
                sub
            }
            const body = \`\${encode({ alg: 'RS256', kid: 'test' })}.\${encode(claims)}\`
            const idToken = \`\${body}.\${sign('sha256', Buffer.from(body), privateKey).toString('base64url')}\`
            const answers: Record<string, unknown> = {
                [DISCOVERY.token_endpoint]: { id_token: idToken },
                [DISCOVERY.jwks_uri]: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test' }] }
            }
            globalThis.fetch = (async (target: string | URL) =>
                new Response(JSON.stringify(answers[String(target)] ?? DISCOVERY), { status: 200 })) as typeof fetch
            const state = url.searchParams.get('state')
            const callback = await request(${server})
                .get(\`/api/auth/callback?state=\${state}&code=x\`)
                .set('Cookie', \`app_oidc_state=\${state}\`)
            expect(callback.status).toBe(302)
            return /app_session=[^;,]+(?=;)/.exec(String(callback.headers['set-cookie']))![0]
        }
        const seen = async (cookie: string) =>
            (await request(${server}).get('/api/auth/me').set('Cookie', cookie)).body.tourSeen
        try {
            const cookie = await signIn()
            expect(await seen(cookie)).toBe(false)
            for (let i = 0; i < 2; i++) {
                const response = await request(${server}).post('/api/auth/tour').set('Cookie', cookie)
                expect(response.body).toEqual({ status: 'seen' })
                expect(await seen(cookie)).toBe(true)
            }
            expect(await seen(await signIn())).toBe(true)
        } finally {
            globalThis.fetch = nagebootst
            await tour.forget(sub)
        }
    })
`

/** De stap in de backend: de bestanden, de routes, CORS met cookies, en .env. */
export function oidcBackendStep({ root, framework, oidc, backendPort, database = null }) {
    return {
        seconds: 1,
        title: `Aanmelden via ${oidc.mode === 'pasport' ? 'Pasport' : oidc.issuer}: /api/auth (login, register, callback, logout, me)${database ? ', en één database per praktijk' : ''}`,
        run: async () => {
            const files = { 'src/auth/oidc.ts': database ? oidcWithTour() : OIDC_TS, ...(database ? tenantFiles(framework) : {}) }
            if (framework === 'express') {
                files['src/routes/auth.ts'] = database ? EXPRESS_AUTH_TS + "authRouter.post('/tour', auth.tourSeen)\n" : EXPRESS_AUTH_TS
                files['test/auth.test.ts'] = authTest('express', { tour: !!database })
                files['src/app.ts'] = patch(path.join(root, 'src/app.ts'), [
                    [
                        "import { healthRouter } from './routes/health.js'",
                        `import { authRouter } from './routes/auth.js'\n${database ? "import { withTenant } from './auth/tenant.js'\n" : ''}import { healthRouter } from './routes/health.js'`
                    ],
                    [
                        "app.use('/api/health', healthRouter)",
                        `${database ? '// Eén database per praktijk: elke aanvraag werkt met die van de aangemelde gebruiker\n    app.use(withTenant)\n    ' : ''}app.use('/api/health', healthRouter)\n    app.use('/api/auth', authRouter)`
                    ],
                    [CORS_FROM, CORS_TO]
                ])
            } else {
                files['src/auth/auth.controller.ts'] = database
                    ? change(NEST_AUTH_TS, [["    @Post('tenant/:id')", "    @Post('tour')\n    tourSeen(@Req() req: Request, @Res() res: Response) {\n        return auth.tourSeen(req, res)\n    }\n\n    @Post('tenant/:id')"]])
                    : NEST_AUTH_TS
                files['test/auth.e2e-spec.ts'] = authTest('nestjs', { tour: !!database })
                files['src/app.module.ts'] = patch(path.join(root, 'src/app.module.ts'), [
                    [
                        "import { AppController } from './app.controller.js'",
                        `import { AppController } from './app.controller.js'\nimport { AuthController } from './auth/auth.controller.js'${database ? "\nimport { TenantMiddleware } from './auth/tenant.middleware.js'" : ''}`
                    ],
                    ['controllers: [AppController, HealthController', 'controllers: [AppController, HealthController, AuthController'],
                    ...(database
                        ? [
                              ["import { Module } from '@nestjs/common'", "import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'"],
                              [
                                  'export class AppModule {}',
                                  '// Eén database per praktijk: elke aanvraag werkt met die van de aangemelde gebruiker\nexport class AppModule implements NestModule {\n    configure(consumer: MiddlewareConsumer) {\n        consumer.apply(TenantMiddleware).forRoutes(\'*\')\n    }\n}'
                              ]
                          ]
                        : [])
                ])
                files['src/main.ts'] = patch(path.join(root, 'src/main.ts'), [[CORS_FROM, CORS_TO]])
            }
            await writeFiles(root, files)
            appendFileSync(path.join(root, '.env'), oidcEnv(oidc, backendPort))
            const ignore = path.join(root, '.gitignore')
            if (!existsSync(ignore) || !/^\.env$/m.test(readFileSync(ignore, 'utf8'))) appendFileSync(ignore, '\n.env\n')
        }
    }
}

export const oidcSummary = (oidc, backendPort) =>
    oidc.mode === 'pasport'
        ? [
              `Pasport (OIDC-server) in ./${PASPORT_DIR}: ${PASPORT_URL}, met een eigen PostgreSQL in Docker`,
              `Je app ${oidc.clientId} is geregistreerd bij Pasport (het geheim staat in backend/.env)`,
              `Aanmelden: http://localhost:${backendPort}/api/auth/login, registreren: /api/auth/register, wie ben ik: /api/auth/me`
          ]
        : [
              `Aanmelden via ${oidc.issuer} als ${oidc.clientId} (instellingen in backend/.env)`,
              `Registreer de app bij Pasport (in pasport/backend): ${registerCommand(oidc, backendPort)}`
          ]

export const pasportNext = [`cd ${PASPORT_DIR}/backend && npm run dev`, `cd ${PASPORT_DIR}/frontend && npm run dev   (${PASPORT_URL})`]
