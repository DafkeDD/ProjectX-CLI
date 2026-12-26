/**
 * Eén database per praktijk (tenant). Pasport geeft bij het aanmelden de praktijken mee waarin je de app mag gebruiken,
 * elk met de naam van zijn database (<app>_<praktijk>). De backend maakt die database de eerste keer zelf aan, voert
 * de migraties uit, en werkt per aanvraag met de database van de praktijk van de aangemelde gebruiker.
 * Zonder aanmelding (of in de tests) is het de gewone database uit DATABASE_URL.
 *
 * Deze bestanden komen bovenop die van PostgreSQL (postgres-files.js) als je een database én aanmelden kiest.
 */

/** De SQL-laag: dezelfde `db` als altijd, maar met de database van de praktijk van deze aanvraag. */
export const TENANT_DB_TS = `import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync } from 'node:fs'
import pg from 'pg'

/**
 * De database: gewone SQL met parameters ($1, $2 ...), geen ORM. De verbinding komt uit DATABASE_URL (in .env).
 *
 *   const notes = await db.query<Note>('SELECT * FROM notes ORDER BY created_at DESC')
 *   const note = await db.one<Note>('SELECT * FROM notes WHERE id = $1', [id])
 *
 * Eén database per praktijk: tijdens een aanvraag van een aangemelde gebruiker gaat \`db\` vanzelf naar de database van
 * zijn praktijk (zie src/database/tenants.ts). Daarbuiten (scripts, tests, niet aangemeld) is het DATABASE_URL.
 */
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env')

/** De database van de praktijk van deze aanvraag (de naam), of undefined: dan DATABASE_URL. */
export const tenantStore = new AsyncLocalStorage<string>()

/** Een geldige naam voor een database van een praktijk (zoals Pasport ze maakt). */
export const TENANT_DATABASE = /^[a-z][a-z0-9_]{0,62}$/

/** De verbindingsstring voor een andere database op dezelfde server, met dezelfde gebruiker. */
export function urlFor(name: string, base = process.env.DATABASE_URL ?? '') {
    const [path, query] = base.split('?')
    return \`\${path.slice(0, path.lastIndexOf('/') + 1)}\${name}\${query === undefined ? '' : \`?\${query}\`}\`
}

// Een verbinding die wegvalt terwijl ze niets doet (bv. de server herstart): melden, niet de app laten crashen
const quiet = (name: string) => (error: Error) => console.error(\`Database \${name}: \${error.message}\`)

const main = new pg.Pool({ connectionString: process.env.DATABASE_URL })
main.on('error', quiet('DATABASE_URL'))
const pools = new Map<string, pg.Pool>()

function pool(name = tenantStore.getStore()) {
    if (!name) return main
    let tenant = pools.get(name)
    if (!tenant) {
        tenant = new pg.Pool({ connectionString: urlFor(name), max: 5 })
        tenant.on('error', quiet(name))
        pools.set(name, tenant)
    }
    return tenant
}

/** Wat zowel de database als een transactie kan. */
export interface Queryable {
    query<T>(sql: string, params?: unknown[]): Promise<T[]>
    one<T>(sql: string, params?: unknown[]): Promise<T | undefined>
    execute(sql: string, params?: unknown[]): Promise<number>
}

/** Een database met transacties (de gewone, of die van een praktijk). */
export interface Database extends Queryable {
    transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>
}

const on = (client: () => pg.Pool | pg.PoolClient): Queryable => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await client().query(sql, params)).rows as T[],
    one: async <T>(sql: string, params: unknown[] = []) => (await client().query(sql, params)).rows[0] as T | undefined,
    execute: async (sql: string, params: unknown[] = []) => (await client().query(sql, params)).rowCount ?? 0
})

function database(choose: () => pg.Pool): Database {
    return {
        ...on(choose),

        /** Alles in één transactie: lukt één query niet, dan wordt alles teruggedraaid. */
        async transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T> {
            const client = await choose().connect()
            try {
                await client.query('BEGIN')
                const result = await work(on(() => client))
                await client.query('COMMIT')
                return result
            } catch (error) {
                await client.query('ROLLBACK')
                throw error
            } finally {
                client.release()
            }
        }
    }
}

export const db = {
    ...database(() => pool()),

    /** De gewone database (DATABASE_URL), ook tijdens een aanvraag van een praktijk. */
    main: database(() => main),

    /** De database van één praktijk (voor scripts en migraties). */
    tenant: (name: string) => database(() => pool(name)),

    /** Is de database bereikbaar? (voor /api/health) */
    async ping(): Promise<boolean> {
        try {
            await main.query('SELECT 1')
            return true
        } catch {
            return false
        }
    },

    /** De verbindingen met de database van één praktijk sluiten (bv. voor ze weggegooid wordt). */
    async close(name: string) {
        const tenant = pools.get(name)
        pools.delete(name)
        await tenant?.end()
    },

    /** Alle verbindingen sluiten (aan het einde van de tests of van een script). */
    async end() {
        await Promise.all([main.end(), ...[...pools.values()].map(tenant => tenant.end())])
        pools.clear()
    }
}
`

/** De migraties als functie: voor de gewone database en voor die van elke praktijk. */
export const MIGRATIONS_TS = `import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Database } from './db.js'

/**
 * De migraties: de SQL-bestanden in migrations/postgres, op volgorde van hun naam (001_..., 002_...). Elk bestand
 * wordt één keer uitgevoerd, in een transactie, en onthouden in de tabel schema_migrations van die database.
 */
export async function migrate(database: Database, log: (file: string) => void = () => {}) {
    const dir = path.resolve('migrations', 'postgres')
    await database.execute(\`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
)\`)
    const done = new Set((await database.query<{ name: string }>('SELECT name FROM schema_migrations')).map(row => row.name))
    for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
        if (done.has(file)) continue
        await database.transaction(async tx => {
            await tx.execute(readFileSync(path.join(dir, file), 'utf8'))
            await tx.execute('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
        })
        log(file)
    }
}
`

/** npm run db:migrate: de gewone database, en de database van elke praktijk die er al is. */
export const TENANT_MIGRATE_TS = `import { db } from './db.js'
import { migrate } from './migrations.js'
import { tenantDatabases } from './tenants.js'

/**
 * npm run db:migrate (npm run dev doet het ook, vóór de server start): de gewone database (DATABASE_URL), en daarna
 * de database van elke praktijk die de backend al aanmaakte. Een nieuwe praktijk krijgt de migraties bij haar eerste
 * aanvraag.
 */
await migrate(db.main, file => console.log(\`Migratie uitgevoerd: \${file}\`))
for (const name of await tenantDatabases())
    await migrate(db.tenant(name), file => console.log(\`Migratie uitgevoerd in \${name}: \${file}\`))
await db.end()
`

/** De databases van de praktijken: aanmaken (de eerste keer) en bijhouden. */
export const TENANTS_TS = `import { db, TENANT_DATABASE } from './db.js'
import { migrate } from './migrations.js'

/**
 * Eén database per praktijk. De naam komt van Pasport (bij het aanmelden); de backend maakt de database de eerste keer
 * aan (de app-gebruiker is er eigenaar van, niemand anders mag verbinden), voert de migraties uit, en onthoudt hem in
 * de tabel tenant_databases van de gewone database (zodat npm run db:migrate ze allemaal bijwerkt).
 */
const ready = new Map<string, Promise<void>>()

async function register() {
    await db.main.execute(\`CREATE TABLE IF NOT EXISTS tenant_databases (
    name text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
)\`)
}

/** De databases van de praktijken die er al zijn. */
export async function tenantDatabases() {
    await register()
    return (await db.main.query<{ name: string }>('SELECT name FROM tenant_databases ORDER BY name')).map(row => row.name)
}

function checkName(name: string) {
    if (!TENANT_DATABASE.test(name)) throw new Error(\`Ongeldige naam voor een database: \${name}\`)
}

async function create(name: string) {
    checkName(name)
    await register()
    const exists = await db.main.one('SELECT 1 FROM pg_database WHERE datname = $1', [name])
    if (!exists) {
        // De naam is gecontroleerd (alleen a-z, 0-9 en _): veilig tussen aanhalingstekens
        await db.main.execute(\`CREATE DATABASE "\${name}"\`)
        await db.main.execute(\`REVOKE ALL ON DATABASE "\${name}" FROM PUBLIC\`)
    }
    await migrate(db.tenant(name))
    await db.main.execute('INSERT INTO tenant_databases (name) VALUES ($1) ON CONFLICT DO NOTHING', [name])
}

/** Zorgt dat de database van een praktijk bestaat en gemigreerd is (één keer per naam, ook bij gelijktijdige aanvragen). */
export function ensureTenantDatabase(name: string) {
    let promise = ready.get(name)
    if (!promise) {
        promise = create(name)
        promise.catch(() => ready.delete(name))
        ready.set(name, promise)
    }
    return promise
}

/** Een database van een praktijk weggooien (voor de tests; nooit vanuit de app). */
export async function dropTenantDatabase(name: string) {
    checkName(name)
    ready.delete(name)
    await db.close(name)
    await register()
    await db.main.execute(\`DROP DATABASE IF EXISTS "\${name}" WITH (FORCE)\`)
    await db.main.execute('DELETE FROM tenant_databases WHERE name = $1', [name])
}
`

/** Per aanvraag: de database van de praktijk van de aangemelde gebruiker. */
export const TENANT_MIDDLEWARE_TS = `import type { NextFunction, Request, Response } from 'express'
import { tenantStore } from '../database/db.js'
import { ensureTenantDatabase } from '../database/tenants.js'
import { currentTenant, currentUser, isReadOnly } from './oidc.js'

/** Altijd bereikbaar, ook zonder praktijk: aanmelden en de gezondheid van de backend. */
const OPEN = ['/api/auth', '/api/health']
/** Lezen (na een demo mag dat nog, toevoegen of wijzigen niet). */
const READ = ['GET', 'HEAD', 'OPTIONS']

/**
 * Voor elke aanvraag: is de gebruiker aangemeld in een praktijk, dan werkt \`db\` tijdens deze aanvraag met de database
 * van die praktijk (de eerste keer wordt ze aangemaakt). Niet aangemeld: de gewone database. Aangemeld zonder praktijk
 * (Pasport gaf er geen met een licentie, bv. een superadmin): 403, nooit de gewone database. Is de demo van de praktijk
 * afgelopen, dan mag je alleen nog lezen: 403 demo-ended voor alles wat iets wijzigt.
 */
export async function withTenant(req: Request, res: Response, next: NextFunction) {
    const tenant = currentTenant(req)
    const path = req.originalUrl.split('?')[0]
    const open = OPEN.some(prefix => path === prefix || path.startsWith(\`\${prefix}/\`))
    if (!tenant) {
        if (currentUser(req)?.tenants && !open) return res.status(403).json({ error: 'no-license' })
        return next()
    }
    // De demo is afgelopen: alles nog bekijken, maar niets meer toevoegen of wijzigen (tot de praktijk een licentie koopt)
    if (isReadOnly(tenant) && !READ.includes(req.method) && !open)
        return res.status(403).json({ error: 'demo-ended' })
    try {
        await ensureTenantDatabase(tenant.database)
    } catch (error) {
        console.error(error)
        res.status(503).json({ error: 'tenant-database' })
        return
    }
    tenantStore.run(tenant.database, () => next())
}
`

export const NEST_TENANT_MIDDLEWARE_TS = `import { Injectable, NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { withTenant } from './tenant.js'

/** De database van de praktijk, voor elke route (zie src/auth/tenant.ts). */
@Injectable()
export class TenantMiddleware implements NestMiddleware {
    use(req: Request, res: Response, next: NextFunction) {
        return withTenant(req, res, next)
    }
}
`

/** De test: twee praktijken, elk hun eigen database (tegen de echte PostgreSQL). */
export const TENANT_TEST_TS = `import { afterAll, describe, expect, it } from 'vitest'
import { db, tenantStore, urlFor } from '../src/database/db.js'
import { dropTenantDatabase, ensureTenantDatabase, tenantDatabases } from '../src/database/tenants.js'

describe('één database per praktijk (tegen de echte database)', () => {
    const names = [\`test_praktijk_a_\${process.pid}\`, \`test_praktijk_b_\${process.pid}\`]

    afterAll(async () => {
        for (const name of names) await dropTenantDatabase(name)
        await db.end()
    })

    it('een praktijk krijgt haar eigen database, met de migraties', async () => {
        await Promise.all([ensureTenantDatabase(names[0]), ensureTenantDatabase(names[0])])
        expect(await tenantDatabases()).toContain(names[0])
        const migrations = await db.tenant(names[0]).query<{ name: string }>('SELECT name FROM schema_migrations')
        expect(migrations.length).toBeGreaterThan(0)
    })

    it('elke praktijk ziet alleen haar eigen gegevens', async () => {
        for (const name of names) await ensureTenantDatabase(name)
        const [a, b] = names
        await tenantStore.run(a, () => db.execute("INSERT INTO notes (title) VALUES ('alleen in a')"))
        const titles = async (name?: string) => {
            const read = () => db.query<{ title: string }>('SELECT title FROM notes')
            return (await (name ? tenantStore.run(name, read) : read())).map(note => note.title)
        }
        expect(await titles(a)).toContain('alleen in a')
        expect(await titles(b)).not.toContain('alleen in a')
        expect(await titles()).not.toContain('alleen in a')
    })

    it('een ongeldige naam wordt geweigerd', async () => {
        await expect(ensureTenantDatabase('Drop"; --')).rejects.toThrow('Ongeldige naam')
    })

    it('de verbinding voor een praktijk: dezelfde server en gebruiker, een andere database', () => {
        expect(urlFor('kidi_a', 'postgres://app:pw@localhost:5433/kidi')).toBe('postgres://app:pw@localhost:5433/kidi_a')
        expect(urlFor('kidi_a', 'postgres://app:pw@/kidi?host=/cloudsql/x')).toBe('postgres://app:pw@/kidi_a?host=/cloudsql/x')
    })
})
`

/** Wie de rondleiding al zag, per gebruiker (in de gewone database: wie in twee praktijken werkt, ziet ze één keer). */
const TOUR_TS = `import { db } from '../database/db.js'

/**
 * De rondleiding bij de eerste aanmelding: wie ze zag (afgerond of overgeslagen), krijgt ze niet meer vanzelf, op geen
 * enkel toestel. In de gewone database: wie in twee praktijken werkt, ziet ze één keer.
 */
let ready: Promise<unknown> | undefined

function table() {
    ready ??= db.main.execute(\`CREATE TABLE IF NOT EXISTS tour_seen (
    sub text PRIMARY KEY,
    seen_at timestamptz NOT NULL DEFAULT now()
)\`)
    ready.catch(() => (ready = undefined))
    return ready
}

export const tour = {
    async seen(sub: string) {
        await table()
        return !!(await db.main.one('SELECT 1 FROM tour_seen WHERE sub = $1', [sub]))
    },

    async markSeen(sub: string) {
        await table()
        await db.main.execute('INSERT INTO tour_seen (sub) VALUES ($1) ON CONFLICT DO NOTHING', [sub])
    },

    /** Weer een eerste aanmelding (voor de tests). */
    async forget(sub: string) {
        await table()
        await db.main.execute('DELETE FROM tour_seen WHERE sub = $1', [sub])
    }
}
`

/** De bestanden voor één database per praktijk (bovenop die van PostgreSQL). */
export const tenantFiles = framework => ({
    'src/database/db.ts': TENANT_DB_TS,
    'src/database/migrations.ts': MIGRATIONS_TS,
    'src/database/migrate.ts': TENANT_MIGRATE_TS,
    'src/database/tenants.ts': TENANTS_TS,
    'src/auth/tenant.ts': TENANT_MIDDLEWARE_TS,
    'src/auth/tour.ts': TOUR_TS,
    ...(framework === 'nestjs'
        ? { 'src/auth/tenant.middleware.ts': NEST_TENANT_MIDDLEWARE_TS, 'test/tenants.e2e-spec.ts': TENANT_TEST_TS }
        : { 'test/tenants.test.ts': TENANT_TEST_TS })
})
