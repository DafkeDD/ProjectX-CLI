import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { EXPRESS_FILES, expressDatabaseFiles } from '../src/backends/express.js'
import { NEST_FILES } from '../src/backends/nestjs.js'
import { NEST_DATABASE_FILES } from '../src/databases/postgres-files.js'
import { CHECK_SCRIPT, designStep, DESIGN_MD, SKILL_MD } from '../src/design.js'
import { writeFiles } from '../src/files.js'
import { intlFiles, LOCALES } from '../src/frontends/nextjs-intl.js'
import { SHELL_MESSAGES } from '../src/frontends/nextjs-shell.js'
import { oidcBackendStep } from '../src/oidc.js'
import { nextSpec, playwrightFiles } from '../src/playwright.js'

const OIDC = { mode: 'connect', issuer: 'https://p.be', clientId: 'app', clientSecret: '' }
const DATABASE = { database: 'postgres', where: 'local', name: 'app', user: 'app_app', port: 5432, tenants: true }
const tempDir = () => mkdtempSync(path.join(tmpdir(), 'projectx-tour-'))

test('elke app heeft een rondleiding: in de schil, met een knop om ze opnieuw te starten', () => {
    for (const backend of [false, true]) {
        const files = intlFiles({ ui: true, backend })
        const frame = files['src/components/app/app-frame.tsx']
        assert.match(frame, /const tour = useTour\(\)/)
        assert.match(frame, /\{tour\.open && <FrameTour onClose=\{tour\.close\} \/>\}/)
        for (const id of ['page', 'search', 'bell', 'account']) assert.ok(frame.includes(`data-tour='${id}'`), id)
        assert.match(files['src/components/app/account-menu.tsx'], /onTour/)
        assert.match(files['src/components/app/account-menu.tsx'], /data-testid='tour-open'/)
        const tour = files['src/components/app/tour.tsx']
        assert.match(tour, /from '@\/components\/ui\/tour'/)
        // Elke pagina van de zijbalk is vanzelf een stap
        assert.match(tour, /APP_NAV\.map\(item => stop\(item\.label/)
        // Met een backend: pas na het aanmelden, en de backend onthoudt het als hij dat kan
        const hook = files['src/lib/tour.ts']
        assert.equal(hook.includes("API_URL + '/api/auth/me'"), backend)
        assert.equal(hook.includes("API_URL + '/api/auth/tour'"), backend)
        assert.match(hook, /localStorage\.setItem\(SEEN/)
    }
    // Zonder ProjectX UI is er geen schil, en dus ook geen rondleiding
    assert.equal(intlFiles({ ui: false })['src/lib/tour.ts'], undefined)
})

test('de teksten van de rondleiding in vier talen, voor elke stap', () => {
    for (const locale of LOCALES) {
        const { tour, nav } = SHELL_MESSAGES[locale]
        for (const key of ['open', 'skip', 'previous', 'next', 'finish']) assert.ok(tour[key], `${locale}: ${key}`)
        for (const id of ['welcome', ...Object.keys(nav), 'search', 'bell', 'account', 'done'])
            for (const key of ['title', 'body']) assert.ok(tour.steps[id]?.[key], `${locale}: ${id}.${key}`)
    }
})

test('DESIGN.md en de skill: altijd een rondleiding', () => {
    assert.match(DESIGN_MD, /8\. \*\*Altijd een rondleiding\.\*\*/)
    assert.match(SKILL_MD, /app\.tour\.steps\.<label>/)
})

test('check:design: faalt zonder rondleiding, en bij een nieuwe pagina zonder stap', async () => {
    const dir = tempDir()
    const root = path.join(dir, 'frontend')
    const check = () => {
        const result = spawnSync(process.execPath, [path.join(root, CHECK_SCRIPT)], { encoding: 'utf8' })
        return { status: result.status, out: result.stdout + result.stderr }
    }
    try {
        await writeFiles(root, { 'package.json': '{"name":"frontend"}', ...intlFiles({ ui: true }) })
        await designStep({ root, projectDir: dir }).run()
        assert.equal(check().status, 0, check().out)

        const nav = path.join(root, 'src/lib/nav.ts')
        const original = readFileSync(nav, 'utf8')
        writeFileSync(nav, original.replace("label: 'overview' }", "label: 'overview' },\n    { href: '/klanten', icon: 'user', label: 'clients' }"))
        assert.equal(check().status, 1)
        assert.match(check().out, /geen stap in de rondleiding: clients/)
        assert.match(check().out, /app\.tour\.steps\.clients\.title en \.body/)
        writeFileSync(nav, original)

        const tour = path.join(root, 'src/components/app/tour.tsx')
        writeFileSync(tour, 'export const FrameTour = () => null\n')
        assert.equal(check().status, 1)
        assert.match(check().out, /geen rondleiding/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('Playwright: een eigen test voor de rondleiding; de andere tests zagen ze al', () => {
    for (const backend of [false, true]) {
        const spec = playwrightFiles({ frontend: 'nextjs', backend })['e2e/tour.spec.ts']
        assert.doesNotMatch(spec, /__[A-Z_]+__/)
        for (const locale of LOCALES) assert.ok(spec.includes(`import ${locale} from '../messages/${locale}.json'`))
        assert.match(spec, /\['knop', 'kruisje', 'Escape'\]/)
        assert.equal(spec.includes('de backend onthoudt per gebruiker'), backend)
        assert.equal(spec.includes("getByTestId('account').click()"), backend)
        assert.match(nextSpec({ backend }), /localStorage\.setItem\('app-tour-seen:', '1'\)/)
    }
})

test('de backend met een database onthoudt de rondleiding per gebruiker; zonder database doet de browser het', async () => {
    for (const [framework, files, databaseFiles, routes, spec] of [
        ['express', EXPRESS_FILES, expressDatabaseFiles(), 'src/routes/auth.ts', 'test/auth.test.ts'],
        ['nestjs', NEST_FILES, NEST_DATABASE_FILES, 'src/auth/auth.controller.ts', 'test/auth.e2e-spec.ts']
    ])
        for (const database of [DATABASE, null]) {
            const root = tempDir()
            try {
                await writeFiles(root, { ...files, ...(database ? databaseFiles : {}) })
                await oidcBackendStep({ root, framework, oidc: OIDC, backendPort: 3001, database }).run()
                const read = rel => readFileSync(path.join(root, rel), 'utf8')
                const name = `${framework}, database: ${!!database}`
                assert.equal(existsSync(path.join(root, 'src/auth/tour.ts')), !!database, name)
                assert.equal(read('src/auth/oidc.ts').includes('tourSeen: await tour.seen(user.sub)'), !!database, name)
                assert.equal(read(routes).includes('auth.tourSeen'), !!database, name)
                assert.equal(read(spec).includes("post('/api/auth/tour')"), !!database, name)
            } finally {
                rmSync(root, { recursive: true, force: true })
            }
        }
})
