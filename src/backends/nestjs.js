import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { apiTestsStep } from '../tests.js'
import { backendCheckStep } from '../backend-check.js'
import { databases } from '../databases/index.js'
import { NEST_DATABASE_FILES } from '../databases/postgres-files.js'
import { writeFiles } from '../files.js'
import { oidcBackendStep } from '../oidc.js'
import { prettierSteps } from '../prettier.js'
import { timed } from '../progress.js'
import { run } from '../runner.js'

/**
 * NestJS als backend (altijd de laatste versie van @nestjs/cli): TypeScript, strict, ESM met Vitest, in ./backend.
 * Daarna: poort 3001 (Next.js zit op 3000), CORS voor de frontend en GET /api/health, met tests.
 * Een backend is één object zoals een frontend: id, label, description, dir, ask(), steps(), summary(), next.
 */

const DIR = 'backend'
export const PORT = 3001

/** De argumenten voor `nest new`. Alles expliciet en zonder vragen. */
export const createArgs = () => [
    '--yes',
    '@nestjs/cli@latest',
    'new',
    DIR,
    '--package-manager',
    'npm',
    '--skip-git',
    '--strict',
    '--no-observe',
    '--skip-skills',
    '--no-interactive'
]

/** De bestanden die de CLI aan het nieuwe Nest-project toevoegt of vervangt. */
export const NEST_FILES = {
    'src/main.ts': `import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module.js'

async function bootstrap() {
    const app = await NestFactory.create(AppModule)
    // Wie de API mag aanspreken: online de adressen in FRONTEND_URL (met komma's, bv. https://mijnsite.be),
    // tijdens het ontwikkelen elke poort op localhost (npm run dev, de Playwright-tests ...)
    app.enableCors({ origin: process.env.FRONTEND_URL?.split(',') ?? /^http:\\/\\/localhost(:\\d+)?$/ })
    // 3001: Next.js zit op 3000
    await app.listen(process.env.PORT ?? ${PORT})
}
await bootstrap()
`,
    'src/app.module.ts': `import { Module } from '@nestjs/common'
import { AppController } from './app.controller.js'
import { AppService } from './app.service.js'
import { HealthController } from './health/health.controller.js'

@Module({
    imports: [],
    controllers: [AppController, HealthController],
    providers: [AppService]
})
export class AppModule {}
`,
    'src/health/health.controller.ts': `import { Controller, Get } from '@nestjs/common'

/** GET /api/health: draait de backend? (voor de frontend, Docker of een monitor) */
@Controller('api/health')
export class HealthController {
    @Get()
    check() {
        return { status: 'ok' }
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

    it('geeft status ok', () => {
        expect(controller.check()).toEqual({ status: 'ok' })
    })
})
`,
    'test/health.e2e-spec.ts': `import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { App } from 'supertest/types.js'
import { AppModule } from './../src/app.module.js'

describe('/api/health (e2e)', () => {
    let app: INestApplication<App>

    beforeEach(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile()
        app = moduleFixture.createNestApplication()
        await app.init()
    })

    it('GET /api/health', () => {
        return request(app.getHttpServer()).get('/api/health').expect(200).expect({ status: 'ok' })
    })

    afterEach(async () => {
        await app.close()
    })
})
`
}

/** `npm run dev`, net als de frontend (Nest zelf noemt het start:dev). */
export function addDevScript(root) {
    const file = path.join(root, 'package.json')
    const pkg = JSON.parse(readFileSync(file, 'utf8'))
    const { scripts = {} } = pkg
    pkg.scripts = { dev: scripts['start:dev'] ?? 'nest start --watch', ...scripts }
    writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`)
}

export const nestjs = {
    id: 'nestjs',
    label: 'NestJS',
    description: 'TypeScript-framework met modules, controllers en tests (laatste versie)',
    dir: DIR,

    steps({ projectDir, oidc = null, answers, database = null, exec = run, fetch, start, connect }) {
        const root = path.join(projectDir, DIR)
        const prettier = prettierSteps({ root, tailwind: false, exec, ignore: ['dist', 'coverage'] })
        return [
            {
                seconds: 30,
                title: `NestJS installeren in ./${DIR}`,
                run: async () => {
                    // Nooit over een bestaande backend heen installeren
                    if (existsSync(root))
                        throw new Error(`./${DIR} bestaat al in ${projectDir}: verwijder of hernoem die map eerst.`)
                    await exec('npx', createArgs(answers), { cwd: projectDir })
                }
            },
            {
                seconds: 1,
                title: `Poort ${PORT}, CORS voor de frontend en /api/health`,
                run: async () => {
                    await writeFiles(root, NEST_FILES)
                    addDevScript(root)
                }
            },
            // Met een database: aanmaken (met een eigen gebruiker), de SQL-laag, /api/notes en de migraties
            ...(database
                ? databases[database.database].steps({
                      root,
                      database,
                      files: NEST_DATABASE_FILES,
                      devCommand: 'nest start --watch',
                      exec,
                      ...(connect && { connect })
                  })
                : []),
            // Met aanmelden (OIDC): /api/auth en de instellingen in .env; met een database ook één database per praktijk
            ...(oidc ? [oidcBackendStep({ root, framework: 'nestjs', oidc, backendPort: PORT, database })] : []),
            // Elk endpoint heeft een test: de regel, npm run check:api en de Stop-hook
            apiTestsStep({ root, projectDir, exec }),
            timed(prettier.install, 8),
            timed(prettier.format, 5),
            {
                seconds: 25,
                title: 'Controle: build, lint en tests (unit en e2e)',
                run: async () => {
                    for (const script of ['build', 'lint', 'test', 'test:e2e']) await exec('npm', ['run', script], { cwd: root })
                }
            },
            timed(backendCheckStep({ root, ...(fetch && { fetch }), ...(start && { start }) }), 15)
        ]
    },

    summary: () => [
        `Backend: NestJS (laatste versie) op poort ${PORT}, CORS voor localhost (online: FRONTEND_URL)`,
        'API: GET /api/health',
        'Tests: npm test en npm run test:e2e (Vitest)'
    ],

    next: [`cd ${DIR}`, 'npm run dev', `open http://localhost:${PORT}/api/health`]
}
