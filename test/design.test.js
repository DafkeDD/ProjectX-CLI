import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CHECK_SCRIPT, designCheckStep, designStep, DESIGN_MD, STOP_HOOK, stopHook, withStopHook } from '../src/design.js'
import { designCommand } from '../src/design-command.js'
import { writeFiles } from '../src/files.js'
import { intlFiles } from '../src/frontends/nextjs-intl.js'

/** Een frontend in een tijdelijke map, met het design erin; geeft de uitvoer van check:design. */
async function project(files = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-design-'))
    const root = path.join(dir, 'frontend')
    await writeFiles(root, {
        'package.json': JSON.stringify({ name: 'frontend', scripts: { dev: 'next dev' } }),
        ...intlFiles({ tailwind: true, ui: true }),
        ...files
    })
    await designStep({ root, projectDir: dir }).run()
    const check = (...args) => {
        const result = spawnSync(process.execPath, [path.join(root, CHECK_SCRIPT), ...args], { encoding: 'utf8' })
        return { status: result.status, out: result.stdout + result.stderr }
    }
    return { dir, root, check, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('designStep: de gids, de skill, het script, npm run check:design en de Stop-hook voor Claude', async () => {
    const { dir, root, done } = await project()
    try {
        assert.equal(readFileSync(path.join(root, 'DESIGN.md'), 'utf8'), DESIGN_MD)
        assert.match(readFileSync(path.join(root, '.claude/skills/projectx-design/SKILL.md'), 'utf8'), /^---\nname: projectx-design\n/)
        assert.ok(existsSync(path.join(root, CHECK_SCRIPT)))
        const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts['check:design'], 'node scripts/check-design.mjs')
        assert.equal(pkg.scripts.dev, 'next dev')
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.hooks.Stop, [STOP_HOOK])
    } finally {
        done()
    }
})

test('withStopHook: houdt bestaande instellingen en hooks, en voegt de hook maar één keer toe', () => {
    const other = { matcher: '', hooks: [{ type: 'command', command: 'echo klaar' }] }
    const settings = withStopHook({ permissions: { allow: ['Bash(npm test)'] }, hooks: { Stop: [other] } })
    assert.deepEqual(settings.permissions, { allow: ['Bash(npm test)'] })
    assert.deepEqual(settings.hooks.Stop, [other, STOP_HOOK])
    assert.equal(withStopHook(settings), settings)
})

test('check:design: een nieuwe app (startpagina van de CLI met ProjectX UI) volgt het design', async () => {
    const { check, done } = await project()
    try {
        const { status, out } = check()
        assert.equal(status, 0, out)
        assert.match(out, /alles volgt het design/)
    } finally {
        done()
    }
})

test('check:design: andere bibliotheken, vaste kleuren, Tailwind-kleuren en lettertypes falen, met wat je in de plaats doet', async () => {
    const { check, done } = await project({
        'src/app/[locale]/bad.tsx': [
            "import { Button } from '@mui/material'",
            "import { Bell } from 'lucide-react'",
            "import { Inter } from 'next/font/google'",
            'export const A = () => <div style={{ color: "#ff0000" }} className="bg-blue-500 text-white hover:text-gray-700/50" />',
            'export const B = () => <div className="bg-accent text-text-2 bg-red-tint border-border" />',
            '// #ff0000 in een commentaar mag',
            'export const C = () => <div style={{ color: "#123456" }} /> // design-ok: kleur van het logo'
        ].join('\n'),
        'src/app/[locale]/bad.module.css': [
            '.a { color: rgb(0 0 0); }',
            '.b { color: var(--text-2, #475063); box-shadow: var(--sh-md, 0 1px 2px rgb(0 0 0 / 0.1)); }',
            ".c { font-family: 'Comic Sans MS'; }",
            '.d { font-family: var(--font); }'
        ].join('\n')
    })
    try {
        const { status, out } = check()
        assert.equal(status, 1)
        for (const expected of [
            'bad.tsx:1  andere bibliotheek: @mui/material',
            'bad.tsx:2  andere bibliotheek: lucide-react',
            'bad.tsx:3  eigen lettertype (next/font)',
            'bad.tsx:4  vaste kleur: #ff0000',
            'bad.tsx:4  Tailwind-kleur: bg-blue-500',
            'bad.tsx:4  Tailwind-kleur: text-white',
            'bad.tsx:4  Tailwind-kleur: hover:text-gray-700/50',
            'bad.module.css:1  vaste kleur: rgb(',
            'bad.module.css:3  eigen lettertype'
        ])
            assert.ok(out.includes(expected), `${expected} ontbreekt in:\n${out}`)
        assert.match(out, /→ gebruik de componenten en iconen van ProjectX UI/)
        assert.doesNotMatch(out, /bad\.tsx:[567] /)
        assert.doesNotMatch(out, /bad\.module\.css:[24] /)
        assert.match(out, /^check:design: 9 afwijking\(en\)/)
    } finally {
        done()
    }
})

test('check:design: de componenten van ProjectX UI zelf worden niet gecontroleerd', async () => {
    const { check, done } = await project({ 'src/components/ui/button.tsx': 'export const x = "#ffffff"' })
    try {
        assert.equal(check().status, 0)
    } finally {
        done()
    }
})

test('check:design: elke tekst in de vier talen', async () => {
    const { root, check, done } = await project()
    try {
        const file = path.join(root, 'messages/fr.json')
        const fr = JSON.parse(readFileSync(file, 'utf8'))
        const [section] = Object.keys(fr)
        delete fr[section][Object.keys(fr[section])[0]]
        writeFileSync(file, JSON.stringify(fr))
        const { status, out } = check()
        assert.equal(status, 1)
        assert.match(out, /messages\/fr\.json {2}1 tekst\(en\) ontbreken/)
        assert.match(out, /elke tekst staat in de vier talen/)
    } finally {
        done()
    }
})

test('check:design: elke pagina in de schil (AppFrame in de layout) en geen tweede schil', async () => {
    const { root, check, done } = await project({
        'src/app/[locale]/admin/page.tsx': [
            "import { Sidebar } from '@/components/ui/sidebar'",
            'export default () => <Sidebar>x</Sidebar>'
        ].join('\n')
    })
    try {
        const layout = path.join(root, 'src/app/[locale]/layout.tsx')
        writeFileSync(layout, readFileSync(layout, 'utf8').replace('<AppFrame>{children}</AppFrame>', '{children}'))
        const { status, out } = check()
        assert.equal(status, 1)
        assert.match(out, /layout\.tsx {2}pagina’s buiten de schil/)
        assert.match(out, /admin[\\/]page\.tsx:2 {2}een eigen schil/)
        assert.match(out, /src\/lib\/nav\.ts/)
        assert.doesNotMatch(out, /app-frame\.tsx/)
    } finally {
        done()
    }
})

test('check:design --hook: Claude stopt niet (exit 2), behalve als de hook hem al één keer tegenhield', async () => {
    const { root, done } = await project({ 'src/app/x.tsx': 'export const x = "#ff0000"' })
    try {
        const hook = input =>
            spawnSync(process.execPath, [path.join(root, CHECK_SCRIPT), '--hook'], { input, encoding: 'utf8' })
        const first = hook(JSON.stringify({ hook_event_name: 'Stop', stop_hook_active: false }))
        assert.equal(first.status, 2)
        assert.match(first.stderr, /vaste kleur: #ff0000/)
        assert.match(first.stderr, /Los dit eerst op/)
        assert.equal(hook(JSON.stringify({ stop_hook_active: true })).status, 0)
    } finally {
        done()
    }
})

test('projectx design: in een bestaand project (./frontend), en nog eens uitvoeren werkt het bij', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-design-cmd-'))
    try {
        const root = path.join(dir, 'frontend')
        await writeFiles(root, {
            'package.json': JSON.stringify({ name: 'frontend', dependencies: { next: '16.0.0' } }),
            'src/components/ui/button.tsx': 'export const Button = () => null',
            'src/app/page.tsx': 'export default () => <p className="text-blue-600">x</p>'
        })
        await writeFiles(dir, { '.claude/settings.json': JSON.stringify({ permissions: { allow: ['Bash(ls)'] } }) })
        const lines = []
        const first = await designCommand({ dir, log: line => lines.push(line) })
        assert.equal(first.ok, false)
        assert.match(lines.join('\n'), /verplicht in .*frontend/)
        assert.match(lines.join('\n'), /Tailwind-kleur: text-blue-600/)
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.permissions, { allow: ['Bash(ls)'] })
        assert.deepEqual(settings.hooks.Stop, [STOP_HOOK])

        writeFileSync(path.join(root, 'src/app/page.tsx'), 'export default () => <p className="text-accent">x</p>')
        lines.length = 0
        const second = await designCommand({ dir, log: line => lines.push(line) })
        assert.equal(second.ok, true)
        assert.match(lines.join('\n'), /bijgewerkt/)
        assert.match(lines.join('\n'), /check:design slaagt/)
        assert.equal(JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8')).hooks.Stop.length, 1)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('projectx design: de frontend is de map zelf (de hook wijst dan naar scripts/ in het project)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-design-cmd-'))
    try {
        await writeFiles(dir, {
            'package.json': JSON.stringify({ name: 'app', devDependencies: { next: '16.0.0' } }),
            'src/components/ui/button.tsx': ''
        })
        await designCommand({ dir, log: () => {} })
        const settings = JSON.parse(readFileSync(path.join(dir, '.claude/settings.json'), 'utf8'))
        assert.deepEqual(settings.hooks.Stop, [stopHook('')])
        assert.match(settings.hooks.Stop[0].hooks[0].command, /"\$CLAUDE_PROJECT_DIR\/scripts\/check-design\.mjs" --hook$/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('projectx design: zonder Next.js of zonder ProjectX UI een duidelijke fout', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'projectx-design-cmd-'))
    try {
        await assert.rejects(designCommand({ dir, log: () => {} }), /Geen Next\.js-frontend gevonden/)
        await writeFiles(dir, { 'frontend/package.json': JSON.stringify({ dependencies: { next: '16.0.0' } }) })
        await assert.rejects(designCommand({ dir, log: () => {} }), /ProjectX UI staat niet in frontend/)
        assert.equal(existsSync(path.join(dir, 'frontend/DESIGN.md')), false)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('designCheckStep: voert npm run check:design uit in de frontend', async () => {
    const calls = []
    await designCheckStep({ root: '/x/frontend', exec: async (...args) => calls.push(args) }).run()
    assert.deepEqual(calls, [['npm', ['run', 'check:design'], { cwd: '/x/frontend' }]])
})
