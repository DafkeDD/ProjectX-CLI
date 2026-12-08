import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import pc from 'picocolors'
import { CHECK_SCRIPT, designStep } from './design.js'

/**
 * `projectx design`: zet het verplichte ProjectX-design in een bestaand project (DESIGN.md, de skill voor Claude,
 * npm run check:design en de Stop-hook). Nog een keer uitvoeren werkt de gids, de skill en het script bij.
 * Zoekt de Next.js-frontend in ./frontend of in de map zelf; ProjectX UI moet er al in staan.
 */

/** De Next.js-frontend: ./frontend als die bestaat, anders de map zelf. */
export function findNextFrontend(dir) {
    for (const root of [path.join(dir, 'frontend'), dir]) {
        const file = path.join(root, 'package.json')
        if (!existsSync(file)) continue
        const pkg = JSON.parse(readFileSync(file, 'utf8'))
        if (pkg.dependencies?.next || pkg.devDependencies?.next) return root
    }
    return null
}

/** Voert check:design uit (zonder te falen): geeft { ok, output }. */
export function runCheck(root) {
    const result = spawnSync(process.execPath, [path.join(root, CHECK_SCRIPT)], { cwd: root, encoding: 'utf8' })
    return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.trim() }
}

export async function designCommand({ dir = process.cwd(), log = console.log } = {}) {
    const root = findNextFrontend(dir)
    if (!root) throw new Error(`Geen Next.js-frontend gevonden in ${dir} (of in ./frontend).`)
    if (!existsSync(path.join(root, 'src', 'components', 'ui')))
        throw new Error(
            `ProjectX UI staat niet in ${path.relative(dir, root) || '.'} (src/components/ui): het design bouwt erop. ` +
                'Installeer het eerst (zie de skill projectx-ui of de UI-website).'
        )

    const updating = existsSync(path.join(root, CHECK_SCRIPT))
    await designStep({ root, projectDir: dir }).run()
    const where = path.relative(dir, root) || '.'
    log(`${pc.green('✔')} Het ProjectX-design is ${updating ? 'bijgewerkt' : 'verplicht'} in ${pc.bold(where)}`)
    for (const line of [
        `${where}/DESIGN.md (de regels)`,
        `${where}/.claude/skills/projectx-design (voor Claude)`,
        `npm run check:design in ${where}`,
        '.claude/settings.json: Claude stopt niet zolang check:design faalt'
    ])
        log(pc.dim(`  ${line}`))

    const check = runCheck(root)
    if (check.ok) log(`\n${pc.green('✔')} check:design slaagt: het project volgt het design al.`)
    else log(`\n${pc.yellow('!')} ${check.output}\n\n${pc.dim('Los dit op (of vraag het aan Claude: hij leest DESIGN.md).')}`)
    return { root, ok: check.ok }
}
