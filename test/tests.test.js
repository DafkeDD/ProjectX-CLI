import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { writeFiles } from '../src/files.js'
import { files as htmlFiles } from '../src/frontends/html.js'
import { HTML_MESSAGES } from '../src/frontends/html-intl.js'
import { intlFiles } from '../src/frontends/nextjs-intl.js'
import { playwrightFiles } from '../src/playwright.js'
import { TESTS_MD, TESTS_SCRIPT, testsStopHook, withTestsStopHook, writeTestsRule } from '../src/tests.js'

/** Een frontend in een tijdelijke map met de regel erin; check() geeft de uitvoer van check:tests. */
async function project(files) {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-tests-'))
    const root = path.join(dir, 'frontend')
    await writeFiles(root, { 'package.json': JSON.stringify({ name: 'frontend', scripts: { dev: 'next dev' } }), ...files })
    await writeTestsRule({ root })
    const check = (...args) => {
        const result = spawnSync(process.execPath, [path.join(root, TESTS_SCRIPT), ...args], {
            encoding: 'utf8',
            input: args.includes('--hook') ? '{}' : undefined
        })
        return { status: result.status, out: result.stdout + result.stderr }
    }
    return { dir, root, check, done: () => rmSync(dir, { recursive: true, force: true }) }
}

const SPEC = body => ({ 'e2e/app.spec.ts': `import { test } from '@playwright/test'\ntest('x', async ({ page }) => {\n${body}\n})\n` })

test('writeTestsRule: de regel, de skill, het script, npm run check:tests en de Stop-hook voor Claude', async () => {
    const { dir, root, done } = await project(SPEC(''))
    try {
        assert.equal(readFileSync(path.join(root, 'TESTS.md'), 'utf8'), TESTS_MD)
        assert.match(readFileSync(path.join(root, '.claude/skills/projectx-tests/SKILL.md'), 'utf8'), /^---\nname: projectx-tests\n/)
        assert.ok(existsSync(path.join(root, TESTS_SCRIPT)))
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts['check:tests'], 'node scripts/check-tests.mjs')
        assert.equal(pkg.scripts.dev, 'next dev')
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.hooks.Stop, [testsStopHook('frontend')])
    } finally {
        done()
    }
})

test('withTestsStopHook: houdt de hook van het design en andere instellingen, en voegt hem maar één keer toe', () => {
    const design = { matcher: '', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/frontend/scripts/check-design.mjs" --hook' }] }
    const settings = withTestsStopHook({ permissions: { allow: ['Bash(npm test)'] }, hooks: { Stop: [design] } })
    assert.deepEqual(settings.permissions, { allow: ['Bash(npm test)'] })
    assert.deepEqual(settings.hooks.Stop, [design, testsStopHook()])
    assert.equal(withTestsStopHook(settings), settings)
})

for (const [frontend, backend] of [
    ['nextjs', false],
    ['nextjs', true],
    ['html', false],
    ['html', true]
])
    test(`check:tests: een nieuwe app van de CLI (${frontend}${backend ? ' met backend' : ''}) heeft voor elke knop een test`, async () => {
        const app = frontend === 'nextjs' ? intlFiles({ tailwind: true, ui: true, backend }) : htmlFiles({ styling: 'css', backend })
        const { check, done } = await project({ ...app, ...playwrightFiles({ frontend, messages: HTML_MESSAGES, backend }) })
        try {
            const { status, out } = check()
            assert.equal(status, 0, out)
            assert.match(out, /heeft een test/)
        } finally {
            done()
        }
    })

test('check:tests: een knop zonder data-testid, en een data-testid die in geen test staat', async () => {
    const { check, done } = await project({
        'src/app/page.tsx': `export default function Page() {
    return (
        <>
            <Button onClick={() => save()}>Bewaren</Button>
            <Button
                variant='ghost'
                onClick={() => cancel()}
                data-testid='invoice-cancel'
            >
                Annuleren
            </Button>
            <div onClick={() => open()}>Open</div>
        </>
    )
}
`,
        ...SPEC("    await page.getByTestId('invoice-save').click()")
    })
    try {
        const { status, out } = check()
        assert.equal(status, 1)
        assert.match(out, /src\/app\/page\.tsx:4 {2}<Button> zonder data-testid/)
        assert.match(out, /src\/app\/page\.tsx:5 {2}data-testid 'invoice-cancel' staat in geen enkele test/)
        assert.match(out, /src\/app\/page\.tsx:12 {2}<div> zonder data-testid/)
        assert.match(out, /3 keer zonder test/)
    } finally {
        done()
    }
})

test('check:tests: asChild, lijsten (een vast begin), types, test-ok en de componenten van ProjectX UI', async () => {
    const { check, done } = await project({
        'src/app/page.tsx': `import { useState } from 'react'
export default function Page({ items }: { items: { id: string }[] }) {
    const [open, setOpen] = useState<boolean>(false)
    return (
        <>
            <Button asChild data-testid='home-docs'>
                <a href='https://example.test'>Docs</a>
            </Button>
            <DialogTrigger asChild>
                <Button data-testid='dialog-open'>Open</Button>
            </DialogTrigger>
            {items.map(item => (
                <Link key={item.id} href={'/x/' + item.id} data-testid={'item-' + item.id}>x</Link>
            ))}
            {items.map(item => (
                <button key={item.id} data-testid={\`row-\${item.id}\`} onClick={() => setOpen(!open)}>x</button>
            ))}
            <a href='/print' target='_blank'>Afdrukken</a> {/* test-ok: opent het afdrukvenster van de browser */}
            <a id='anker' />
        </>
    )
}
`,
        'src/components/ui/button.tsx': `export function Button(props) {\n    return <button {...props} />\n}\n`,
        ...SPEC(`    await page.getByTestId('home-docs').click()
    await page.getByTestId('dialog-open').click()
    await page.locator('[data-testid^="item-"]').first().click()
    await page.getByTestId(\`row-\${1}\`).click()`)
    })
    try {
        const { status, out } = check()
        assert.equal(status, 0, out)
    } finally {
        done()
    }
})

test('check:tests: een id dat alleen het begin is van een getest id telt niet', async () => {
    const { check, done } = await project({
        'src/app/page.tsx': `export default function Page() {\n    return <Button data-testid='account'>A</Button>\n}\n`,
        ...SPEC("    await page.getByTestId('account-email').click()")
    })
    try {
        const { status, out } = check()
        assert.equal(status, 1)
        assert.match(out, /'account' staat in geen enkele test/)
    } finally {
        done()
    }
})

test('check:tests: HTML-pagina’s, en zonder tests in e2e/', async () => {
    const { check, done } = await project({
        'index.html': `<!doctype html>\n<html>\n<body>\n<button id="go" type="button">Go</button>\n<input type="hidden" name="x">\n<a href="/" data-testid="home">Home</a>\n</body>\n</html>\n`
    })
    try {
        const { status, out } = check()
        assert.equal(status, 1)
        assert.match(out, /e2e {2}geen tests/)
        assert.match(out, /index\.html:4 {2}<button> zonder data-testid/)
        assert.match(out, /index\.html:6 {2}data-testid 'home' staat in geen enkele test/)
        assert.doesNotMatch(out, /<input>/)
    } finally {
        done()
    }
})

test('check:tests --hook (de Stop-hook van Claude Code): exit 2 met de fouten, en exit 0 als alles getest is', async () => {
    const { check, done } = await project({
        'src/app/page.tsx': `export default function Page() {\n    return <Button>A</Button>\n}\n`,
        ...SPEC('')
    })
    try {
        const failing = check('--hook')
        assert.equal(failing.status, 2)
        assert.match(failing.out, /Schrijf eerst de tests \(zie TESTS\.md\)/)
    } finally {
        done()
    }
    const ok = await project(SPEC(''))
    try {
        assert.deepEqual(ok.check('--hook'), { status: 0, out: '' })
    } finally {
        ok.done()
    }
})
