import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import pg from 'pg'
import { addScripts, writeFiles } from '../files.js'
import { run } from '../runner.js'
import { composeFile, envExample, envFile, SHARED_FILES } from './postgres-files.js'

/**
 * PostgreSQL als database. Twee vragen: waar draait ze (Docker of lokaal), en hoe heet de database. De CLI maakt de
 * database aan met een eigen gebruiker (de approle `<naam>_app`, geen beheerder), zet de verbinding in backend/.env
 * en voegt een kleine SQL-laag, migraties en de voorbeeldtabel notes aan de backend toe.
 * Het wachtwoord van de beheerder wordt alleen gebruikt om de database aan te maken en nergens bewaard (bij Docker
 * staat het in backend/.env, want docker compose heeft het nodig).
 */

export const DEFAULT_PORT = 5432

/** Een geldige naam voor de database: kleine letters, cijfers en underscore (de approle krijgt er nog _app bij). */
export const DATABASE_NAME = /^[a-z_][a-z0-9_]{0,58}$/

/** Een voorstel uit de mapnaam: `Mijn Project` wordt `mijn_project`. */
export function suggestDatabaseName(projectDir) {
    const name = path
        .basename(path.resolve(projectDir))
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 59)
    if (!name) return 'app'
    return /^[0-9]/.test(name) ? `db_${name}`.slice(0, 59) : name
}

/** De eigen gebruiker van de app. */
export const appRole = name => `${name}_app`

/** Een sterk wachtwoord (32 tekens, veilig in een URL). */
export const newPassword = () => randomBytes(24).toString('base64url')

/** Een fout van pg in gewone woorden. */
export function connectionMessage(error, { host, port, adminUser }) {
    if (error?.code === 'ECONNREFUSED') return `poort ${port} op ${host} antwoordt niet: draait PostgreSQL?`
    if (error?.code === 'ENOTFOUND') return `${host} bestaat niet`
    if (error?.code === '28P01' || error?.code === '28000') return `gebruiker ${adminUser} of het wachtwoord klopt niet`
    return error?.message ?? String(error)
}

/** Een verbinding als beheerder (met de database `postgres`, of een andere). */
async function connectAdmin({ host, port, adminUser, adminPassword }, database = 'postgres') {
    const client = new pg.Client({ host, port, user: adminUser, password: adminPassword, database, connectionTimeoutMillis: 5000 })
    await client.connect()
    return client
}

/** Is de poort vrij? Iets dat al luistert (bv. een lokale PostgreSQL) antwoordt op een verbinding. */
export function isPortFree(port, host = 'localhost') {
    return new Promise(resolve => {
        const socket = net.connect({ port, host })
        socket.setTimeout(1000)
        socket.once('connect', () => (socket.destroy(), resolve(false)))
        socket.once('timeout', () => (socket.destroy(), resolve(true)))
        socket.once('error', () => resolve(true))
    })
}

/** De eerste vrije poort vanaf 5432 (voor Docker: een lokale PostgreSQL zit vaak al op 5432). */
export async function freePort(portFree = isPortFree, from = DEFAULT_PORT) {
    for (let port = from; port < from + 100; port++) if (await portFree(port)) return port
    throw new Error(`geen vrije poort gevonden vanaf ${from}`)
}

/** Wie is de eigenaar van de database, of null als ze nog niet bestaat? */
async function databaseOwner(client, name) {
    const { rows } = await client.query('SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname = $1', [name])
    return rows[0]?.owner ?? null
}

/**
 * De vragen. Lokaal: de gegevens van de beheerder, met een test van de verbinding (lukt die niet, dan zeggen we
 * waarom en vragen we opnieuw), en een naam die nog vrij is of al van de approle is.
 */
export async function askPostgres({ projectDir, prompts, log = console.log, portFree = isPortFree, connect = connectAdmin }) {
    const where = await prompts.select({
        message: 'Waar draait de database?',
        choices: [
            { name: 'Docker', value: 'docker', description: 'PostgreSQL in een container, de CLI zet ze voor je klaar' },
            { name: 'Lokaal', value: 'local', description: 'PostgreSQL staat al op je pc of server' }
        ]
    })

    if (where === 'docker') {
        const name = await askName({ projectDir, prompts })
        return {
            database: 'postgres',
            where,
            name,
            host: 'localhost',
            port: await freePort(portFree),
            adminUser: 'postgres',
            adminPassword: newPassword(),
            appPassword: newPassword()
        }
    }

    // Lokaal: de beheerder, tot de verbinding lukt
    let server = { host: 'localhost', port: DEFAULT_PORT, adminUser: 'postgres' }
    for (;;) {
        const host = (await prompts.input({ message: 'Adres van de PostgreSQL-server?', default: server.host })).trim()
        const port = Number(
            await prompts.input({
                message: 'Poort?',
                default: String(server.port),
                validate: value => (/^\d{1,5}$/.test(value.trim()) ? true : 'Een poortnummer, bv. 5432.')
            })
        )
        const adminUser = (
            await prompts.input({ message: 'Beheerder (maakt de database en de gebruiker aan)?', default: server.adminUser })
        ).trim()
        const adminPassword = await prompts.password({ message: `Wachtwoord van ${adminUser}?`, mask: '*' })
        server = { host, port, adminUser, adminPassword }
        let client
        try {
            client = await connect(server)
        } catch (error) {
            log(`De verbinding lukt niet: ${connectionMessage(error, server)}. Probeer opnieuw.`)
            continue
        }
        try {
            const name = await askName({
                projectDir,
                prompts,
                check: async value => {
                    const owner = await databaseOwner(client, value)
                    return owner && owner !== appRole(value)
                        ? `De database ${value} bestaat al (eigenaar ${owner}): kies een andere naam.`
                        : true
                }
            })
            return { database: 'postgres', where, name, ...server, appPassword: newPassword() }
        } finally {
            await client.end()
        }
    }
}

async function askName({ projectDir, prompts, check = async () => true }) {
    return (
        await prompts.input({
            message: 'Hoe heet de database?',
            default: suggestDatabaseName(projectDir),
            validate: async value => {
                const name = value.trim()
                if (!DATABASE_NAME.test(name)) return 'Kleine letters, cijfers en underscore, beginnend met een letter (max. 59 tekens).'
                return check(name)
            }
        })
    ).trim()
}

const ident = name => `"${name.replaceAll('"', '""')}"`

/**
 * De database en de approle aanmaken (of bijwerken). De approle mag inloggen en is eigenaar van alleen deze
 * database: geen beheerder, geen nieuwe gebruikers. Niemand anders mag verbinden (behalve beheerders). Nieuwe databases
 * alleen met `database.tenants` (aanmelden met een database): dan maakt de app er één per praktijk.
 */
export async function provision(database, { connect = connectAdmin } = {}) {
    const role = appRole(database.name)
    const client = await connect(database)
    try {
        const literal = client.escapeLiteral(database.appPassword)
        const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])
        await client.query(
            `${rowCount ? 'ALTER' : 'CREATE'} ROLE ${ident(role)} WITH LOGIN PASSWORD ${literal} NOSUPERUSER ${database.tenants ? 'CREATEDB' : 'NOCREATEDB'} NOCREATEROLE`
        )
        const owner = await databaseOwner(client, database.name)
        if (owner && owner !== role) throw new Error(`de database ${database.name} bestaat al en is van ${owner}: kies een andere naam`)
        if (!owner) await client.query(`CREATE DATABASE ${ident(database.name)} OWNER ${ident(role)}`)
        await client.query(`REVOKE ALL ON DATABASE ${ident(database.name)} FROM PUBLIC`)
        await client.query(`GRANT CONNECT, TEMPORARY ON DATABASE ${ident(database.name)} TO ${ident(role)}`)
    } finally {
        await client.end()
    }
}

/** Wacht tot de beheerder kan verbinden (de container is net gestart). */
async function waitForServer(database, { connect = connectAdmin, timeout = 60_000 } = {}) {
    const deadline = Date.now() + timeout
    for (;;) {
        try {
            await (await connect(database)).end()
            return
        } catch (error) {
            if (Date.now() > deadline) throw new Error(`PostgreSQL in Docker antwoordt niet: ${connectionMessage(error, database)}`)
            await new Promise(resolve => setTimeout(resolve, 1000))
        }
    }
}

/** De scripts in de backend: migreren, en bij Docker de database starten en stoppen. `npm run dev` doet alles vanzelf. */
export function databaseScripts(database, devCommand) {
    const docker = database.where === 'docker'
    return {
        ...(docker && { 'db:up': 'docker compose up -d --wait', 'db:down': 'docker compose down' }),
        'db:migrate': 'tsx src/database/migrate.ts',
        dev: `${docker ? 'npm run db:up && ' : ''}npm run db:migrate && ${devCommand}`
    }
}

/**
 * De stappen, in de backend (`root`): de database klaarzetten, de bestanden schrijven, pg installeren en migreren.
 * `files` zijn de extra bestanden van de backend (Express of NestJS); `devCommand` is hoe die backend in dev start.
 */
export function postgresSteps({ root, database, files, devCommand, exec = run, connect = connectAdmin }) {
    const docker = database.where === 'docker'
    return [
        {
            seconds: docker ? 25 : 2,
            title: docker
                ? `PostgreSQL in Docker starten (poort ${database.port}) en de database ${database.name} aanmaken`
                : `De database ${database.name} aanmaken op ${database.host}:${database.port}`,
            run: async () => {
                await writeFiles(root, {
                    '.env': envFile(database),
                    '.env.example': envExample(database),
                    ...(docker && { 'docker-compose.yml': composeFile(database) })
                })
                const ignore = path.join(root, '.gitignore')
                if (!existsSync(ignore) || !/^\.env$/m.test(readFileSync(ignore, 'utf8'))) appendFileSync(ignore, '\n.env\n')
                if (docker) {
                    try {
                        await exec('docker', ['info'])
                    } catch {
                        throw new Error('Docker draait niet: start Docker Desktop en probeer opnieuw (of kies "Lokaal").')
                    }
                    await exec('docker', ['compose', 'up', '-d', '--wait'], { cwd: root })
                    await waitForServer(database, { connect })
                }
                await provision(database, { connect })
            }
        },
        {
            seconds: 6,
            title: 'De SQL-laag, migraties en /api/notes (pg, geen ORM)',
            run: async () => {
                await writeFiles(root, { ...SHARED_FILES, ...files })
                await exec('npm', ['install', 'pg@latest'], { cwd: root })
                await exec('npm', ['install', '--save-dev', '@types/pg@latest', 'tsx@latest'], { cwd: root })
                await addScripts(root, databaseScripts(database, devCommand))
            }
        },
        {
            seconds: 3,
            title: 'De migraties uitvoeren (de tabel notes)',
            run: () => exec('npm', ['run', 'db:migrate'], { cwd: root })
        }
    ]
}

export const postgres = {
    id: 'postgres',
    label: 'PostgreSQL',
    description: 'aanbevolen: in Docker of lokaal, met een eigen gebruiker per database',
    ask: askPostgres,
    steps: postgresSteps,
    summary: database => [
        `Database: PostgreSQL ${database.where === 'docker' ? `in Docker (poort ${database.port})` : `op ${database.host}:${database.port}`}, database ${database.name} met eigen gebruiker ${appRole(database.name)} (wachtwoord in backend/.env)`,
        'API: GET, POST /api/notes en GET, PUT, DELETE /api/notes/:id (de voorbeeldtabel)',
        `Migraties: backend/migrations/postgres (npm run db:migrate${database.where === 'docker' ? ', npm run db:up / db:down' : ''})`
    ]
}
