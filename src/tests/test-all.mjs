#!/usr/bin/env node
/**
 * npm test (in de hoofdmap van het project): alle tests en controles in één keer, eerst de backend, dan de frontend.
 * Per map draait het de scripts die bestaan, in deze volgorde:
 *   backend:  check:api, build, test, test:e2e
 *   frontend: check:tests, check:design, test, test:e2e
 * Een stap die faalt stopt de rest niet: op het einde staat wat slaagde en wat niet, en de exitcode is 1 als er iets
 * faalde. Alleen een deel: npm test -- backend (of frontend). Gemaakt door ProjectX CLI.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PARTS = [
    { dir: 'backend', scripts: ['check:api', 'build', 'test', 'test:e2e'] },
    { dir: 'frontend', scripts: ['check:tests', 'check:design', 'test', 'test:e2e'] }
]
const only = process.argv.slice(2).filter(arg => !arg.startsWith('-'))

const steps = []
for (const part of PARTS) {
    if (only.length && !only.includes(part.dir)) continue
    const file = path.join(ROOT, part.dir, 'package.json')
    if (!existsSync(file)) continue
    const scripts = JSON.parse(readFileSync(file, 'utf8')).scripts ?? {}
    for (const script of part.scripts) if (scripts[script]) steps.push({ dir: part.dir, script })
}

if (!steps.length) {
    console.error('Geen tests gevonden: staan ./backend en ./frontend in deze map, met een package.json?')
    process.exit(1)
}

const results = []
for (const step of steps) {
    console.log(`\n▶ ${step.dir}: npm run ${step.script}\n`)
    const started = Date.now()
    const result = spawnSync('npm', ['run', step.script], {
        cwd: path.join(ROOT, step.dir),
        stdio: 'inherit',
        shell: process.platform === 'win32'
    })
    results.push({ ...step, ok: result.status === 0, seconds: Math.round((Date.now() - started) / 1000) })
}

console.log('\nAlles getest:\n')
for (const { dir, script, ok, seconds } of results)
    console.log(`  ${ok ? '✓' : '✗'} ${`${dir}: npm run ${script}`.padEnd(36)} ${seconds}s`)
const failed = results.filter(result => !result.ok)
console.log(failed.length ? `\n${failed.length} van de ${results.length} faalden.` : `\nAlles groen (${results.length} stappen).`)
process.exit(failed.length ? 1 : 0)
