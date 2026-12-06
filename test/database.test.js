import { test } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { askDatabase, databases, NO_DATABASE } from '../src/databases/index.js'
import {
    appRole,
    askPostgres,
    connectionMessage,
    DATABASE_NAME,
    databaseScripts,
    freePort,
    newPassword,
    provision,
    suggestDatabaseName
} from '../src/databases/postgres.js'
import { composeFile, databaseUrl, envExample, envFile, SHARED_FILES } from '../src/databases/postgres-files.js'
import { expressDatabaseFiles } from '../src/backends/express.js'
import { nestjs } from '../src/backends/nestjs.js'

const DOCKER = {
    database: 'postgres',
    where: 'docker',
    name: 'mijn_app',
    host: 'localhost',
    port: 5433,
    adminUser: 'postgres',
    adminPassword: 'beheer',
    appPassword: 'a+b/c'
}

/** Nagebootste vragen: antwoorden per vraag (een array = na elkaar), en wat er gevraagd werd. */
function fakePrompts(answers) {
    const asked = []
    const answer = async config => {
        asked.push(config)
        const value = answers[config.message]
        const next = Array.isArray(value) ? value.shift() : value
        if (next === undefined) assert.fail(`onverwachte vraag: ${config.message}`)
        if (config.validate) {
            const valid = await config.validate(next)
            if (valid !== true) throw new Error(`ongeldig: ${valid}`)
        }
        return next
    }
    return { asked, select: answer, input: answer, password: answer }
}

test('de vraag "Welke database?": nu enkel PostgreSQL (of geen), later kan er meer bij', async () => {
    assert.deepEqual(Object.keys(databases), ['postgres'])
    const prompts = fakePrompts({ 'Welke database wil je gebruiken?': 'none' })
    assert.equal(await askDatabase({ projectDir: 'X:/p', prompts }), null)
    assert.deepEqual(
        prompts.asked[0].choices.map(choice => choice.value),
        ['postgres', NO_DATABASE.id]
    )
})

test('namen: een voorstel uit de map, en wat PostgreSQL (met _app erachter) toelaat', () => {
    assert.equal(suggestDatabaseName('D:/Mijn Project (2)'), 'mijn_project_2')
    assert.equal(suggestDatabaseName('D:/2025-site'), 'db_2025_site')
    assert.equal(suggestDatabaseName('D:/---'), 'app')
    assert.ok(DATABASE_NAME.test('shop') && DATABASE_NAME.test('a'.repeat(59)))
    assert.ok(!DATABASE_NAME.test('Shop') && !DATABASE_NAME.test('1shop') && !DATABASE_NAME.test('a'.repeat(60)))
    assert.equal(appRole('shop'), 'shop_app')
    assert.match(newPassword(), /^[A-Za-z0-9_-]{32}$/)
})

test('Docker: naam vragen, een vrije poort (5432 kan bezet zijn door een lokale PostgreSQL), sterke wachtwoorden', async () => {
    const prompts = fakePrompts({ 'Waar draait de database?': 'docker', 'Hoe heet de database?': 'shop' })
    const database = await askPostgres({ projectDir: 'X:/shop', prompts, portFree: async port => port !== 5432 })
    assert.equal(database.where, 'docker')
    assert.equal(database.port, 5433)
    assert.equal(database.name, 'shop')
    assert.notEqual(database.adminPassword, database.appPassword)
    assert.equal(prompts.asked[1].default, 'shop')
    assert.equal(await freePort(async () => true), 5432)
})

test('lokaal: lukt de verbinding niet, dan zeggen waarom en opnieuw vragen; een bezette naam wordt geweigerd', async () => {
    const lines = []
    const connections = []
    const prompts = fakePrompts({
        'Waar draait de database?': 'local',
        'Adres van de PostgreSQL-server?': ['localhost', 'localhost'],
        'Poort?': ['5432', '5432'],
        'Beheerder (maakt de database en de gebruiker aan)?': ['postgres', 'postgres'],
        'Wachtwoord van postgres?': ['fout', 'goed'],
        'Hoe heet de database?': 'shop'
    })
    const database = await askPostgres({
        projectDir: 'X:/shop',
        prompts,
        log: line => lines.push(line),
        connect: async server => {
            connections.push(server.adminPassword)
            if (server.adminPassword === 'fout') throw Object.assign(new Error('auth'), { code: '28P01' })
            return {
                query: async (_sql, [name]) => ({ rows: name === 'bezet' ? [{ owner: 'iemand' }] : [] }),
                end: async () => {}
            }
        }
    })
    assert.deepEqual(connections, ['fout', 'goed'])
    assert.match(lines.join('\n'), /gebruiker postgres of het wachtwoord klopt niet\. Probeer opnieuw/)
    assert.deepEqual(
        { where: database.where, name: database.name, port: database.port, adminPassword: database.adminPassword },
        { where: 'local', name: 'shop', port: 5432, adminPassword: 'goed' }
    )
    const nameQuestion = prompts.asked.find(item => item.message === 'Hoe heet de database?')
    assert.match(await nameQuestion.validate('bezet'), /bestaat al \(eigenaar iemand\)/)
    assert.equal(await nameQuestion.validate('shop'), true)
})

test('foutmeldingen in gewone woorden', () => {
    const server = { host: 'localhost', port: 5432, adminUser: 'postgres' }
    assert.equal(connectionMessage({ code: 'ECONNREFUSED' }, server), 'poort 5432 op localhost antwoordt niet: draait PostgreSQL?')
    assert.equal(connectionMessage({ code: 'ENOTFOUND' }, { ...server, host: 'db.x' }), 'db.x bestaat niet')
})

test('.env: de app verbindt met de approle (nooit de beheerder); bij Docker ook het wachtwoord voor compose', () => {
    assert.equal(databaseUrl(DOCKER), 'postgres://mijn_app_app:a%2Bb%2Fc@localhost:5433/mijn_app')
    assert.match(envFile(DOCKER), /^DATABASE_URL=postgres:\/\/mijn_app_app:/m)
    assert.match(envFile(DOCKER), /^POSTGRES_PASSWORD=beheer$/m)
    const local = envFile({ ...DOCKER, where: 'local' })
    assert.doesNotMatch(local, /POSTGRES_PASSWORD|beheer/)
    assert.doesNotMatch(envExample(DOCKER), /beheer|a\+b/)
})

test('docker-compose: eigen projectnaam, de gekozen poort, een volume en een healthcheck', () => {
    const compose = composeFile(DOCKER)
    assert.match(compose, /^name: mijn-app$/m)
    assert.match(compose, /image: postgres:18-alpine/)
    assert.match(compose, /- '5433:5432'/)
    assert.match(compose, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD\}/)
    assert.match(compose, /pg_isready/)
})

test('npm run dev doet alles vanzelf: (Docker starten,) migreren, dan de server', () => {
    assert.deepEqual(databaseScripts(DOCKER, 'nest start --watch'), {
        'db:up': 'docker compose up -d --wait',
        'db:down': 'docker compose down',
        'db:migrate': 'tsx src/database/migrate.ts',
        dev: 'npm run db:up && npm run db:migrate && nest start --watch'
    })
    assert.equal(databaseScripts({ ...DOCKER, where: 'local' }, 'x').dev, 'npm run db:migrate && x')
})

test('de bestanden in de backend: alleen pg, SQL met parameters, geen ORM', () => {
    const all = Object.values({ ...SHARED_FILES, ...expressDatabaseFiles() }).join('\n')
    assert.doesNotMatch(all, /kysely|prisma|typeorm|drizzle|sequelize/i)
    assert.match(SHARED_FILES['src/database/db.ts'], /import pg from 'pg'/)
    assert.match(SHARED_FILES['migrations/postgres/001_notes.sql'], /CREATE TABLE notes/)
    assert.match(SHARED_FILES['src/notes/notes.repository.ts'], /WHERE id = \$1/)
    const express = expressDatabaseFiles()
    assert.match(express['src/app.ts'], /app\.use\('\/api\/notes', notesRouter\)/)
    assert.match(express['test/app.test.ts'], /database: 'ok'/)
})

test('NestJS met een database: de stappen na de bestanden en vóór de controle', () => {
    const titles = nestjs.steps({ projectDir: 'X:/p', answers: {}, database: DOCKER }).map(step => step.title)
    const at = text => titles.findIndex(title => title.includes(text))
    assert.ok(at('PostgreSQL in Docker starten (poort 5433)') > at('/api/health'))
    assert.ok(at('De migraties uitvoeren') < at('Controle: build'))
})

// Tegen een echte PostgreSQL: zet PROJECTX_TEST_PG op een beheerder, bv. postgres://postgres:ww@localhost:5499/postgres
const admin = process.env.PROJECTX_TEST_PG
test('provision: database en approle aanmaken (echte PostgreSQL)', { skip: !admin && 'PROJECTX_TEST_PG niet gezet' }, async () => {
    const url = new URL(admin)
    const name = `projectx_test_${Date.now()}`
    const database = {
        name,
        host: url.hostname,
        port: Number(url.port),
        adminUser: decodeURIComponent(url.username),
        adminPassword: decodeURIComponent(url.password),
        appPassword: newPassword()
    }
    const root = new pg.Client({ connectionString: admin })
    await root.connect()
    try {
        await provision(database)
        // twee keer mag: de approle krijgt een nieuw wachtwoord, de database blijft
        database.appPassword = newPassword()
        await provision(database)

        const app = new pg.Client({ connectionString: databaseUrl(database) })
        await app.connect()
        const { rows } = await app.query(
            'SELECT current_user, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user'
        )
        assert.deepEqual(rows[0], { current_user: `${name}_app`, rolsuper: false, rolcreatedb: false, rolcreaterole: false })
        // de approle mag tabellen maken in haar eigen database
        await app.query('CREATE TABLE t (id int)')
        await app.end()

        // een andere gebruiker mag niet verbinden
        await root.query("CREATE ROLE projectx_test_ander LOGIN PASSWORD 'x'")
        const other = new pg.Client({ host: database.host, port: database.port, user: 'projectx_test_ander', password: 'x', database: name })
        await assert.rejects(other.connect(), /permission denied/)
        await other.end().catch(() => {})

        // een database van iemand anders: weigeren
        await assert.rejects(provision({ ...database, name: 'postgres' }), /bestaat al en is van postgres/)
    } finally {
        await root.query(`DROP DATABASE IF EXISTS "${name}"`)
        await root.query(`DROP ROLE IF EXISTS "${name}_app"`)
        await root.query('DROP ROLE IF EXISTS projectx_test_ander')
        await root.end()
    }
})
