import { readFileSync } from 'node:fs'
import pc from 'picocolors'
import { select } from './prompts.js'
import { frontends } from './frontends/index.js'

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/** De keuzes van een menu uit een register (frontends, later ook backends ...). */
const choicesOf = registry =>
    Object.values(registry).map(item => ({ name: item.label, value: item.id, description: item.description }))

/** Voert de stappen na elkaar uit en toont welke bezig is. (Een voortgangsbalk komt later.) */
export async function runSteps(steps, { log = console.log } = {}) {
    for (const [index, step] of steps.entries()) {
        log(pc.dim(`[${index + 1}/${steps.length}] `) + step.title + pc.dim(' ...'))
        await step.run()
    }
}

/**
 * De wizard. Eerst alle vragen (welke frontend, dan de eigen vragen van die frontend), daarna alle stappen in één keer.
 * Alles is injecteerbaar (prompts, register, execute, log) zodat de tests hem zonder toetsenbord en zonder echte
 * installatie kunnen draaien.
 */
export async function main({
    projectDir = process.cwd(),
    prompts = { select },
    registry = frontends,
    execute = steps => runSteps(steps, { log }),
    log = console.log
} = {}) {
    log(pc.bold('\nProjectX CLI') + pc.dim(` v${version}`))
    log(pc.dim(`Projectmap: ${projectDir}\n`))

    const frontendChoice = await prompts.select({
        message: 'Welke frontend wil je installeren?',
        choices: choicesOf(registry)
    })
    const frontend = registry[frontendChoice]
    const answers = (await frontend.ask?.({ projectDir, prompts })) ?? {}

    log('')
    await execute(frontend.steps?.({ projectDir, answers }) ?? [])

    log(`\n${pc.green('✔')} ${frontend.label} geïnstalleerd in ${pc.bold('./' + frontend.dir)}`)
    for (const line of frontend.summary?.(answers) ?? []) log(`${pc.green('✔')} ${line}`)
    const next = typeof frontend.next === 'function' ? frontend.next(answers) : (frontend.next ?? [])
    if (next.length) {
        log(pc.dim('\nStarten:'))
        for (const line of next) log(pc.dim('  ' + line))
    }
    log('')
    return { frontend, answers }
}
