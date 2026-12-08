#!/usr/bin/env node
/**
 * npm run check:api: elk endpoint van de backend heeft een test (zie TESTS.md). Zoekt de routes in src/ (NestJS:
 * @Controller en @Get/@Post/...; Express: app.use('/prefix', router) en router.get('/pad', ...)) en kijkt of elke
 * route met dezelfde methode aangeroepen wordt in een test (test/ of *.spec.ts / *.test.ts: .get('/api/...')).
 * Faalt (exit 1) bij één route zonder test, en zegt welke. Gemaakt door ProjectX CLI.
 *
 * Kan het echt niet anders: zet `test-ok: <waarom>` in een commentaar op de regel van de route.
 * Met --hook (de Stop-hook van Claude Code): de fouten gaan naar stderr en exit 2, zodat Claude ze eerst oplost.
 *
 * Dit kijkt of er een test bestaat, niet of hij slaagt: dat doen npm test en npm run test:e2e.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HOOK = process.argv.includes('--hook')
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.git'])
const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all']
const TEST_FILE = /\.(spec|test|e2e-spec)\.[cm]?[jt]s$/

function files(dir) {
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap(name => {
        const full = path.join(dir, name)
        if (statSync(full).isDirectory()) return SKIP_DIRS.has(name) ? [] : files(full)
        return /\.[cm]?[jt]s$/.test(name) ? [full] : []
    })
}

const rel = file => path.relative(ROOT, file).replaceAll('\\', '/')
const lineOf = (text, index) => text.slice(0, index).split('\n').length
const join = (...parts) => '/' + parts.join('/').split('/').filter(Boolean).join('/')
const firstString = text => {
    const m = /^\s*(?:'([^']*)'|"([^"]*)"|`([^`]*)`)/.exec(text)
    return m ? (m[1] ?? m[2] ?? m[3]) : ''
}

const sources = files(path.join(ROOT, 'src')).filter(file => !TEST_FILE.test(file))
const tests = [...files(path.join(ROOT, 'test')), ...files(path.join(ROOT, 'src')).filter(file => TEST_FILE.test(file))]

/** De routes: { method, path, file, line, ok }. */
const routes = []
const texts = new Map(sources.map(file => [file, readFileSync(file, 'utf8')]))
const all = [...texts.values()].join('\n')
const globalPrefix = /setGlobalPrefix\(\s*['"`]([^'"`]*)/.exec(all)?.[1] ?? ''

// Express: welk router-object op welk pad hangt (app.use('/api/notes', notesRouter))
const mounts = new Map()
for (const m of all.matchAll(/\b\w+\.use\(\s*['"`]([^'"`]+)['"`]\s*,\s*([\w$]+)\s*\)/g)) mounts.set(m[2], m[1])

for (const [file, text] of texts) {
    const lines = text.split('\n')
    const ok = line => Boolean(lines[line - 1]?.includes('test-ok:') || lines[line - 2]?.includes('test-ok:'))

    // NestJS: @Controller('api/notes') met @Get(':id') ...
    const controllers = [...text.matchAll(/@Controller\(([^)]*)\)/g)]
    controllers.forEach((controller, index) => {
        const prefix = firstString(controller[1])
        const end = controllers[index + 1]?.index ?? text.length
        const body = text.slice(controller.index, end)
        for (const m of body.matchAll(/@(Get|Post|Put|Patch|Delete|All)\(([^)]*)\)/g)) {
            const line = lineOf(text, controller.index + m.index)
            routes.push({
                method: m[1].toLowerCase(),
                path: join(globalPrefix, prefix, firstString(m[2])),
                file,
                line,
                ok: ok(line)
            })
        }
    })

    // Express: app.get('/', ...) en notesRouter.get('/:id', ...)
    if (!controllers.length)
        for (const m of text.matchAll(/\b([\w$]+)\.(get|post|put|patch|delete|all)\(\s*['"`](\/[^'"`]*)['"`]\s*,/g)) {
            const line = lineOf(text, m.index)
            routes.push({ method: m[2], path: join(mounts.get(m[1]) ?? '', m[3]), file, line, ok: ok(line) })
        }
}

/** De aanroepen in de tests: .get('/api/notes/' + id) en .delete(`/api/notes/${id}`) worden /api/notes/X. */
const calls = []
const callPattern = new RegExp(`\\.(${METHODS.join('|')})\\(\\s*(?:'([^']*)'|"([^"]*)"|\`([^\`]*)\`)(\\s*\\+)?`, 'g')
for (const file of tests)
    for (const m of readFileSync(file, 'utf8').matchAll(callPattern)) {
        let called = (m[2] ?? m[3] ?? m[4]).replace(/\$\{[^}]*\}/g, 'X').split('?')[0]
        if (m[5]) called += 'X'
        if (called.startsWith('/')) calls.push({ method: m[1], path: called.replace(/\/+$/, '') || '/' })
    }

const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function tested(route) {
    const parts = route.path.split('/').map(part => (part.startsWith(':') ? '[^/]+' : escape(part)))
    const pattern = new RegExp(`^${parts.join('/')}$`)
    return calls.some(call => (route.method === 'all' || call.method === route.method) && pattern.test(call.path))
}

const problems = routes
    .filter(route => !route.ok && !tested(route))
    .map(
        route =>
            `  ${rel(route.file)}:${route.line}  ${route.method.toUpperCase()} ${route.path} staat in geen enkele test\n` +
            `      → roep het aan in een test (request(app).${route.method === 'all' ? 'get' : route.method}('${route.path}')) en kijk het antwoord na, ook de foutgevallen`
    )
if (!routes.length) problems.push('  src  geen routes gevonden\n      → staan de routes in src/ (NestJS-controllers of Express-routers)?')
if (!tests.length) problems.push('  test  geen tests\n      → zet de tests in test/ of naast de code (*.spec.ts, *.test.ts)')

if (!problems.length) {
    if (!HOOK) console.log(`check:api: alle ${routes.length} endpoints hebben een test (TESTS.md).`)
    process.exit(0)
}
const message = `check:api: ${problems.length} keer zonder test (zie TESTS.md):\n\n${problems.join('\n')}\n`
if (HOOK) {
    // Claude Code: niet stoppen zolang er een endpoint zonder test is (één keer: dan blijft hij niet hangen)
    let input = {}
    try {
        input = JSON.parse(readFileSync(0, 'utf8') || '{}')
    } catch {
        // geen invoer: gewoon blokkeren
    }
    if (input.stop_hook_active) process.exit(0)
    console.error(`${message}\nSchrijf eerst de tests en voer daarna npm run check:api uit in ./backend.`)
    process.exit(2)
}
console.error(message)
process.exit(1)
