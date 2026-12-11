import { existsSync } from 'node:fs'
import path from 'node:path'
import { apiTestsStep } from '../tests.js'
import { backendCheckStep } from '../backend-check.js'
import { databases } from '../databases/index.js'
import { EXPRESS_DATABASE_FILES } from '../databases/postgres-files.js'
import { writeFiles } from '../files.js'
import { oidcBackendStep } from '../oidc.js'
import { prettierSteps } from '../prettier.js'
import { timed } from '../progress.js'
import { run } from '../runner.js'
import { PORT } from './nestjs.js'

/**
 * Node.js met Express als backend, in TypeScript (ESM), in ./backend. Geen generator: de CLI schrijft de bestanden zelf
 * en installeert alle pakketten op @latest. Zelfde afspraken als NestJS: poort 3001, CORS voor de frontend,
 * GET /api/health met tests, `npm run dev` om te starten.
 */

const DIR = 'backend'

export const PACKAGES = ['express@latest', 'cors@latest']
export const DEV_PACKAGES = [
    'typescript@latest',
    'tsx@latest',
    '@types/node@latest',
    '@types/express@latest',
    '@types/cors@latest',
    'vitest@latest',
    'supertest@latest',
    '@types/supertest@latest',
    'oxlint@latest'
]

const PACKAGE_JSON = {
    name: 'backend',
    version: '0.0.1',
    private: true,
    type: 'module',
    scripts: {
        dev: 'tsx watch src/server.ts',
        'start:dev': 'tsx watch src/server.ts',
        build: 'tsc',
        start: 'node dist/server.js',
        lint: 'oxlint src test',
        test: 'vitest run',
        'test:watch': 'vitest'
    }
}

/** De bestanden van de backend (package.json krijgt daarna de pakketten van npm install). */
export const EXPRESS_FILES = {
    'package.json': JSON.stringify(PACKAGE_JSON, null, 4) + '\n',
    '.gitignore': 'node_modules\ndist\ncoverage\n',
    'tsconfig.json':
        JSON.stringify(
            {
                compilerOptions: {
                    target: 'ES2023',
                    module: 'NodeNext',
                    moduleResolution: 'NodeNext',
                    strict: true,
                    esModuleInterop: true,
                    skipLibCheck: true,
                    outDir: 'dist',
                    rootDir: 'src',
                    sourceMap: true
                },
                include: ['src']
            },
            null,
            4
        ) + '\n',
    'src/app.ts': `import cors from 'cors'
import express from 'express'
import { healthRouter } from './routes/health.js'

/** De app zonder te luisteren, zodat de tests hem rechtstreeks kunnen aanspreken. */
export function createApp() {
    const app = express()
    // Wie de API mag aanspreken: online de adressen in FRONTEND_URL (met komma's, bv. https://mijnsite.be),
    // tijdens het ontwikkelen elke poort op localhost (npm run dev, de Playwright-tests ...)
    app.use(cors({ origin: process.env.FRONTEND_URL?.split(',') ?? /^http:\\/\\/localhost(:\\d+)?$/ }))
    app.use(express.json())

    app.get('/', (_req, res) => {
        res.send('Hello World!')
    })
    app.use('/api/health', healthRouter)

    return app
}
`,
    'src/routes/health.ts': `import { Router } from 'express'

/** GET /api/health: draait de backend? (voor de frontend, Docker of een monitor) */
export const healthRouter = Router()

healthRouter.get('/', (_req, res) => {
    res.json({ status: 'ok' })
})
`,
    'src/server.ts': `import { createApp } from './app.js'

// 3001: Next.js zit op 3000
const port = Number(process.env.PORT ?? ${PORT})

createApp().listen(port, () => {
    console.log(\`Backend draait op http://localhost:\${port}\`)
})
`,
    'test/app.test.ts': `import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

describe('de app', () => {
    it('GET / geeft Hello World!', async () => {
        const response = await request(createApp()).get('/')
        expect(response.status).toBe(200)
        expect(response.text).toBe('Hello World!')
    })

    it('GET /api/health geeft status ok', async () => {
        const response = await request(createApp()).get('/api/health')
        expect(response.status).toBe(200)
        expect(response.body).toEqual({ status: 'ok' })
    })

    it('CORS voor de frontend', async () => {
        const response = await request(createApp()).get('/api/health').set('Origin', 'http://localhost:3000')
        expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000')
    })
})
`
}

/** Met een database: /api/notes erbij in app.ts, en /api/health meldt ook de database. */
export const expressDatabaseFiles = () => ({
    ...EXPRESS_DATABASE_FILES,
    'src/app.ts': EXPRESS_FILES['src/app.ts']
        .replace(
            "import { healthRouter } from './routes/health.js'",
            `import { healthRouter } from './routes/health.js'\nimport { notesRouter } from './routes/notes.js'`
        )
        .replace("app.use('/api/health', healthRouter)", `app.use('/api/health', healthRouter)\n    app.use('/api/notes', notesRouter)`),
    'test/app.test.ts': EXPRESS_FILES['test/app.test.ts'].replace(
        "expect(response.body).toEqual({ status: 'ok' })",
        "expect(response.body).toEqual({ status: 'ok', database: 'ok' })"
    )
})

export const express = {
    id: 'express',
    label: 'Node.js (Express)',
    description: 'Express in TypeScript: klein en zonder vaste structuur (laatste versie)',
    dir: DIR,

    steps({ projectDir, oidc = null, database = null, exec = run, fetch, start, connect }) {
        const root = path.join(projectDir, DIR)
        const prettier = prettierSteps({ root, tailwind: false, exec, ignore: ['dist', 'coverage'] })
        return [
            {
                seconds: 20,
                title: `Node.js met Express installeren in ./${DIR}`,
                run: async () => {
                    // Nooit over een bestaande backend heen installeren
                    if (existsSync(root))
                        throw new Error(`./${DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                    await writeFiles(root, EXPRESS_FILES)
                    await exec('npm', ['install', ...PACKAGES], { cwd: root })
                    await exec('npm', ['install', '--save-dev', ...DEV_PACKAGES], { cwd: root })
                }
            },
            // Met een database: aanmaken (met een eigen gebruiker), de SQL-laag, /api/notes en de migraties
            ...(database
                ? databases[database.database].steps({
                      root,
                      database,
                      files: expressDatabaseFiles(),
                      devCommand: 'tsx watch src/server.ts',
                      exec,
                      ...(connect && { connect })
                  })
                : []),
            // Met aanmelden (OIDC): /api/auth en de instellingen in .env; met een database ook één database per praktijk
            ...(oidc ? [oidcBackendStep({ root, framework: 'express', oidc, backendPort: PORT, database })] : []),
            // Elk endpoint heeft een test: de regel, npm run check:api en de Stop-hook
            apiTestsStep({ root, projectDir, exec }),
            timed(prettier.install, 8),
            timed(prettier.format, 4),
            {
                seconds: 10,
                title: 'Controle: build, lint en tests',
                run: async () => {
                    for (const script of ['build', 'lint', 'test']) await exec('npm', ['run', script], { cwd: root })
                }
            },
            timed(backendCheckStep({ root, ...(fetch && { fetch }), ...(start && { start }) }), 5)
        ]
    },

    summary: () => [
        `Backend: Node.js met Express (laatste versie, TypeScript) op poort ${PORT}, CORS voor localhost (online: FRONTEND_URL)`,
        'API: GET /api/health',
        'Tests: npm test (Vitest en supertest)'
    ],

    next: [`cd ${DIR}`, 'npm run dev', `open http://localhost:${PORT}/api/health`]
}
