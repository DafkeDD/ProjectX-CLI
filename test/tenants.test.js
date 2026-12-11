import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EXPRESS_FILES, expressDatabaseFiles } from '../src/backends/express.js'
import { NEST_FILES } from '../src/backends/nestjs.js'
import { provision } from '../src/databases/postgres.js'
import { NEST_DATABASE_FILES } from '../src/databases/postgres-files.js'
import { TENANT_DB_TS, TENANTS_TS, tenantFiles } from '../src/databases/tenants-files.js'
import { writeFiles } from '../src/files.js'
import { OIDC_TS, oidcBackendStep } from '../src/oidc.js'
import { detectProject } from '../src/terraform-command.js'
import { terraformFiles } from '../src/terraform.js'

const OIDC = { mode: 'connect', issuer: 'http://localhost:8090', clientId: 'kidicare', clientSecret: 's' }
const DATABASE = { database: 'postgres', where: 'docker', name: 'kidicare', port: 5433, tenants: true }
const tempDir = () => mkdtempSync(path.join(os.tmpdir(), 'projectx-tenants-'))
const read = (root, file) => readFileSync(path.join(root, file), 'utf8')

test('één database per praktijk: de bestanden (NestJS met een middleware, Express met een test)', () => {
    for (const framework of ['nestjs', 'express']) {
        const files = tenantFiles(framework)
        for (const file of [
            'src/database/db.ts',
            'src/database/migrations.ts',
            'src/database/migrate.ts',
            'src/database/tenants.ts',
            'src/auth/tenant.ts'
        ])
            assert.ok(files[file], `${framework}: ${file}`)
        assert.equal(!!files['src/auth/tenant.middleware.ts'], framework === 'nestjs')
        assert.ok(files[framework === 'nestjs' ? 'test/tenants.e2e-spec.ts' : 'test/tenants.test.ts'])
    }
    // db gaat tijdens een aanvraag naar de database van de praktijk; buiten een aanvraag naar DATABASE_URL
    assert.match(TENANT_DB_TS, /new AsyncLocalStorage<string>\(\)/)
    assert.match(TENANT_DB_TS, /function pool\(name = tenantStore\.getStore\(\)\)/)
    // Alleen geldige namen worden een database (geen SQL-injectie via de naam van Pasport)
    assert.match(TENANT_DB_TS, /TENANT_DATABASE = \/\^\[a-z\]\[a-z0-9_\]\{0,62\}\$\//)
    assert.match(TENANTS_TS, /checkName\(name\)\n\s+await register\(\)/)
    assert.match(TENANTS_TS, /CREATE DATABASE "\$\{name\}"/)
    assert.match(TENANTS_TS, /REVOKE ALL ON DATABASE/)
    // Aangemeld zonder praktijk (geen licentie): 403, nooit de gewone database; aanmelden en health blijven open
    const middleware = tenantFiles('express')['src/auth/tenant.ts']
    assert.match(middleware, /const OPEN = \['\/api\/auth', '\/api\/health'\]/)
    assert.match(middleware, /res\.status\(403\)\.json\(\{ error: 'no-license' \}\)/)
})

test('aanmelden: de praktijken van Pasport in de sessie, de huidige praktijk, en wisselen via /api/auth/tenant/:id', () => {
    assert.match(OIDC_TS, /tenants\?: Tenant\[\]/)
    assert.match(OIDC_TS, /tenants: claims\.tenants/)
    assert.match(OIDC_TS, /export function currentTenant\(req: Request\)/)
    assert.match(OIDC_TS, /tenant: tenant \? \{ \.\.\.tenant, readOnly: isReadOnly\(tenant\) \} : null/)
    assert.match(OIDC_TS, /storeUrl: config\(\)\.issuer \+ '\/dashboard\/store'/)
    // Na een demo: alleen nog lezen (de einddatum voorbij, of zo gezegd door Pasport)
    assert.match(OIDC_TS, /Date\.parse\(tenant\.demoEndsAt\) <= Date\.now\(\)/)
    assert.match(tenantFiles('express')['src/auth/tenant.ts'], /isReadOnly\(tenant\) && !READ\.includes\(req\.method\) && !open/)
    assert.match(OIDC_TS, /error: 'unknown-tenant'/)
})

test('Express met een database en aanmelden: withTenant vóór de routes, en de bestanden', async () => {
    const root = tempDir()
    try {
        await writeFiles(root, { ...EXPRESS_FILES, ...expressDatabaseFiles() })
        await oidcBackendStep({ root, framework: 'express', oidc: OIDC, backendPort: 3001, database: DATABASE }).run()
        const app = read(root, 'src/app.ts')
        assert.match(app, /import \{ withTenant \} from '\.\/auth\/tenant\.js'/)
        assert.ok(app.indexOf('app.use(withTenant)') < app.indexOf("app.use('/api/health'"), 'withTenant vóór de routes')
        assert.ok(app.indexOf('app.use(withTenant)') < app.indexOf("app.use('/api/notes'"))
        assert.match(read(root, 'src/routes/auth.ts'), /authRouter\.post\('\/tenant\/:id', auth\.tenant\)/)
        assert.ok(existsSync(path.join(root, 'src/database/tenants.ts')))
        assert.ok(existsSync(path.join(root, 'test/tenants.test.ts')))
        assert.match(read(root, 'test/auth.test.ts'), /POST \/api\/auth\/tenant\/:id zonder aanmelding: 401/)
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('NestJS met een database en aanmelden: de TenantMiddleware voor alle routes', async () => {
    const root = tempDir()
    try {
        await writeFiles(root, { ...NEST_FILES, ...NEST_DATABASE_FILES })
        await oidcBackendStep({ root, framework: 'nestjs', oidc: OIDC, backendPort: 3001, database: DATABASE }).run()
        const module = read(root, 'src/app.module.ts')
        assert.match(module, /import \{ MiddlewareConsumer, Module, NestModule \} from '@nestjs\/common'/)
        assert.match(module, /export class AppModule implements NestModule \{/)
        assert.match(module, /consumer\.apply\(TenantMiddleware\)\.forRoutes\('\*'\)/)
        assert.match(read(root, 'src/auth/auth.controller.ts'), /@Post\('tenant\/:id'\)/)
        assert.ok(existsSync(path.join(root, 'test/tenants.e2e-spec.ts')))
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('zonder database: alleen aanmelden, geen database per praktijk', async () => {
    const root = tempDir()
    try {
        await writeFiles(root, EXPRESS_FILES)
        await oidcBackendStep({ root, framework: 'express', oidc: OIDC, backendPort: 3001 }).run()
        assert.doesNotMatch(read(root, 'src/app.ts'), /withTenant/)
        assert.ok(!existsSync(path.join(root, 'src/database/tenants.ts')))
    } finally {
        rmSync(root, { recursive: true, force: true })
    }
})

test('de app-gebruiker mag databases aanmaken, maar alleen met één database per praktijk', async () => {
    for (const tenants of [true, false]) {
        const queries = []
        const connect = async () => ({
            query: async sql => (queries.push(sql), { rows: [], rowCount: 0 }),
            escapeLiteral: value => `'${value}'`,
            end: async () => {}
        })
        await provision({ ...DATABASE, tenants, adminUser: 'postgres', appPassword: 'pw' }, { connect })
        const role = queries.find(sql => sql.startsWith('CREATE ROLE'))
        assert.match(role, tenants ? / CREATEDB / : / NOCREATEDB /)
        assert.match(role, /NOSUPERUSER/)
        assert.match(role, /NOCREATEROLE/)
    }
})

test('Terraform (Docker): CREATEDB voor de app-gebruiker; projectx terraform herkent een app met praktijken', () => {
    const files = terraformFiles({ projectDir: 'X:/kidicare', frontend: 'nextjs', backend: 'nestjs', database: DATABASE })
    assert.match(files['terraform/main.tf'], /CREATE ROLE kidicare_app LOGIN CREATEDB PASSWORD/)
    const plain = terraformFiles({
        projectDir: 'X:/kidicare',
        frontend: 'nextjs',
        backend: 'nestjs',
        database: { ...DATABASE, tenants: undefined }
    })
    assert.match(plain['terraform/main.tf'], /CREATE ROLE kidicare_app LOGIN PASSWORD/)

    const dir = tempDir()
    try {
        mkdirSync(path.join(dir, 'frontend'), { recursive: true })
        mkdirSync(path.join(dir, 'backend', 'src', 'database'), { recursive: true })
        writeFileSync(path.join(dir, 'frontend', 'package.json'), JSON.stringify({ dependencies: { next: '16' } }))
        writeFileSync(path.join(dir, 'backend', 'package.json'), JSON.stringify({ dependencies: { '@nestjs/core': '12' } }))
        writeFileSync(path.join(dir, 'backend', '.env'), 'DATABASE_URL=postgres://kidicare_app:x@localhost:5433/kidicare\n')
        assert.equal(detectProject(dir).database.tenants, undefined)
        writeFileSync(path.join(dir, 'backend', 'src', 'database', 'tenants.ts'), '')
        assert.deepEqual(detectProject(dir).database, { database: 'postgres', name: 'kidicare', tenants: true })
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})
