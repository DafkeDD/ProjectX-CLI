import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import pc from 'picocolors'
import { writeFiles } from './files.js'
import { select } from './prompts.js'
import { freePorts, ignoreTerraform, TARGETS, terraformFiles } from './terraform.js'
import { DIR, parseTfvars } from './terraform-shared.js'

/**
 * `projectx terraform [docker|google|aws|azure]`: zet ./terraform om naar een ander doel, in een project dat de CLI maakte.
 * De CLI herkent zelf wat er in het project zit (frontend, backend, database) en houdt de waarden uit
 * terraform.tfvars (project, wachtwoorden, instellingen). Staat er nog iets uitgerold (terraform.tfstate), dan vraagt
 * hij eerst of je dat zeker wilt: het nieuwe doel kent de oude onderdelen niet meer.
 */

export const TARGET_MESSAGE = 'Waar wil je deployen?'
export const STATE_MESSAGE = 'Er staat nog iets uitgerold (terraform.tfstate). Toch omzetten?'

const readJson = file => {
    try {
        return JSON.parse(readFileSync(file, 'utf8'))
    } catch {
        return null
    }
}

const dependencies = pkg => ({ ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) })

/** De naam van de database uit DATABASE_URL in backend/.env (of .env.example), of null. */
export function databaseName(backendDir) {
    for (const file of ['.env', '.env.example']) {
        const full = path.join(backendDir, file)
        if (!existsSync(full)) continue
        const url = readFileSync(full, 'utf8').match(/^DATABASE_URL=(\S+)/m)?.[1]
        if (!url) continue
        const name = url.match(/^postgres(?:ql)?:\/\/[^/]*\/([A-Za-z0-9_]+)/)?.[1]
        if (name) return name
    }
    return null
}

/** Wat zit er in het project? Geeft { frontend, frontendAnswers, backend, database }. */
export function detectProject(dir) {
    const frontendDir = path.join(dir, 'frontend')
    const backendDir = path.join(dir, 'backend')
    const front = dependencies(readJson(path.join(frontendDir, 'package.json')))
    let frontend = null
    let frontendAnswers = {}
    if (front.next) frontend = 'nextjs'
    else if (existsSync(path.join(frontendDir, 'index.html'))) {
        frontend = 'html'
        frontendAnswers = { styling: existsSync(path.join(frontendDir, 'src', 'input.css')) ? 'tailwind' : 'css' }
    }
    const back = dependencies(readJson(path.join(backendDir, 'package.json')))
    const backend = back['@nestjs/core'] ? 'nestjs' : back.express ? 'express' : null
    const name = backend ? databaseName(backendDir) : null
    // Aanmelden met een database: één database per praktijk (de app maakt ze zelf aan)
    const tenants = existsSync(path.join(dir, 'backend', 'src', 'database', 'tenants.ts'))
    return {
        frontend,
        frontendAnswers,
        backend,
        database: name ? { database: 'postgres', name, ...(tenants && { tenants }) } : null
    }
}

/** Het huidige doel, uit de providers in terraform/versions.tf (of null). */
export function currentTarget(dir) {
    const file = path.join(dir, DIR, 'versions.tf')
    if (!existsSync(file)) return null
    const text = readFileSync(file, 'utf8')
    if (text.includes('hashicorp/google')) return 'google'
    if (text.includes('hashicorp/aws')) return 'aws'
    if (text.includes('hashicorp/azurerm')) return 'azure'
    return text.includes('kreuzwerker/docker') ? 'docker' : null
}

/** Staat er nog iets uitgerold? (een status met resources) */
export function deployed(dir) {
    const state = readJson(path.join(dir, DIR, 'terraform.tfstate'))
    return Array.isArray(state?.resources) && state.resources.length > 0
}

export async function terraformCommand({
    args = [],
    dir = process.cwd(),
    prompts = { select },
    log = console.log,
    ports = freePorts
} = {}) {
    const project = detectProject(dir)
    if (!project.frontend && !project.backend)
        throw new Error('Geen project van de ProjectX CLI gevonden: voer dit uit in de projectmap (met ./frontend of ./backend).')

    const now = currentTarget(dir)
    let target = args[0]?.toLowerCase()
    target = { gcp: 'google', az: 'azure' }[target] ?? target
    if (target === undefined)
        target = await prompts.select({
            message: TARGET_MESSAGE,
            choices: Object.values(TARGETS).map(item => ({
                name: item.id === now ? `${item.label} (nu)` : item.label,
                value: item.id,
                description: item.description
            }))
        })
    if (!TARGETS[target]) throw new Error(`Onbekend doel "${args[0]}": kies docker, google, aws of azure.`)

    if (deployed(dir) && now !== target) {
        const go = await prompts.select({
            message: STATE_MESSAGE,
            choices: [
                { name: 'Nee, stoppen', value: 'stop', description: 'eerst zelf: cd terraform, terraform destroy' },
                {
                    name: 'Ja, toch omzetten',
                    value: 'go',
                    description: `wat bij ${TARGETS[now]?.label ?? 'het oude doel'} draait, blijft draaien`
                }
            ]
        })
        if (go !== 'go') {
            log('Niets veranderd.')
            return null
        }
    }

    const tfvars = path.join(dir, DIR, 'terraform.tfvars')
    const keep = existsSync(tfvars) ? parseTfvars(readFileSync(tfvars, 'utf8')) : {}
    const options = { ...project, ports: target === 'docker' ? await ports() : undefined }
    await writeFiles(dir, terraformFiles({ projectDir: dir, target, keep, ...options }))
    ignoreTerraform(dir)

    const item = TARGETS[target]
    const parts = [project.frontend && 'frontend', project.backend && 'backend', project.database && 'database']
    log(`\n${pc.green('✔')} Terraform voor ${pc.bold(item.label)} in ./${DIR} (${parts.filter(Boolean).join(', ')})`)
    if (Object.keys(keep).length) log(`${pc.green('✔')} De waarden uit terraform.tfvars zijn behouden`)
    if (now && now !== target) log(pc.dim('Een andere provider: voer eerst opnieuw terraform init uit'))
    log(pc.dim('\nVerder:'))
    for (const line of [...(item.next?.(options) ?? []), 'cd terraform', 'terraform init', 'terraform apply'])
        log(pc.dim('  ' + line))
    log('')
    return { target, ...project }
}
