import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { main } from '../src/index.js'
import {
    askTerraform,
    BACKEND_PORT,
    DIR,
    FRONTEND_PORT,
    frontendInternalPort,
    projectName,
    terraformFiles,
    terraformSteps,
    terraformSummary
} from '../src/terraform.js'

const QUESTION = 'Waar wil je deployen (Terraform)?'
const DATABASE = { database: 'postgres', where: 'docker', name: 'shop', port: 5433 }

/** Telt de accolades: elk blok in HCL moet dicht. */
const balanced = text => [...text].reduce((open, char) => open + (char === '{') - (char === '}'), 0) === 0

test('de vraag: waar deployen (Docker met vrije poorten, Google Cloud, AWS, Azure) of niet', async () => {
    for (const [answer, expected] of [
        ['docker', { target: 'docker', frontendPort: FRONTEND_PORT, backendPort: BACKEND_PORT }],
        ['google', { target: 'google' }],
        ['aws', { target: 'aws' }],
        ['azure', { target: 'azure' }],
        ['none', null]
    ]) {
        let asked
        const result = await askTerraform({
            prompts: { select: async config => ((asked = config), answer) },
            portFree: async () => true
        })
        assert.equal(asked.message, QUESTION)
        assert.deepEqual(
            asked.choices.map(choice => choice.value),
            ['docker', 'google', 'aws', 'azure', 'none']
        )
        assert.equal(asked.choices[0].name, 'Docker (lokaal, in containers)')
        assert.equal(asked.choices.at(-1).name, 'Geen Terraform (lokaal met npm run dev)')
        assert.deepEqual(result, expected)
    }
})

test('bezette poorten (bv. een webserver op 8080) worden overgeslagen; frontend en backend nooit dezelfde', async () => {
    const busy = new Set([8080, 8082])
    const ports = await askTerraform({ prompts: { select: async () => 'docker' }, portFree: async port => !busy.has(port) })
    assert.deepEqual(ports, { target: 'docker', frontendPort: 8081, backendPort: 8083 })
    const files = terraformFiles({ projectDir: 'X:/shop', frontend: 'nextjs', backend: 'nestjs', ports })
    assert.match(files[`${DIR}/variables.tf`], /variable "frontend_port"[^}]*default\s+= 8081/)
    assert.match(files[`${DIR}/variables.tf`], /variable "backend_port"[^}]*default\s+= 8083/)
    assert.match(files[`${DIR}/variables.tf`], /default\s+= "http:\/\/localhost:8083"/)
    assert.match(files['frontend/Dockerfile'], /ARG API_URL=http:\/\/localhost:8083/)
    assert.deepEqual(terraformSummary(ports, { backend: true }), [
        'Terraform (Docker) in ./terraform: cd terraform, terraform init, terraform apply (frontend op poort 8081, backend op 8083)'
    ])
})

test('terraform.tfvars zoals terraform fmt het wil: de = onder elkaar', () => {
    const files = terraformFiles({ projectDir: 'X:/shop', frontend: 'nextjs', backend: 'nestjs', database: DATABASE })
    for (const file of ['terraform.tfvars', 'terraform.tfvars.example']) {
        const columns = files[`${DIR}/${file}`]
            .split('\n')
            .filter(line => /^\w+\s+= /.test(line))
            .map(line => line.indexOf('='))
        assert.equal(columns.length, 4)
        assert.equal(new Set(columns).size, 1, file)
    }
})

test('de naam voor Docker komt uit de projectmap', () => {
    assert.equal(projectName('X:/Mijn Project_2'), 'mijn-project-2')
    assert.equal(projectName('X:/___'), 'projectx')
})

test('het skelet: provider, netwerk, variabelen, voorbeeld en README, ook zonder onderdelen', () => {
    const files = terraformFiles({ projectDir: 'X:/leeg' })
    assert.deepEqual(Object.keys(files).sort(), [
        `${DIR}/README.md`,
        `${DIR}/main.tf`,
        `${DIR}/outputs.tf`,
        `${DIR}/terraform.tfvars`,
        `${DIR}/terraform.tfvars.example`,
        `${DIR}/variables.tf`,
        `${DIR}/versions.tf`
    ])
    assert.match(files[`${DIR}/versions.tf`], /source\s+= "kreuzwerker\/docker"/)
    assert.match(files[`${DIR}/versions.tf`], /host = var\.docker_host/)
    assert.match(files[`${DIR}/main.tf`], /resource "docker_network" "app"/)
    assert.doesNotMatch(files[`${DIR}/main.tf`], /docker_container/)
    assert.match(files[`${DIR}/terraform.tfvars`], /^project\s+= "leeg"$/m)
    assert.match(files[`${DIR}/terraform.tfvars`], /^docker_host = ""$/m)
    for (const content of Object.values(files)) assert.ok(balanced(content))
})

test('Next.js + NestJS + PostgreSQL: alles in containers, in één netwerk', () => {
    const files = terraformFiles({
        projectDir: 'X:/shop',
        frontend: 'nextjs',
        backend: 'nestjs',
        database: DATABASE
    })
    const main = files[`${DIR}/main.tf`]
    for (const resource of [
        'docker_image" "postgres',
        'docker_volume" "postgres',
        'docker_container" "postgres',
        'docker_image" "backend',
        'docker_container" "backend',
        'docker_image" "frontend',
        'docker_container" "frontend'
    ])
        assert.ok(main.includes(`resource "${resource}"`), resource)
    // De database: eigen gebruiker shop_app (geen beheerder), het wachtwoord uit een variabele
    assert.match(main, /CREATE ROLE shop_app LOGIN PASSWORD '\$\{var\.app_password\}'/)
    assert.match(main, /CREATE DATABASE shop OWNER shop_app/)
    // De backend praat met de container van de database, binnen het netwerk
    assert.match(
        main,
        /DATABASE_URL=postgres:\/\/shop_app:\$\{var\.app_password\}@\$\{docker_container\.postgres\.name\}:5432\/shop/
    )
    assert.match(main, /build_args = \{\s+API_URL = var\.api_url/)
    assert.match(main, /internal = 3000\s+external = var\.frontend_port/)
    // Poorten op de host: nooit 3000/3001 (die gebruikt npm run dev)
    const variables = files[`${DIR}/variables.tf`]
    assert.match(variables, new RegExp(`default\\s+= ${FRONTEND_PORT}`))
    assert.match(variables, new RegExp(`default\\s+= ${BACKEND_PORT}`))
    assert.notEqual(FRONTEND_PORT, 3000)
    assert.notEqual(BACKEND_PORT, 3001)
    assert.match(variables, /variable "postgres_password"[\s\S]*sensitive\s+= true/)
    // De Dockerfiles: de backend migreert eerst, de frontend krijgt het adres van de backend bij het bouwen
    assert.match(files['backend/Dockerfile'], /npm run db:migrate && node dist\/main/)
    assert.match(files['frontend/Dockerfile'], /ENV NEXT_PUBLIC_API_URL=\$API_URL/)
    assert.match(files['frontend/.dockerignore'], /^\.env$/m)
    assert.match(files[`${DIR}/outputs.tf`], /output "frontend_url"[\s\S]*output "backend_url"/)
    for (const content of Object.values(files)) assert.ok(balanced(content))
})

test('de wachtwoorden: nieuw in terraform.tfvars, nooit in het voorbeeld', () => {
    const files = terraformFiles({ projectDir: 'X:/shop', frontend: 'nextjs', backend: 'nestjs', database: DATABASE })
    const values = files[`${DIR}/terraform.tfvars`]
    const [, admin] = values.match(/postgres_password = "([^"]+)"/)
    const [, app] = values.match(/app_password\s+= "([^"]+)"/)
    assert.ok(admin.length >= 32 && app.length >= 32)
    assert.notEqual(admin, app)
    const example = files[`${DIR}/terraform.tfvars.example`]
    assert.ok(!example.includes(admin) && !example.includes(app))
    assert.match(example, /postgres_password = "WACHTWOORD"/)
    // Elke keer andere wachtwoorden
    const again = terraformFiles({ projectDir: 'X:/shop', frontend: 'nextjs', backend: 'nestjs', database: DATABASE })
    assert.notEqual(again[`${DIR}/terraform.tfvars`], values)
})

test('HTML zonder backend: nginx op 80, geen variabelen of containers van backend en database', () => {
    const files = terraformFiles({ projectDir: 'X:/site', frontend: 'html', frontendAnswers: { styling: 'css' } })
    assert.equal(frontendInternalPort('html'), 80)
    assert.match(files[`${DIR}/main.tf`], /internal = 80\s+external = var\.frontend_port/)
    assert.doesNotMatch(files[`${DIR}/main.tf`], /backend|postgres|build_args/)
    assert.doesNotMatch(files[`${DIR}/variables.tf`], /backend_port|api_url|postgres_password/)
    assert.match(files['frontend/Dockerfile'], /^FROM nginx:alpine$/m)
    assert.match(files['frontend/Dockerfile'], /^COPY \. \/usr\/share\/nginx\/html\/$/m)
    assert.doesNotMatch(files['frontend/Dockerfile'], /node:24|sed/)
    assert.equal(files['backend/Dockerfile'], undefined)
    assert.doesNotMatch(files[`${DIR}/outputs.tf`], /backend_url/)
})

test('HTML met Tailwind en Express: eerst de CSS bouwen, het adres van de backend in js/main.js', () => {
    const files = terraformFiles({
        projectDir: 'X:/site',
        frontend: 'html',
        frontendAnswers: { styling: 'tailwind' },
        backend: 'express'
    })
    const dockerfile = files['frontend/Dockerfile']
    assert.match(dockerfile, /FROM node:24-alpine AS build[\s\S]*RUN npm run build && rm -rf node_modules/)
    assert.match(dockerfile, /COPY --from=build \/app \/usr\/share\/nginx\/html\//)
    assert.match(dockerfile, /sed -i "s#http:\/\/localhost:3001#\$API_URL#g" \/usr\/share\/nginx\/html\/js\/main\.js/)
    // Express zonder database: geen migratie, wel node dist/server.js
    assert.match(files['backend/Dockerfile'], /CMD \["sh", "-c", "node dist\/server\.js"\]/)
    assert.doesNotMatch(files[`${DIR}/main.tf`], /DATABASE_URL|postgres/)
})

test('de stap schrijft alles en vult de .gitignore één keer aan (status en tfvars nooit in git)', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'projectx-terraform-'))
    try {
        writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n')
        const steps = terraformSteps({ projectDir: dir, frontend: 'nextjs', frontendAnswers: {}, backend: 'nestjs', database: DATABASE })
        assert.equal(steps.length, 1)
        await steps[0].run()
        await steps[0].run()
        assert.match(readFileSync(path.join(dir, DIR, 'main.tf'), 'utf8'), /docker_container" "backend/)
        assert.match(readFileSync(path.join(dir, 'backend', 'Dockerfile'), 'utf8'), /FROM node:24-alpine/)
        const ignore = readFileSync(path.join(dir, '.gitignore'), 'utf8')
        assert.ok(ignore.startsWith('node_modules/\n'))
        assert.equal(ignore.split('terraform/.terraform/').length, 2)
        for (const line of ['terraform/*.tfstate', 'terraform/terraform.tfvars']) assert.ok(ignore.includes(line), line)
    } finally {
        rmSync(dir, { recursive: true, force: true })
    }
})

test('de wizard: de vraag vóór pushen; met een doel komt Terraform als laatste stap, met wat je koos', async () => {
    for (const answer of ['docker', 'azure', 'none']) {
        const asked = []
        const executed = []
        let given
        const lines = []
        const result = await main({
            projectDir: 'X:/test',
            prompts: {
                select: async ({ message }) => {
                    asked.push(message)
                    if (message.startsWith('Welke frontend')) return 'html'
                    if (message.startsWith('Plain CSS')) return 'css'
                    if (message.startsWith('Welke stijl')) return 'bos'
                    if (message.startsWith('Welke backend')) return 'none'
                    if (message.startsWith('Wil je aanmelden')) return 'none'
                    if (message === QUESTION) return answer
                    if (message.startsWith('Wil je het project')) return 'none'
                    assert.fail(`onverwachte vraag: ${message}`)
                }
            },
            terraformApi: {
                askTerraform: options => askTerraform({ ...options, portFree: async () => true }),
                terraformSteps: options => ((given = options), [{ title: 'terraform' }])
            },
            execute: async steps => executed.push(...steps.map(step => step.title)),
            log: line => lines.push(line)
        })
        assert.equal(asked.indexOf(QUESTION), asked.indexOf('Wil je het project naar een repo pushen?') - 1)
        const expected = {
            docker: { target: 'docker', frontendPort: FRONTEND_PORT, backendPort: BACKEND_PORT },
            azure: { target: 'azure' },
            none: null
        }[answer]
        assert.deepEqual(result.terraform, expected)
        if (answer !== 'none') {
            assert.equal(executed.at(-1), 'terraform')
            assert.equal(given.frontend, 'html')
            assert.equal(given.backend, null)
            assert.equal(given.database, null)
            assert.equal(given.frontendAnswers.styling, 'css')
            assert.equal(given.target, answer)
            assert.deepEqual(given.ports, expected)
            assert.ok(lines.some(line => line.includes('terraform apply')))
            // Een cloud: eerst aanmelden en terraform.tfvars aanvullen
            if (answer === 'azure') {
                assert.ok(lines.some(line => line.includes('Terraform (Azure) in ./terraform')))
                assert.ok(lines.some(line => line.includes('az login')))
            }
        } else {
            assert.ok(!executed.includes('terraform'))
            assert.equal(given, undefined)
        }
    }
})
