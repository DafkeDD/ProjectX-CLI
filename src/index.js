import { readFileSync } from 'node:fs'
import pc from 'picocolors'
import { select } from './prompts.js'
import { frontends } from './frontends/index.js'

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/** De keuzes van een menu uit een register (frontends, later ook backends ...). */
const choicesOf = registry =>
    Object.values(registry).map(item => ({ name: item.label, value: item.id, description: item.description }))

/**
 * De wizard: stelt de vragen op volgorde. Eerst welke frontend, dan de eigen vragen van die frontend (ask()).
 * De installatie zelf komt in een volgende stap.
 * Alles is injecteerbaar (prompts, register, log) zodat de tests hem zonder toetsenbord kunnen draaien.
 */
export async function main({
    projectDir = process.cwd(),
    prompts = { select },
    registry = frontends,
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

    log(`\n${pc.green('✔')} Frontend: ${pc.bold(frontend.label)} ${pc.dim(`(komt in ./${frontend.dir})`)}`)
    for (const line of frontend.summary?.(answers) ?? []) log(`${pc.green('✔')} ${line}`)
    log(pc.dim('De installatie zelf volgt in de volgende stap.\n'))
    return { frontend, answers }
}
