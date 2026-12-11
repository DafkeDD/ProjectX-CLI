import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    currentTarget,
    deployed,
    detectProject,
    STATE_MESSAGE,
    TARGET_MESSAGE,
    terraformCommand
} from '../src/terraform-command.js'
import { TARGETS, terraformFiles } from '../src/terraform.js'
import { parseTfvars, sourceHash } from '../src/terraform-shared.js'

const DATABASE = { database: 'postgres', name: 'shop' }

/** Een project zoals de CLI het maakt: Next.js + NestJS + PostgreSQL (of HTML + Express). */
function makeProject({ html = false } = {}) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'projectx-tf-cmd-'))
    const write = (file, content) => {
        mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        writeFileSync(path.join(dir, file), content)
    }
    if (html) {
        write('frontend/index.html', '<html></html>')
        write('frontend/src/input.css', '@import "tailwindcss";')
        write('backend/package.json', JSON.stringify({ dependencies: { express: '^5' } }))
        write('backend/.env.example', 'DATABASE_URL=postgres://shop_app:WACHTWOORD@localhost:5432/shop\n')
    } else {
        write('frontend/package.json', JSON.stringify({ dependencies: { next: '16' } }))
        write('backend/package.json', JSON.stringify({ dependencies: { '@nestjs/core': '12' } }))
        write('backend/.env', 'DATABASE_URL=postgres://shop_app:geheim@localhost:5433/shop\nPOSTGRES_PASSWORD=x\n')
    }
    return dir
}

const quiet = () => {}
const noPorts = async () => ({ frontendPort: 8080, backendPort: 8081 })
const tfvarsOf = dir => parseTfvars(readFileSync(path.join(dir, 'terraform', 'terraform.tfvars'), 'utf8'))

test('het project herkennen: frontend, backend en de naam van de database', () => {
    const next = makeProject()
    const html = makeProject({ html: true })
    const empty = mkdtempSync(path.join(os.tmpdir(), 'projectx-tf-leeg-'))
    try {
        assert.deepEqual(detectProject(next), {
            frontend: 'nextjs',
            frontendAnswers: {},
            backend: 'nestjs',
            database: DATABASE
        })
        assert.deepEqual(detectProject(html), {
            frontend: 'html',
            frontendAnswers: { styling: 'tailwind' },
            backend: 'express',
            database: DATABASE
        })
        assert.deepEqual(detectProject(empty), { frontend: null, frontendAnswers: {}, backend: null, database: null })
    } finally {
        for (const dir of [next, html, empty]) rmSync(dir, { recursive: true, force: true })
    }
})

test('zonder project: een duidelijke fout', async () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), 'projectx-tf-leeg-'))
    try {
        await assert.rejects(terraformCommand({ args: ['aws'], dir: empty, log: quiet }), /Geen project van de ProjectX CLI/)
    } finally {
        rmSync(empty, { recursive: true, force: true })
    }
})

test('een onbekend doel: een fout met de keuzes; gcp is google', async () => {
    const dir = makeProject()
    try {
        await assert.rejects(
            terraformCommand({ args: ['digitalocean'], dir, log: quiet }),
            /Onbekend doel "digitalocean": kies docker, google, aws of azure/
        )
        const result = await terraformCommand({ args: ['gcp'], dir, log: quiet })
        assert.equal(result.target, 'google')
        assert.equal(currentTarget(dir), 'google')
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('zonder doel: kies uit Docker, Google Cloud en AWS (het huidige doel staat erbij)', async () => {
    const dir = makeProject()
    try {
        await terraformCommand({ args: ['docker'], dir, log: quiet, ports: noPorts })
        let asked
        await terraformCommand({ dir, log: quiet, prompts: { select: async config => ((asked = config), 'aws') } })
        assert.equal(asked.message, TARGET_MESSAGE)
        assert.deepEqual(
            asked.choices.map(choice => [choice.value, choice.name]),
            [
                ['docker', 'Docker (nu)'],
                ['google', 'Google Cloud'],
                ['aws', 'AWS'],
                ['azure', 'Azure']
            ]
        )
        assert.equal(currentTarget(dir), 'aws')
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('omzetten houdt het project en de wachtwoorden; nieuwe waarden krijgen een voorbeeld', async () => {
    const dir = makeProject()
    try {
        await terraformCommand({ args: ['docker'], dir, log: quiet, ports: noPorts })
        const before = tfvarsOf(dir)
        assert.ok(before.app_password.length >= 32)

        const lines = []
        await terraformCommand({ args: ['google'], dir, log: line => lines.push(line) })
        const google = tfvarsOf(dir)
        assert.equal(google.project, before.project)
        assert.equal(google.app_password, before.app_password)
        assert.equal(google.gcp_project, 'JOUW-PROJECT-ID')
        assert.equal(google.gcp_region, 'europe-west1')
        assert.ok(lines.some(line => line.includes('Google Cloud')))
        assert.ok(lines.some(line => line.includes('behouden')))
        assert.ok(lines.some(line => line.includes('gcloud auth application-default login')))
        assert.ok(lines.some(line => line.includes('terraform init')))

        // Een ingevulde waarde blijft, ook over een ander doel heen
        const file = path.join(dir, 'terraform', 'terraform.tfvars')
        writeFileSync(file, readFileSync(file, 'utf8').replace('JOUW-PROJECT-ID', 'mijn-gcp'))
        await terraformCommand({ args: ['aws'], dir, log: quiet })
        // AWS kent gcp_project niet: het blijft als commentaar staan (Terraform ziet het niet)
        const awsVars = readFileSync(file, 'utf8')
        assert.match(awsVars, /^# gcp_project = "mijn-gcp"$/m)
        assert.doesNotMatch(awsVars, /^gcp_project/m)
        assert.match(awsVars, /^# postgres_password = "/m)
        // Elk doel een eigen regio: die van Google komt nooit bij AWS terecht
        assert.match(awsVars, /^aws_region\s+= "eu-west-1"$/m)
        assert.match(awsVars, /^# gcp_region = "europe-west1"$/m)
        await terraformCommand({ args: ['google'], dir, log: quiet })
        const again = tfvarsOf(dir)
        assert.equal(again.gcp_project, 'mijn-gcp')
        assert.equal(again.app_password, before.app_password)
        // De .gitignore houdt terraform.tfvars en de status buiten git
        assert.match(readFileSync(path.join(dir, '.gitignore'), 'utf8'), /terraform\/terraform\.tfvars/)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('staat er nog iets uitgerold, dan eerst vragen; nee laat alles staan', async () => {
    const dir = makeProject()
    try {
        await terraformCommand({ args: ['docker'], dir, log: quiet, ports: noPorts })
        const state = path.join(dir, 'terraform', 'terraform.tfstate')
        writeFileSync(state, JSON.stringify({ resources: [] }))
        assert.equal(deployed(dir), false)
        writeFileSync(state, JSON.stringify({ resources: [{ type: 'docker_container' }] }))
        assert.equal(deployed(dir), true)

        const main = path.join(dir, 'terraform', 'main.tf')
        const before = readFileSync(main, 'utf8')
        let asked
        const stopped = await terraformCommand({
            args: ['aws'],
            dir,
            log: quiet,
            prompts: { select: async config => ((asked = config), 'stop') }
        })
        assert.equal(stopped, null)
        assert.equal(asked.message, STATE_MESSAGE)
        assert.equal(readFileSync(main, 'utf8'), before)

        await terraformCommand({ args: ['aws'], dir, log: quiet, prompts: { select: async () => 'go' } })
        assert.equal(currentTarget(dir), 'aws')
        // Hetzelfde doel opnieuw (bv. na een nieuwe backend): geen vraag
        await terraformCommand({
            args: ['aws'],
            dir,
            log: quiet,
            prompts: { select: async () => assert.fail('geen vraag verwacht') }
        })
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('Google Cloud: Cloud Run, Cloud SQL via de socket, Artifact Registry, en iedereen mag de site openen', () => {
    const files = terraformFiles({
        projectDir: 'X:/shop',
        target: 'google',
        frontend: 'nextjs',
        backend: 'nestjs',
        database: DATABASE
    })
    const main = files['terraform/main.tf']
    assert.match(files['terraform/versions.tf'], /source\s+= "hashicorp\/google"/)
    assert.match(files['terraform/versions.tf'], /username = "oauth2accesstoken"/)
    for (const resource of [
        'google_artifact_registry_repository" "app',
        'google_sql_database_instance" "db',
        'google_sql_user" "app',
        'google_cloud_run_v2_service" "backend',
        'google_cloud_run_v2_service" "frontend',
        'google_cloud_run_v2_service_iam_member" "frontend_public',
        'docker_registry_image" "backend'
    ])
        assert.ok(main.includes(`resource "${resource}"`), resource)
    assert.match(main, /"sqladmin\.googleapis\.com"/)
    assert.match(
        main,
        /postgres:\/\/shop_app:\$\{var\.app_password\}@\/shop\?host=\/cloudsql\/\$\{google_sql_database_instance\.db\.connection_name\}/
    )
    assert.match(main, /API_URL = google_cloud_run_v2_service\.backend\.uri/)
    assert.match(main, /platform = "linux\/amd64"/)
    assert.match(main, /container_port = 3001/)
    assert.match(main, /container_port = 3000/)
    assert.match(main, /value = local\.frontend_url/)
    // Zonder database: geen Cloud SQL
    const noDb = terraformFiles({ projectDir: 'X:/shop', target: 'google', frontend: 'html', backend: 'express' })
    assert.doesNotMatch(noDb['terraform/main.tf'], /sqladmin|cloudsql|google_sql/)
    assert.match(noDb['terraform/main.tf'], /container_port = 80\b/)
    assert.doesNotMatch(noDb['terraform/variables.tf'], /app_password/)
})

test('AWS: App Runner, RDS achter een VPC-connector, ECR, en de tweede stap voor CORS', () => {
    const files = terraformFiles({
        projectDir: 'X:/shop',
        target: 'aws',
        frontend: 'html',
        frontendAnswers: { styling: 'css' },
        backend: 'express',
        database: DATABASE
    })
    const main = files['terraform/main.tf']
    assert.match(files['terraform/versions.tf'], /source\s+= "hashicorp\/aws"/)
    assert.match(files['terraform/versions.tf'], /aws_ecr_authorization_token/)
    for (const resource of [
        'aws_ecr_repository" "backend',
        'aws_apprunner_service" "backend',
        'aws_apprunner_service" "frontend',
        'aws_db_instance" "db',
        'aws_apprunner_vpc_connector" "app'
    ])
        assert.ok(main.includes(`resource "${resource}"`), resource)
    assert.match(main, /publicly_accessible\s+= false/)
    assert.match(main, /@\$\{aws_db_instance\.db\.address\}:5432\/shop\?sslmode=no-verify/)
    assert.match(main, /API_URL = "https:\/\/\$\{aws_apprunner_service\.backend\.service_url\}"/)
    assert.match(main, /path\s+= "\/api\/health"/)
    assert.match(files['terraform/variables.tf'], /variable "frontend_url"/)
    assert.match(files['terraform/outputs.tf'], /output "next_step"/)
    assert.equal(parseTfvars(files['terraform/terraform.tfvars']).frontend_url, '')
    // Zonder database: geen RDS en geen VPC-connector; zonder backend: geen frontend_url
    const site = terraformFiles({ projectDir: 'X:/site', target: 'aws', frontend: 'nextjs' })
    assert.doesNotMatch(site['terraform/main.tf'], /aws_db_instance|vpc_connector|backend/)
    assert.doesNotMatch(site['terraform/variables.tf'], /frontend_url/)
    assert.doesNotMatch(site['terraform/outputs.tf'], /next_step/)
})

test('Azure: Container Apps, PostgreSQL Flexible Server, Container Registry; het wachtwoord als secret', async () => {
    const files = terraformFiles({
        projectDir: 'X:/shop',
        target: 'azure',
        frontend: 'nextjs',
        backend: 'nestjs',
        database: DATABASE
    })
    const main = files['terraform/main.tf']
    assert.match(files['terraform/versions.tf'], /source\s+= "hashicorp\/azurerm"/)
    assert.match(files['terraform/versions.tf'], /subscription_id = var\.azure_subscription/)
    for (const resource of [
        'azurerm_resource_group" "app',
        'azurerm_container_registry" "app',
        'azurerm_container_app_environment" "app',
        'azurerm_postgresql_flexible_server" "db',
        'azurerm_postgresql_flexible_server_database" "app',
        'azurerm_container_app" "backend',
        'azurerm_container_app" "frontend'
    ])
        assert.ok(main.includes(`resource "${resource}"`), resource)
    // De verbinding met de database staat in een secret, niet als gewone waarde
    assert.match(main, /name\s+= "database-url"\s+value = "postgres:\/\/shop_app:/)
    assert.match(main, /name\s+= "DATABASE_URL"\s+secret_name = "database-url"/)
    assert.match(main, /sslmode=no-verify/)
    assert.match(main, /API_URL = "https:\/\/\$\{azurerm_container_app\.backend\.ingress\[0\]\.fqdn\}"/)
    assert.match(main, /target_port\s+= 3001/)
    const vars = parseTfvars(files['terraform/terraform.tfvars'])
    assert.equal(vars.azure_subscription, 'JOUW-SUBSCRIPTION-ID')
    assert.equal(vars.azure_location, 'westeurope')
    // Via het commando, ook met de korte naam az
    const dir = makeProject({ html: true })
    try {
        const lines = []
        const result = await terraformCommand({ args: ['az'], dir, log: line => lines.push(line) })
        assert.equal(result.target, 'azure')
        assert.equal(currentTarget(dir), 'azure')
        assert.ok(lines.some(line => line.includes('az login')))
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
    // Zonder database: geen PostgreSQL
    const site = terraformFiles({ projectDir: 'X:/site', target: 'azure', frontend: 'html' })
    assert.doesNotMatch(site['terraform/main.tf'], /postgresql|backend/)
    assert.match(site['terraform/main.tf'], /target_port\s+= 80\b/)
})

test('de doelen: Docker, Google Cloud, AWS en Azure, met de Dockerfiles bij elk doel', () => {
    assert.deepEqual(Object.keys(TARGETS), ['docker', 'google', 'aws', 'azure'])
    for (const target of Object.keys(TARGETS)) {
        const files = terraformFiles({
            projectDir: 'X:/shop',
            target,
            frontend: 'nextjs',
            backend: 'nestjs',
            database: DATABASE
        })
        assert.match(files['backend/Dockerfile'], /npm run db:migrate && node dist\/main/, target)
        assert.ok(files['frontend/Dockerfile'], target)
        assert.ok(files['terraform/README.md'].includes('projectx terraform'), target)
    }
})

test('de hash van de code: HTML telt de pagina, css en js mee (fileset kent geen {a,b})', () => {
    const html = sourceHash('frontend', 'html')
    assert.doesNotMatch(html, /\{\*/)
    assert.match(
        html,
        /setunion\(fileset\([^)]*"\*\.html"\), fileset\([^)]*"css\/\*\*"\), fileset\([^)]*"js\/\*\*"\), fileset\([^)]*"src\/\*\*"\)\)/
    )
    assert.match(sourceHash('backend'), /fileset\("\$\{path\.module\}\/\.\.\/backend\/src", "\*\*"\)/)
})

test('projectx --help noemt projectx terraform', () => {
    const cli = fileURLToPath(new URL('../bin/cli.js', import.meta.url))
    const result = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' })
    assert.match(result.stdout, /projectx terraform \[doel\]/)
})
