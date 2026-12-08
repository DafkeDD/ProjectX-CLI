import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { writeFiles } from '../src/files.js'
import { EXPRESS_FILES, expressDatabaseFiles } from '../src/backends/express.js'
import { NEST_FILES } from '../src/backends/nestjs.js'
import { NEST_DATABASE_FILES } from '../src/databases/postgres-files.js'
import { oidcBackendStep } from '../src/oidc.js'
import { API_SCRIPT, API_TESTS_MD, TEST_ALL_SCRIPT, apiStopHook, testsStopHook, withTestsStopHook, writeApiRule, writeTestAll, writeTestsRule } from '../src/tests.js'

// Wat `nest new` zelf maakt (de CLI zet er zijn eigen bestanden bovenop)
const NEST_NEW = {
    'package.json': JSON.stringify({ name: 'backend', scripts: { test: 'jest' } }),
    'src/app.controller.ts': `import { Controller, Get } from '@nestjs/common'\n@Controller()\nexport class AppController {\n    @Get()\n    getHello() {\n        return 'Hello World!'\n    }\n}\n`,
    'test/app.e2e-spec.ts': `it('/ (GET)', () => request(app.getHttpServer()).get('/').expect(200))\n`
}

/** Een backend in een tijdelijke map met de regel erin; check() geeft de uitvoer van check:api. */
async function backend(files, { oidc = false } = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-api-'))
    const root = path.join(dir, 'backend')
    await writeFiles(root, files)
    if (oidc) {
        const framework = files['src/app.ts'] ? 'express' : 'nestjs'
        await oidcBackendStep({ root, framework, oidc: { mode: 'pasport', issuer: 'http://localhost:4000', clientId: 'app', clientSecret: 's' }, backendPort: 3001 }).run()
    }
    await writeApiRule({ root })
    const check = (...args) => {
        const result = spawnSync(process.execPath, [path.join(root, API_SCRIPT), ...args], {
            encoding: 'utf8',
            input: args.includes('--hook') ? '{}' : undefined
        })
        return { status: result.status, out: result.stdout + result.stderr }
    }
    return { dir, root, check, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('writeApiRule: de regel, de skill, het script, npm run check:api en de Stop-hook voor Claude', async () => {
    const { dir, root, done } = await backend(EXPRESS_FILES)
    try {
        assert.equal(readFileSync(path.join(root, 'TESTS.md'), 'utf8'), API_TESTS_MD)
        assert.match(readFileSync(path.join(root, '.claude/skills/projectx-api-tests/SKILL.md'), 'utf8'), /^---\nname: projectx-api-tests\n/)
        assert.ok(existsSync(path.join(root, API_SCRIPT)))
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts['check:api'], 'node scripts/check-api.mjs')
        assert.equal(pkg.scripts.dev, JSON.parse(EXPRESS_FILES['package.json']).scripts.dev)
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.hooks.Stop, [apiStopHook('backend')])
    } finally {
        done()
    }
})

test('de Stop-hooks van frontend en backend staan samen in het project, elk één keer', async () => {
    const { dir, done } = await backend(EXPRESS_FILES)
    try {
        const frontend = path.join(dir, 'frontend')
        await writeFiles(frontend, { 'package.json': '{"name":"frontend"}' })
        await writeTestsRule({ root: frontend })
        await writeTestsRule({ root: frontend })
        await writeApiRule({ root: path.join(dir, 'backend') })
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.hooks.Stop, [apiStopHook('backend'), testsStopHook('frontend')])
        assert.deepEqual(withTestsStopHook(settings, apiStopHook('backend')), settings)
    } finally {
        done()
    }
})

for (const [name, files, oidc] of [
    ['Express', EXPRESS_FILES, false],
    ['Express met database', { ...EXPRESS_FILES, ...expressDatabaseFiles() }, false],
    ['Express met aanmelden (OIDC)', EXPRESS_FILES, true],
    ['NestJS', { ...NEST_NEW, ...NEST_FILES }, false],
    ['NestJS met database', { ...NEST_NEW, ...NEST_FILES, ...NEST_DATABASE_FILES }, false],
    ['NestJS met aanmelden (OIDC)', { ...NEST_NEW, ...NEST_FILES }, true]
])
    test(`check:api: elk endpoint van een nieuwe backend heeft een test (${name})`, async () => {
        const { check, done } = await backend(files, { oidc })
        try {
            const result = check()
            assert.equal(result.status, 0, result.out)
            assert.match(result.out, /check:api: alle \d+ endpoints hebben een test/)
        } finally {
            done()
        }
    })

const NEST_NOTES = {
    'package.json': '{"name":"backend"}',
    'src/main.ts': "app.setGlobalPrefix('api')\n",
    'src/notes.controller.ts': `@Controller('notes')
export class NotesController {
    @Get()
    list() {}
    @Get(':id')
    one() {}
    @Post()
    create() {}
    // test-ok: alleen voor de demo
    @Delete(':id')
    remove() {}
    @Patch(':id')
    update() {}
}
`
}

test('check:api: NestJS met een globaal prefix, parameters, test-ok en een methode zonder test', async () => {
    const { check, done } = await backend({
        ...NEST_NOTES,
        'test/notes.e2e-spec.ts': "request(server).get('/api/notes')\nrequest(server).get(`/api/notes/${id}`)\nrequest(server).post('/api/notes')\nrequest(server).get('/api/notes/' + id)\n"
    })
    try {
        const result = check()
        assert.equal(result.status, 1)
        assert.match(result.out, /1 keer zonder test/)
        assert.match(result.out, /src\/notes\.controller\.ts:12 {2}PATCH \/api\/notes\/:id staat in geen enkele test/)
        assert.doesNotMatch(result.out, /DELETE/)
    } finally {
        done()
    }
})

test('check:api: Express-routers op hun pad, een query in de test telt, een andere methode niet', async () => {
    const { check, done } = await backend({
        'package.json': '{"name":"backend"}',
        'src/app.ts': "app.use('/api/items', itemsRouter)\n",
        'src/routes/items.ts': "itemsRouter.get('/', list)\nitemsRouter.post('/', create)\nitemsRouter.delete('/:id', remove)\n",
        'test/items.test.ts': "await request(app).get('/api/items?limit=5')\nawait request(app).delete(`/api/items/${id}`)\nawait request(app).get('/api/items/1')\n"
    })
    try {
        const result = check()
        assert.equal(result.status, 1)
        assert.match(result.out, /POST \/api\/items staat in geen enkele test/)
        assert.match(result.out, /1 keer zonder test/)
    } finally {
        done()
    }
})

test('check:api: zonder routes of zonder tests faalt het', async () => {
    const { check, done } = await backend({ 'package.json': '{"name":"backend"}', 'src/app.ts': 'export {}\n' })
    try {
        const result = check()
        assert.equal(result.status, 1)
        assert.match(result.out, /geen routes gevonden/)
        assert.match(result.out, /geen tests/)
    } finally {
        done()
    }
})

test('check:api --hook (de Stop-hook van Claude Code): exit 2 met de fouten, en exit 0 als alles getest is', async () => {
    const bad = await backend({ ...NEST_NOTES, 'test/x.e2e-spec.ts': "request(server).get('/api/notes')\n" })
    const good = await backend(EXPRESS_FILES)
    try {
        const failing = bad.check('--hook')
        assert.equal(failing.status, 2)
        assert.match(failing.out, /Schrijf eerst de tests/)
        const active = spawnSync(process.execPath, [path.join(bad.root, API_SCRIPT), '--hook'], { encoding: 'utf8', input: '{"stop_hook_active":true}' })
        assert.equal(active.status, 0)
        const passing = good.check('--hook')
        assert.equal(passing.status, 0)
        assert.equal(passing.out, '')
    } finally {
        bad.done()
        good.done()
    }
})

test('npm test in de hoofdmap: alles van backend en frontend, met een overzicht op het einde', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-all-'))
    const ok = 'node -e "process.exit(0)"'
    const fail = 'node -e "process.exit(1)"'
    try {
        await writeFiles(dir, {
            'backend/package.json': JSON.stringify({ scripts: { 'check:api': ok, build: ok, test: fail, lint: fail } }),
            'frontend/package.json': JSON.stringify({ scripts: { 'check:tests': ok, 'test:e2e': ok } })
        })
        await writeTestAll(dir)
        const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts.test, 'node scripts/test-all.mjs')
        assert.equal(pkg.private, true)

        const run = (...args) => spawnSync(process.execPath, [path.join(dir, TEST_ALL_SCRIPT), ...args], { encoding: 'utf8' })
        const all = run()
        assert.equal(all.status, 1)
        for (const line of ['✓ backend: npm run check:api', '✓ backend: npm run build', '✗ backend: npm run test', '✓ frontend: npm run check:tests', '✓ frontend: npm run test:e2e'])
            assert.ok(all.stdout.includes(line), line)
        assert.doesNotMatch(all.stdout, /lint/)
        assert.match(all.stdout, /1 van de 5 faalden/)

        const frontend = run('frontend')
        assert.equal(frontend.status, 0)
        assert.match(frontend.stdout, /Alles groen \(2 stappen\)/)

        // Een eigen test-script in de hoofdmap blijft staan
        writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'eigen' } }))
        await writeTestAll(dir)
        assert.equal(JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts.test, 'eigen')
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})
