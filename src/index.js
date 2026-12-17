import { readFileSync } from 'node:fs'
import pc from 'picocolors'
import { input, password, select } from './prompts.js'
import { frontends } from './frontends/index.js'
import { backends, NO_BACKEND } from './backends/index.js'
import { askDatabase, databases } from './databases/index.js'
import { askPush, pushSteps, repoUrl } from './github.js'
import { PORT as BACKEND_PORT } from './backends/nestjs.js'
import { askOidc, oidcSummary, pasportNext, pasportSteps } from './oidc.js'
import { askTerraform, terraformNext, terraformSteps, terraformSummary } from './terraform.js'
import { runSteps } from './progress.js'
import { ticketsStep } from './tickets.js'

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/** De keuzes van een menu uit een register (frontends, later ook backends ...). */
const choicesOf = registry =>
    Object.values(registry).map(item => ({ name: item.label, value: item.id, description: item.description }))

/** De echte vragen (toetsenbord). Elke soort vraag die de wizard of een onderdeel stelt, moet hierin staan. */
export const DEFAULT_PROMPTS = { select, input, password }

// De stappen met één voortgangsbalk voor alles (zie progress.js)
export { runSteps }

/**
 * De wizard. Eerst alle vragen (welke frontend, dan de eigen vragen van die frontend), daarna alle stappen in één keer.
 * Alles is injecteerbaar (prompts, register, execute, log) zodat de tests hem zonder toetsenbord en zonder echte
 * installatie kunnen draaien.
 */
export async function main({
    projectDir = process.cwd(),
    prompts = DEFAULT_PROMPTS,
    registry = frontends,
    backendRegistry = backends,
    databaseRegistry = databases,
    execute = steps => runSteps(steps, { log }),
    log = console.log,
    github = { askPush, pushSteps },
    oidcApi = { askOidc, pasportSteps },
    terraformApi = { askTerraform, terraformSteps }
} = {}) {
    log(pc.bold('\nProjectX CLI') + pc.dim(` v${version}`))
    log(pc.dim(`Projectmap: ${projectDir}\n`))

    const frontendChoice = await prompts.select({
        message: 'Welke frontend wil je installeren?',
        choices: choicesOf(registry)
    })
    const frontend = registry[frontendChoice]
    const answers = (await frontend.ask?.({ projectDir, prompts })) ?? {}

    const backendChoice = await prompts.select({
        message: 'Welke backend wil je installeren?',
        choices: choicesOf({ ...backendRegistry, [NO_BACKEND.id]: NO_BACKEND })
    })
    const backend = backendRegistry[backendChoice] ?? null
    const backendAnswers = (await backend?.ask?.({ projectDir, prompts })) ?? {}
    // De frontend wordt aan de backend gekoppeld: de startpagina spreekt hem aan
    if (backend) answers.backend = backend.id

    // Met een backend: welke database (nu enkel PostgreSQL), in Docker of lokaal
    const database = backend ? await askDatabase({ projectDir, prompts, log, registry: databaseRegistry }) : null
    if (database) answers.database = database.database

    // Aanmelden (OIDC): een nieuwe Pasport, aansluiten op een bestaande OIDC-server, of niets
    const oidc = await oidcApi.askOidc({ projectDir, prompts, log, backend: !!backend, backendPort: BACKEND_PORT })

    // Aanmelden met een database: één database per praktijk (de app mag dan databases aanmaken)
    if (database && oidc) database.tenants = true

    // Terraform: waar deployen (Docker, Google Cloud, AWS, Azure) of niet. Het skelet wordt aangevuld met wat je koos
    const terraform = await terraformApi.askTerraform({ projectDir, prompts })

    // Pushen: nu enkel GitHub, met een naam die je zelf invult (er gebeurt nog niets op GitHub)
    const push = await github.askPush({ projectDir, prompts, log })

    // Alles in één keer, met één voortgangsbalk: eerst de backend (de tests van de frontend starten hem mee), dan de frontend
    log('')
    await execute([
        ...(oidc?.mode === 'pasport' ? oidcApi.pasportSteps({ projectDir, oidc, backendPort: BACKEND_PORT }) : []),
        ...(backend?.steps?.({ projectDir, answers: backendAnswers, database, oidc }) ?? []),
        ...(frontend.steps?.({ projectDir, answers }) ?? []),
        // Altijd: alles via een ticket (CLAUDE.md, issue- en PR-sjablonen, de controle Ticket op elke PR)
        ticketsStep({ projectDir }),
        // Als laatste: de Dockerfiles komen in de mappen van de frontend en de backend
        ...(terraform
            ? terraformApi.terraformSteps({
                  projectDir,
                  frontend: frontend.id,
                  frontendAnswers: answers,
                  backend: backend?.id ?? null,
                  database,
                  target: terraform.target,
                  ports: terraform
              })
            : [])
    ])

    const next = []
    for (const [part, partAnswers] of [
        [frontend, answers],
        [backend, backendAnswers]
    ]) {
        if (!part) continue
        log(`\n${pc.green('✔')} ${part.label} geïnstalleerd in ${pc.bold('./' + part.dir)}`)
        for (const line of part.summary?.(partAnswers) ?? []) log(`${pc.green('✔')} ${line}`)
        if (part === backend && database)
            for (const line of databaseRegistry[database.database].summary(database)) log(`${pc.green('✔')} ${line}`)
        if (part === backend && oidc) for (const line of oidcSummary(oidc, BACKEND_PORT)) log(`${pc.green('✔')} ${line}`)
        const lines = typeof part.next === 'function' ? part.next(partAnswers) : (part.next ?? [])
        if (lines.length) next.push({ label: part.label, lines })
    }
    if (oidc?.mode === 'pasport') {
        if (!backend) for (const line of oidcSummary(oidc, BACKEND_PORT).slice(0, 1)) log(`${pc.green('✔')} ${line}`)
        next.push({ label: 'Pasport', lines: pasportNext })
    }
    if (terraform) {
        for (const line of terraformSummary(terraform, { backend: !!backend })) log(`${pc.green('✔')} ${line}`)
        next.push({ label: 'Terraform', lines: terraformNext(terraform, { backend: !!backend }) })
    }
    // Twee delen: elk in een eigen terminal
    for (const { label, lines } of next) {
        log(pc.dim(next.length > 1 ? `\nStarten (${label}, eigen terminal):` : '\nStarten:'))
        for (const line of lines) log(pc.dim('  ' + line))
    }
    log('')

    // Pas na de installatie, en alleen als je ja zegt: de repo aanmaken en pushen
    let pushed = false
    if (push) {
        const now = await prompts.select({
            message: `Wil je nu pushen naar GitHub (${push.owner}/${push.name}, privé)?`,
            choices: [
                { name: 'Ja', value: 'yes' },
                { name: 'Nee', value: 'no', description: 'later zelf: git init, gh repo create' }
            ]
        })
        if (now === 'yes') {
            await execute(github.pushSteps({ projectDir, push }))
            pushed = true
            log(`\n${pc.green('✔')} Gepusht naar ${pc.bold(repoUrl(push))}\n`)
        }
    }
    return { frontend, answers, backend, backendAnswers, database, oidc, terraform, push, pushed }
}
