import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { freePort, isPortFree } from './databases/postgres.js'
import { writeFiles } from './files.js'
import { aws, azure, google } from './terraform-clouds.js'
import {
    appUser,
    BACKEND_INTERNAL,
    DIR,
    dockerfiles,
    frontendInternalPort,
    projectName,
    sourceHash,
    tfvarsFiles
} from './terraform-shared.js'

export {
    DIR,
    DOCKERIGNORE,
    backendDockerfile,
    frontendInternalPort,
    htmlDockerfile,
    nextDockerfile,
    projectName
} from './terraform-shared.js'

/**
 * Terraform. In de wizard één vraag ("Wil je een Terraform-script?"): bij ja een map ./terraform voor Docker, die de
 * CLI vanzelf aanvult met wat je koos: het skelet (provider, netwerk, variabelen) en per onderdeel (frontend, backend,
 * database) een image en een container, met een Dockerfile in de map van dat onderdeel.
 * Met `projectx terraform <doel>` zet je dezelfde map om naar een ander doel: Docker, Google Cloud of AWS
 * (zie terraform-command.js en terraform-clouds.js).
 */

/**
 * Vanaf deze poorten zoekt de CLI vrije poorten op de Docker-host (8080 is vaak al bezet, bv. door een webserver).
 * Nooit 3000/3001, zodat ze niet botsen met `npm run dev`.
 */
export const FRONTEND_PORT = 8080
export const BACKEND_PORT = 8081
const DEFAULT_PORTS = { frontendPort: FRONTEND_PORT, backendPort: BACKEND_PORT }

/** De eerste vrije poorten vanaf 8080 voor de frontend en de backend (nooit dezelfde). */
export async function freePorts(portFree = isPortFree) {
    const frontendPort = await freePort(portFree, FRONTEND_PORT)
    const backendPort = await freePort(async port => port !== frontendPort && (await portFree(port)), frontendPort + 1)
    return { frontendPort, backendPort }
}

export const TERRAFORM_QUESTION = 'Waar wil je deployen (Terraform)?'
export const NO_TERRAFORM = 'none'

/**
 * De vraag in de wizard: waar deployen (Docker, Google Cloud, AWS, Azure) of niet. Geeft null (niet), of het doel;
 * bij Docker ook de vrije poorten voor de frontend en de backend op deze pc.
 */
export async function askTerraform({ prompts, portFree = isPortFree }) {
    const target = await prompts.select({
        message: TERRAFORM_QUESTION,
        choices: [
            ...Object.values(TARGETS).map(item => ({
                name: item.id === 'docker' ? 'Docker (lokaal, in containers)' : item.label,
                value: item.id,
                description: item.description
            })),
            {
                name: 'Geen Terraform (lokaal met npm run dev)',
                value: NO_TERRAFORM,
                description: 'geen map terraform/; later kan het nog met projectx terraform'
            }
        ]
    })
    if (!TARGETS[target]) return null
    return { target, ...(target === 'docker' ? await freePorts(portFree) : {}) }
}

export const VERSIONS_TF = `terraform {
  required_version = ">= 1.6"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.7"
    }
  }
}

# Leeg: de Docker op deze pc. Een server: docker_host = "ssh://gebruiker@server" in terraform.tfvars.
provider "docker" {
  host = var.docker_host != "" ? var.docker_host : null
}
`

export const variablesTf = ({ frontend, backend, database, ports = DEFAULT_PORTS }) =>
    [
        `variable "docker_host" {
  description = "De Docker-host: leeg voor deze pc, of bv. ssh://gebruiker@server"
  type        = string
  default     = ""
}

variable "project" {
  description = "De naam van het project: zo heten de containers, de images en het netwerk"
  type        = string
}
`,
        frontend &&
            `variable "frontend_port" {
  description = "De poort van de frontend op de Docker-host"
  type        = number
  default     = ${ports.frontendPort}
}
`,
        backend &&
            `variable "backend_port" {
  description = "De poort van de backend op de Docker-host"
  type        = number
  default     = ${ports.backendPort}
}

variable "frontend_url" {
  description = "Het adres van de frontend, zoals de browser het ziet (voor CORS in de backend)"
  type        = string
  default     = "http://localhost:${ports.frontendPort}"
}

variable "api_url" {
  description = "Het adres van de backend, zoals de browser het ziet"
  type        = string
  default     = "http://localhost:${ports.backendPort}"
}
`,
        database &&
            `variable "postgres_password" {
  description = "Het wachtwoord van de beheerder (postgres) in de container"
  type        = string
  sensitive   = true
}

variable "app_password" {
  description = "Het wachtwoord van de eigen gebruiker van de app (${appUser(database)})"
  type        = string
  sensitive   = true
}
`
    ]
        .filter(Boolean)
        .join('\n')

const postgresTf = database => `
# PostgreSQL in een container, met een volume. De eerste keer maakt het init-script de database ${database.name}
# en de eigen gebruiker ${appUser(database)} (geen beheerder), net als bij npm run dev.
resource "docker_image" "postgres" {
  name         = "postgres:18-alpine"
  keep_locally = true
}

resource "docker_volume" "postgres" {
  name = "\${var.project}-postgres"
}

resource "docker_container" "postgres" {
  name    = "\${var.project}-postgres"
  image   = docker_image.postgres.image_id
  restart = "unless-stopped"
  env     = ["POSTGRES_PASSWORD=\${var.postgres_password}"]

  networks_advanced {
    name = docker_network.app.name
  }

  volumes {
    volume_name    = docker_volume.postgres.name
    container_path = "/var/lib/postgresql"
  }

  upload {
    file    = "/docker-entrypoint-initdb.d/10-app.sql"
    content = <<-SQL
      CREATE ROLE ${appUser(database)} LOGIN${database.tenants ? ' CREATEDB' : ''} PASSWORD '\${var.app_password}';
      CREATE DATABASE ${database.name} OWNER ${appUser(database)};
    SQL
  }

  healthcheck {
    test     = ["CMD-SHELL", "pg_isready -U postgres"]
    interval = "2s"
    timeout  = "3s"
    retries  = 30
  }
  wait = true
}
`

/** Een nieuw image als er iets in src/ verandert: `terraform apply` bouwt dan opnieuw. */
const sourceTrigger = (dir, frontend) => `  triggers = {
    source = ${sourceHash(dir, frontend)}
  }`

const backendTf = ({ database }) => `
# De backend (./backend, met zijn Dockerfile)${database ? '. Hij migreert de database bij het starten' : ''}.
resource "docker_image" "backend" {
  name = "\${var.project}-backend"
  build {
    context = "\${path.module}/../backend"
  }
${sourceTrigger('backend')}
}

resource "docker_container" "backend" {
  name    = "\${var.project}-backend"
  image   = docker_image.backend.image_id
  restart = "unless-stopped"
  env = [
    "PORT=${BACKEND_INTERNAL}",
    "FRONTEND_URL=\${var.frontend_url}",${
        database
            ? `
    "DATABASE_URL=postgres://${appUser(database)}:\${var.app_password}@\${docker_container.postgres.name}:5432/${database.name}",`
            : ''
    }
  ]

  networks_advanced {
    name = docker_network.app.name
  }

  ports {
    internal = ${BACKEND_INTERNAL}
    external = var.backend_port
  }
}
`

const frontendTf = ({ frontend, backend }) => `
# De frontend (./frontend, met zijn Dockerfile)${backend ? '. Het adres van de backend gaat mee bij het bouwen' : ''}.
resource "docker_image" "frontend" {
  name = "\${var.project}-frontend"
  build {
    context = "\${path.module}/../frontend"${
        backend
            ? `
    build_args = {
      API_URL = var.api_url
    }`
            : ''
    }
  }
${sourceTrigger('frontend', frontend)}
}

resource "docker_container" "frontend" {
  name    = "\${var.project}-frontend"
  image   = docker_image.frontend.image_id
  restart = "unless-stopped"

  networks_advanced {
    name = docker_network.app.name
  }

  ports {
    internal = ${frontendInternalPort(frontend)}
    external = var.frontend_port
  }
}
`

/** main.tf: het netwerk (het skelet), en per gekozen onderdeel zijn image en container. */
export const mainTf = ({ frontend, backend, database }) =>
    `# Aangemaakt door de ProjectX CLI. Alles draait in Docker, in één netwerk.

resource "docker_network" "app" {
  name = var.project
}
${database ? postgresTf(database) : ''}${backend ? backendTf({ database }) : ''}${frontend ? frontendTf({ frontend, backend }) : ''}`

export const outputsTf = ({ frontend, backend }) =>
    [
        frontend &&
            `output "frontend_url" {
  description = "De frontend"
  value       = "http://localhost:\${var.frontend_port}"
}
`,
        backend &&
            `output "backend_url" {
  description = "De backend (gezond? /api/health)"
  value       = "http://localhost:\${var.backend_port}"
}
`
    ]
        .filter(Boolean)
        .join('\n') || '# Nog niets om te tonen: de CLI vult dit aan zodra er een onderdeel is.\n'

export const README = `# Terraform (Docker)

Aangemaakt door de ProjectX CLI, met wat je koos: elk onderdeel (frontend, backend, database) draait in een eigen
container, in één Docker-netwerk.

\`\`\`
cd terraform
terraform init
terraform apply
\`\`\`

- \`terraform.tfvars\` heeft de waarden en de wachtwoorden van de database; het staat niet in git.
- Een server in plaats van deze pc: zet \`docker_host = "ssh://gebruiker@server"\` in \`terraform.tfvars\`.
- Online: zet \`frontend_url\` en \`api_url\` op de echte adressen.
- Na een wijziging in de code bouwt \`terraform apply\` de images opnieuw.
- Alles weer weg: \`terraform destroy\` (ook het volume met de database).
- Naar de cloud: \`projectx terraform google\`, \`aws\` of \`azure\` in de projectmap.
`

/** Docker als doel: deze pc, of een server via SSH. */
export const docker = {
    id: 'docker',
    label: 'Docker',
    description: 'deze pc, of een server via SSH',
    files: ({ project, frontend, frontendAnswers, backend, database, ports = DEFAULT_PORTS, keep = {} }) => {
        const parts = { frontend, backend, database, ports }
        return {
            [`${DIR}/versions.tf`]: VERSIONS_TF,
            [`${DIR}/variables.tf`]: variablesTf(parts),
            [`${DIR}/main.tf`]: mainTf(parts),
            [`${DIR}/outputs.tf`]: outputsTf(parts),
            [`${DIR}/README.md`]: README,
            ...tfvarsFiles({
                comment: 'Een server in plaats van deze pc: docker_host = "ssh://gebruiker@server"',
                keep,
                fields: [
                    { key: 'project', value: project, example: project },
                    { key: 'docker_host', example: '' },
                    ...(database
                        ? [
                              { key: 'postgres_password', secret: true },
                              { key: 'app_password', secret: true }
                          ]
                        : [])
                ]
            }),
            ...dockerfiles({
                frontend,
                frontendAnswers,
                backend,
                database,
                apiUrl: `http://localhost:${ports.backendPort}`
            })
        }
    },
    next: ({ ports = DEFAULT_PORTS, backend }) => [
        `De frontend komt op http://localhost:${ports.frontendPort}${backend ? `, de backend op http://localhost:${ports.backendPort}` : ''}`
    ]
}

/** De doelen, in de volgorde van het keuzemenu. */
export const TARGETS = { [docker.id]: docker, [google.id]: google, [aws.id]: aws, [azure.id]: azure }

/**
 * De bestanden van Terraform voor een doel (standaard Docker), en de Dockerfiles in de mappen van de onderdelen.
 * frontend/backend: de id ('nextjs', 'html', 'nestjs', 'express') of null; database: de antwoorden of null.
 * keep: de waarden uit een bestaande terraform.tfvars (die blijven).
 */
export function terraformFiles({
    projectDir,
    target = 'docker',
    frontend = null,
    frontendAnswers = {},
    backend = null,
    database = null,
    ports = DEFAULT_PORTS,
    keep = {}
}) {
    return TARGETS[target].files({
        project: projectName(projectDir),
        frontend,
        frontendAnswers,
        backend,
        database,
        ports,
        keep
    })
}

/** Wat git van Terraform nooit mag meenemen: de status, de providers en de echte waarden. */
export const GITIGNORE = `
# Terraform
terraform/.terraform/
terraform/*.tfstate
terraform/*.tfstate.*
terraform/terraform.tfvars
`

/** Vult de .gitignore in de projectmap aan (één keer). */
export function ignoreTerraform(projectDir) {
    const ignore = path.join(projectDir, '.gitignore')
    if (!existsSync(ignore) || !readFileSync(ignore, 'utf8').includes('terraform/.terraform/')) appendFileSync(ignore, GITIGNORE)
}

/** De stap in de wizard: de bestanden voor het gekozen doel schrijven en de .gitignore aanvullen. */
export const terraformSteps = ({ projectDir, target = 'docker', frontend, frontendAnswers, backend, database, ports }) => [
    {
        seconds: 1,
        title: `Terraform (${TARGETS[target].label}) klaarzetten in ./terraform`,
        run: async () => {
            await writeFiles(
                projectDir,
                terraformFiles({ projectDir, target, frontend, frontendAnswers, backend, database, ports })
            )
            ignoreTerraform(projectDir)
        }
    }
]

/** De regel in de samenvatting van de wizard. */
export const terraformSummary = (
    { target = 'docker', frontendPort = FRONTEND_PORT, backendPort = BACKEND_PORT } = {},
    { backend = true } = {}
) =>
    target === 'docker'
        ? [
              `Terraform (Docker) in ./terraform: cd terraform, terraform init, terraform apply (frontend op poort ${frontendPort}${backend ? `, backend op ${backendPort}` : ''})`
          ]
        : [`Terraform (${TARGETS[target].label}) in ./terraform (vul eerst terraform/terraform.tfvars aan, zie README.md)`]

/** Wat je daarna nog moet doen (in de lijst "Starten"). */
export const terraformNext = ({ target = 'docker' } = {}, { backend = true } = {}) => [
    ...(target === 'docker' ? [] : TARGETS[target].next({ backend })),
    'cd terraform',
    'terraform init',
    'terraform apply'
]
