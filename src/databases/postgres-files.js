/**
 * De bestanden die PostgreSQL aan de backend toevoegt: een eigen kleine SQL-laag (geen ORM, alleen de driver `pg`),
 * migraties in gewone SQL en de voorbeeldtabel notes met API-routes en tests. Alle SQL staat in src/database en
 * src/notes/notes.repository.ts: de routes praten nooit rechtstreeks met pg, zodat er later een andere database
 * naast kan komen.
 */

/** De verbindingsstring voor de app (met de approle, nooit met de beheerder). */
export const databaseUrl = ({ host, port, name, appPassword }) =>
    `postgres://${name}_app:${encodeURIComponent(appPassword)}@${host}:${port}/${name}`

/** .env van de backend (staat in .gitignore). Bij Docker ook het wachtwoord van de beheerder, voor docker compose. */
export const envFile = database =>
    `# De database (ProjectX CLI). Niet in git: dit bestand staat in .gitignore.
# De app verbindt met een eigen gebruiker (${database.name}_app) die alleen deze database mag gebruiken.
DATABASE_URL=${databaseUrl(database)}
${database.where === 'docker' ? `# Alleen voor docker compose (de beheerder van de PostgreSQL in Docker)\nPOSTGRES_PASSWORD=${database.adminPassword}\n` : ''}`

/** Het voorbeeld voor .env (wel in git), zonder echte wachtwoorden. */
export const envExample = database =>
    `DATABASE_URL=postgres://${database.name}_app:WACHTWOORD@${database.host}:${database.port}/${database.name}
${database.where === 'docker' ? 'POSTGRES_PASSWORD=WACHTWOORD\n' : ''}`

/** PostgreSQL in Docker: een eigen projectnaam (geen botsing met andere projecten), een volume en een healthcheck. */
export const composeFile = ({ name, port }) => `# PostgreSQL voor dit project (ProjectX CLI). Starten: npm run db:up, stoppen: npm run db:down.
# Het wachtwoord van de beheerder staat in .env (POSTGRES_PASSWORD); de app gebruikt haar eigen gebruiker ${name}_app.
name: ${name.replaceAll('_', '-')}

services:
    postgres:
        image: postgres:18-alpine
        restart: unless-stopped
        environment:
            POSTGRES_PASSWORD: \${POSTGRES_PASSWORD}
        ports:
            - '${port}:5432'
        volumes:
            - data:/var/lib/postgresql
        healthcheck:
            test: ['CMD-SHELL', 'pg_isready -U postgres']
            interval: 2s
            timeout: 3s
            retries: 30

volumes:
    data:
`

const DB_TS = `import { existsSync } from 'node:fs'
import pg from 'pg'

/**
 * De database: gewone SQL met parameters ($1, $2 ...), geen ORM. De verbinding komt uit DATABASE_URL (in .env).
 *
 *   const notes = await db.query<Note>('SELECT * FROM notes ORDER BY created_at DESC')
 *   const note = await db.one<Note>('SELECT * FROM notes WHERE id = $1', [id])
 */
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env')

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })

/** Wat zowel de database als een transactie kan. */
export interface Queryable {
    query<T>(sql: string, params?: unknown[]): Promise<T[]>
    one<T>(sql: string, params?: unknown[]): Promise<T | undefined>
    execute(sql: string, params?: unknown[]): Promise<number>
}

const on = (client: pg.Pool | pg.PoolClient): Queryable => ({
    query: async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[],
    one: async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows[0] as T | undefined,
    execute: async (sql: string, params: unknown[] = []) => (await client.query(sql, params)).rowCount ?? 0
})

export const db = {
    ...on(pool),

    /** Alles in één transactie: lukt één query niet, dan wordt alles teruggedraaid. */
    async transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T> {
        const client = await pool.connect()
        try {
            await client.query('BEGIN')
            const result = await work(on(client))
            await client.query('COMMIT')
            return result
        } catch (error) {
            await client.query('ROLLBACK')
            throw error
        } finally {
            client.release()
        }
    },

    /** Is de database bereikbaar? (voor /api/health) */
    async ping(): Promise<boolean> {
        try {
            await pool.query('SELECT 1')
            return true
        } catch {
            return false
        }
    },

    /** De verbindingen sluiten (aan het einde van de tests of van een script). */
    end: () => pool.end()
}
`

const MIGRATE_TS = `import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { db } from './db.js'

/**
 * De migraties: de SQL-bestanden in migrations/postgres, op volgorde van hun naam (001_..., 002_...). Elk bestand
 * wordt één keer uitgevoerd, in een transactie, en onthouden in de tabel schema_migrations.
 * Starten: npm run db:migrate (npm run dev doet het ook, vóór de server start).
 */
const dir = path.resolve('migrations', 'postgres')

await db.execute(\`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
)\`)
const done = new Set((await db.query<{ name: string }>('SELECT name FROM schema_migrations')).map(row => row.name))

for (const file of readdirSync(dir).filter(name => name.endsWith('.sql')).sort()) {
    if (done.has(file)) continue
    await db.transaction(async tx => {
        await tx.execute(readFileSync(path.join(dir, file), 'utf8'))
        await tx.execute('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
    })
    console.log(\`Migratie uitgevoerd: \${file}\`)
}
await db.end()
`

const NOTES_SQL = `-- De voorbeeldtabel van ProjectX CLI: notities. Een nieuwe tabel? Maak 002_naam.sql aan en voer npm run db:migrate uit.
CREATE TABLE notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL CHECK (length(trim(title)) > 0),
    body text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notes_created_at ON notes (created_at DESC);
`

const REPOSITORY_TS = `import { db } from '../database/db.js'

/** Een notitie, zoals de API ze teruggeeft. */
export interface Note {
    id: string
    title: string
    body: string
    created_at: string
    updated_at: string
}

/** Wat je meestuurt bij maken of wijzigen. */
export interface NoteInput {
    title: string
    body?: string
}

const COLUMNS = 'id, title, body, created_at, updated_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Een geldige notitie? Geeft de fout terug, of null. */
export function validateNote(input: unknown): string | null {
    const { title, body } = (input ?? {}) as Record<string, unknown>
    if (typeof title !== 'string' || !title.trim()) return 'title is verplicht'
    if (body !== undefined && typeof body !== 'string') return 'body moet tekst zijn'
    return null
}

/** Alle SQL van de notities staat hier: de routes praten alleen met deze functies. */
export const notes = {
    list: () => db.query<Note>(\`SELECT \${COLUMNS} FROM notes ORDER BY created_at DESC\`),

    get: async (id: string) => (UUID.test(id) ? db.one<Note>(\`SELECT \${COLUMNS} FROM notes WHERE id = $1\`, [id]) : undefined),

    create: async ({ title, body = '' }: NoteInput) =>
        (await db.one<Note>(\`INSERT INTO notes (title, body) VALUES ($1, $2) RETURNING \${COLUMNS}\`, [title.trim(), body]))!,

    update: async ({ title, body = '' }: NoteInput, id: string) =>
        UUID.test(id)
            ? db.one<Note>(
                  \`UPDATE notes SET title = $1, body = $2, updated_at = now() WHERE id = $3 RETURNING \${COLUMNS}\`,
                  [title.trim(), body, id]
              )
            : undefined,

    remove: async (id: string) => UUID.test(id) && (await db.execute('DELETE FROM notes WHERE id = $1', [id])) > 0
}
`

/** De bestanden die in elke backend hetzelfde zijn. */
export const SHARED_FILES = {
    'src/database/db.ts': DB_TS,
    'src/database/migrate.ts': MIGRATE_TS,
    'migrations/postgres/001_notes.sql': NOTES_SQL,
    'src/notes/notes.repository.ts': REPOSITORY_TS
}

/** Express: de routes van notes, /api/health met de database, en de tests (tegen de echte database). */
export const EXPRESS_DATABASE_FILES = {
    'src/routes/health.ts': `import { Router } from 'express'
import { db } from '../database/db.js'

/** GET /api/health: draait de backend, en is de database bereikbaar? (voor de frontend, Docker of een monitor) */
export const healthRouter = Router()

healthRouter.get('/', async (_req, res) => {
    if (await db.ping()) res.json({ status: 'ok', database: 'ok' })
    else res.status(503).json({ status: 'error', database: 'down' })
})
`,
    'src/routes/notes.ts': `import { Router } from 'express'
import { notes, validateNote, type NoteInput } from '../notes/notes.repository.js'

/** /api/notes: de voorbeeldtabel (lijst, één, maken, wijzigen, verwijderen). */
export const notesRouter = Router()

notesRouter.get('/', async (_req, res) => {
    res.json(await notes.list())
})

notesRouter.get('/:id', async (req, res) => {
    const note = await notes.get(req.params.id)
    if (note) res.json(note)
    else res.status(404).json({ error: 'notitie niet gevonden' })
})

notesRouter.post('/', async (req, res) => {
    const error = validateNote(req.body)
    if (error) {
        res.status(400).json({ error })
        return
    }
    res.status(201).json(await notes.create(req.body as NoteInput))
})

notesRouter.put('/:id', async (req, res) => {
    const error = validateNote(req.body)
    if (error) {
        res.status(400).json({ error })
        return
    }
    const note = await notes.update(req.body as NoteInput, req.params.id)
    if (note) res.json(note)
    else res.status(404).json({ error: 'notitie niet gevonden' })
})

notesRouter.delete('/:id', async (req, res) => {
    if (await notes.remove(req.params.id)) res.status(204).end()
    else res.status(404).json({ error: 'notitie niet gevonden' })
})
`,
    'test/notes.test.ts': `import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { db } from '../src/database/db.js'

describe('de database en /api/notes (tegen de echte database)', () => {
    const app = createApp()

    afterAll(() => db.end())

    it('GET /api/health meldt ook de database', async () => {
        const response = await request(app).get('/api/health')
        expect(response.body).toEqual({ status: 'ok', database: 'ok' })
    })

    it('maken, lezen, wijzigen en verwijderen', async () => {
        const created = await request(app).post('/api/notes').send({ title: 'Test', body: 'Hallo' })
        expect(created.status).toBe(201)
        expect(created.body).toMatchObject({ title: 'Test', body: 'Hallo' })
        const { id } = created.body as { id: string }

        expect((await request(app).get('/api/notes')).body).toContainEqual(created.body)
        expect((await request(app).get(\`/api/notes/\${id}\`)).body).toEqual(created.body)

        const updated = await request(app).put(\`/api/notes/\${id}\`).send({ title: 'Nieuw' })
        expect(updated.status).toBe(200)
        expect(updated.body).toMatchObject({ id, title: 'Nieuw', body: '' })

        expect((await request(app).delete(\`/api/notes/\${id}\`)).status).toBe(204)
        expect((await request(app).get(\`/api/notes/\${id}\`)).status).toBe(404)
    })

    it('een lege titel: 400', async () => {
        const response = await request(app).post('/api/notes').send({ title: '  ' })
        expect(response.status).toBe(400)
    })

    it('een onbekende of ongeldige id: 404', async () => {
        expect((await request(app).get('/api/notes/00000000-0000-0000-0000-000000000000')).status).toBe(404)
        expect((await request(app).delete('/api/notes/geen-id')).status).toBe(404)
    })
})
`
}

/** NestJS: een NotesModule (controller en service), /api/health met de database, en de tests. */
export const NEST_DATABASE_FILES = {
    'src/health/health.controller.ts': `import { Controller, Get, ServiceUnavailableException } from '@nestjs/common'
import { db } from '../database/db.js'

/** GET /api/health: draait de backend, en is de database bereikbaar? (voor de frontend, Docker of een monitor) */
@Controller('api/health')
export class HealthController {
    @Get()
    async check() {
        if (!(await db.ping())) throw new ServiceUnavailableException({ status: 'error', database: 'down' })
        return { status: 'ok', database: 'ok' }
    }
}
`,
    'src/health/health.controller.spec.ts': `import { Test, TestingModule } from '@nestjs/testing'
import { HealthController } from './health.controller.js'

describe('HealthController', () => {
    let controller: HealthController

    beforeEach(async () => {
        const app: TestingModule = await Test.createTestingModule({ controllers: [HealthController] }).compile()
        controller = app.get(HealthController)
    })

    it('geeft status ok, met de database', async () => {
        expect(await controller.check()).toEqual({ status: 'ok', database: 'ok' })
    })
})
`,
    'src/notes/notes.service.ts': `import { Injectable, NotFoundException } from '@nestjs/common'
import { notes, type Note, type NoteInput } from './notes.repository.js'

/** De notities: de SQL staat in notes.repository.ts, hier alleen wat er gebeurt als iets niet bestaat. */
@Injectable()
export class NotesService {
    list(): Promise<Note[]> {
        return notes.list()
    }

    async get(id: string): Promise<Note> {
        return (await notes.get(id)) ?? this.notFound()
    }

    create(input: NoteInput): Promise<Note> {
        return notes.create(input)
    }

    async update(id: string, input: NoteInput): Promise<Note> {
        return (await notes.update(input, id)) ?? this.notFound()
    }

    async remove(id: string): Promise<void> {
        if (!(await notes.remove(id))) this.notFound()
    }

    private notFound(): never {
        throw new NotFoundException('notitie niet gevonden')
    }
}
`,
    'src/notes/notes.controller.ts': `import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common'
import { validateNote, type NoteInput } from './notes.repository.js'
import { NotesService } from './notes.service.js'

/** /api/notes: de voorbeeldtabel (lijst, één, maken, wijzigen, verwijderen). */
@Controller('api/notes')
export class NotesController {
    constructor(private readonly notes: NotesService) {}

    @Get()
    list() {
        return this.notes.list()
    }

    @Get(':id')
    get(@Param('id') id: string) {
        return this.notes.get(id)
    }

    @Post()
    create(@Body() body: unknown) {
        return this.notes.create(valid(body))
    }

    @Put(':id')
    update(@Param('id') id: string, @Body() body: unknown) {
        return this.notes.update(id, valid(body))
    }

    @Delete(':id')
    @HttpCode(204)
    remove(@Param('id') id: string) {
        return this.notes.remove(id)
    }
}

function valid(body: unknown): NoteInput {
    const error = validateNote(body)
    if (error) throw new BadRequestException(error)
    return body as NoteInput
}
`,
    'src/notes/notes.module.ts': `import { Module } from '@nestjs/common'
import { NotesController } from './notes.controller.js'
import { NotesService } from './notes.service.js'

@Module({
    controllers: [NotesController],
    providers: [NotesService]
})
export class NotesModule {}
`,
    'src/app.module.ts': `import { Module } from '@nestjs/common'
import { AppController } from './app.controller.js'
import { AppService } from './app.service.js'
import { HealthController } from './health/health.controller.js'
import { NotesModule } from './notes/notes.module.js'

@Module({
    imports: [NotesModule],
    controllers: [AppController, HealthController],
    providers: [AppService]
})
export class AppModule {}
`,
    'test/health.e2e-spec.ts': `import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { App } from 'supertest/types.js'
import { AppModule } from './../src/app.module.js'

describe('/api/health en /api/notes (e2e, tegen de echte database)', () => {
    let app: INestApplication<App>

    beforeEach(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile()
        app = moduleFixture.createNestApplication()
        await app.init()
    })

    afterEach(async () => {
        await app.close()
    })

    it('GET /api/health meldt ook de database', () => {
        return request(app.getHttpServer()).get('/api/health').expect(200).expect({ status: 'ok', database: 'ok' })
    })

    it('maken, lezen, wijzigen en verwijderen', async () => {
        const server = app.getHttpServer()
        const created = await request(server).post('/api/notes').send({ title: 'Test', body: 'Hallo' }).expect(201)
        expect(created.body).toMatchObject({ title: 'Test', body: 'Hallo' })
        const { id } = created.body as { id: string }

        expect((await request(server).get('/api/notes')).body).toContainEqual(created.body)
        await request(server).get(\`/api/notes/\${id}\`).expect(200, created.body)
        const updated = await request(server).put(\`/api/notes/\${id}\`).send({ title: 'Nieuw' }).expect(200)
        expect(updated.body).toMatchObject({ id, title: 'Nieuw', body: '' })
        await request(server).delete(\`/api/notes/\${id}\`).expect(204)
        await request(server).get(\`/api/notes/\${id}\`).expect(404)
    })

    it('een lege titel: 400, een onbekende id: 404', async () => {
        await request(app.getHttpServer()).post('/api/notes').send({ title: '' }).expect(400)
        await request(app.getHttpServer()).delete('/api/notes/geen-id').expect(404)
    })
})
`
}
