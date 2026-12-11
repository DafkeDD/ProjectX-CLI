import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { freePort, isPortFree } from './databases/postgres.js'
import { writeFiles } from './files.js'

/**
 * Terraform met de Docker-provider. Eén vraag ("Wil je een Terraform-script?"), en bij ja een map ./terraform die de CLI
 * vanzelf aanvult met wat je koos: het skelet (provider, netwerk, variabelen) en per onderdeel (frontend, backend,
 * database) een image en een container, met een Dockerfile in de map van dat onderdeel.
 * `terraform init` en `terraform apply` in ./terraform zetten alles op een Docker-host: deze pc, of een server via
 * `docker_host = "ssh://gebruiker@server"`.
 */

export const DIR = 'terraform'
/**
 * Vanaf deze poorten zoekt de CLI vrije poorten op de Docker-host (8080 is vaak al bezet, bv. door een webserver).
 * Nooit 3000/3001, zodat ze niet botsen met `npm run dev`.
 */
export const FRONTEND_PORT = 8080
export const BACKEND_PORT = 8081
const DEFAULT_PORTS = { frontendPort: FRONTEND_PORT, backendPort: BACKEND_PORT }
/** De poort van de backend in zijn container (zoals bij `npm run dev`). */
const BACKEND_INTERNAL = 3001

const password = () => randomBytes(24).toString('base64url')

/** De vraag. Geeft null (nee), of bij ja de vrije poorten voor de frontend en de backend op deze pc. */
export async function askTerraform({ prompts, portFree = isPortFree }) {
    const choice = await prompts.select({
        message: 'Wil je een Terraform-script (Docker) aanmaken?',
        choices: [
            { name: 'Ja', value: 'yes', description: 'een map terraform/ met alles wat je koos, voor Docker' },
            { name: 'Nee', value: 'no', description: 'geen Terraform' }
        ]
    })
    if (choice !== 'yes') return null
    const frontendPort = await freePort(portFree, FRONTEND_PORT)
    const backendPort = await freePort(async port => port !== frontendPort && (await portFree(port)), frontendPort + 1)
    return { frontendPort, backendPort }
}

/** Een naam voor Docker (containers, images, netwerk): kleine letters, cijfers en koppeltekens. */
export const projectName = projectDir =>
    path
        .basename(path.resolve(projectDir))
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'projectx'

/** De poort van de frontend in zijn container: Next.js op 3000, HTML via nginx op 80. */
export const frontendInternalPort = frontend => (frontend === 'html' ? 80 : 3000)

export const VERSIONS_TF = `terraform {
  required_version = ">= 1.6"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 3.0"
    }
  }
}

# Leeg: de Docker op deze pc. Een server: docker_host = "ssh://gebruiker@server" in terraform.tfvars.
provider "docker" {
  host = var.docker_host
}
`

export const variablesTf = ({ frontend, backend, database, ports = DEFAULT_PORTS }) =>
    [
        `variable "docker_host" {
  description = "De Docker-host: leeg voor deze pc, of bv. ssh://gebruiker@server"
  type        = string
  default     = null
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
  description = "Het wachtwoord van de eigen gebruiker van de app (${database.name}_app)"
  type        = string
  sensitive   = true
}
`
    ]
        .filter(Boolean)
        .join('\n')

const postgresTf = ({ name }) => `
# PostgreSQL in een container, met een volume. De eerste keer maakt het init-script de database ${name}
# en de eigen gebruiker ${name}_app (geen beheerder), net als bij npm run dev.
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
      CREATE ROLE ${name}_app LOGIN PASSWORD '\${var.app_password}';
      CREATE DATABASE ${name} OWNER ${name}_app;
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
const sourceTrigger = dir =>
    `  triggers = {
    source = sha1(join("", [for file in sort(fileset("\${path.module}/../${dir}/src", "**")) : filesha1("\${path.module}/../${dir}/src/\${file}")]))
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
    "DATABASE_URL=postgres://${database.name}_app:\${var.app_password}@\${docker_container.postgres.name}:5432/${database.name}",`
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
${frontend === 'html' ? '' : sourceTrigger('frontend') + '\n'}}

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

/** terraform.tfvars: de echte waarden (niet in git), met nieuwe wachtwoorden. */
/** Zoals `terraform fmt` het wil: de = onder elkaar. */
const assignments = values => {
    const width = Math.max(...values.map(([key]) => key.length))
    return values.map(([key, value]) => `${key.padEnd(width)} = "${value}"\n`).join('')
}

export const tfvars = ({ project, database }) =>
    `# Niet in git (.gitignore). Een server in plaats van deze pc: docker_host = "ssh://gebruiker@server"
${assignments([['project', project], ...(database ? [['postgres_password', password()], ['app_password', password()]] : [])])}`

/** Het voorbeeld (wel in git), zonder echte wachtwoorden. */
export const tfvarsExample = ({ project, database }) =>
    `# Kopieer naar terraform.tfvars en vul aan.
# docker_host = "ssh://gebruiker@server"
${assignments([['project', project], ...(database ? [['postgres_password', 'WACHTWOORD'], ['app_password', 'WACHTWOORD']] : [])])}`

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
`

/** Wat Docker niet mee moet nemen bij het bouwen. */
export const DOCKERIGNORE = `node_modules
.next
dist
.env
.env*.local
e2e
playwright-report
test-results
Dockerfile
.dockerignore
`

/** Next.js: bouwen met het adres van de backend, dan `next start` op 3000. */
export const nextDockerfile = ({ backend, ports = DEFAULT_PORTS }) => `FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
${backend ? `ARG API_URL=http://localhost:${ports.backendPort}\nENV NEXT_PUBLIC_API_URL=$API_URL\n` : ''}ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 3000
CMD ["npm", "start", "--", "-p", "3000"]
`

/** HTML: nginx (met Tailwind eerst bouwen). Met een backend wordt zijn adres in js/main.js gezet. */
export const htmlDockerfile = ({ styling, backend, ports = DEFAULT_PORTS }) =>
    `${
        styling === 'tailwind'
            ? `FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && rm -rf node_modules

`
            : ''
    }FROM nginx:alpine
COPY ${styling === 'tailwind' ? '--from=build /app' : '.'} /usr/share/nginx/html/
${
    backend
        ? `ARG API_URL=http://localhost:${ports.backendPort}
RUN sed -i "s#http://localhost:${BACKEND_INTERNAL}#$API_URL#g" /usr/share/nginx/html/js/main.js
`
        : ''
}EXPOSE 80
`

/** De backend: alles installeren (de migraties draaien met tsx), bouwen, en starten (eerst migreren). */
export const backendDockerfile = ({ backend, database }) => `FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=${BACKEND_INTERNAL}
EXPOSE ${BACKEND_INTERNAL}
CMD ["sh", "-c", "${database ? 'npm run db:migrate && ' : ''}${backend === 'nestjs' ? 'node dist/main' : 'node dist/server.js'}"]
`

/**
 * De bestanden van Terraform, en de Dockerfiles in de mappen van de onderdelen.
 * frontend/backend: de id ('nextjs', 'html', 'nestjs', 'express') of null; database: de antwoorden of null.
 */
export function terraformFiles({
    projectDir,
    frontend = null,
    frontendAnswers = {},
    backend = null,
    database = null,
    ports = DEFAULT_PORTS
}) {
    const project = projectName(projectDir)
    const parts = { frontend, backend, database, ports }
    const files = {
        [`${DIR}/versions.tf`]: VERSIONS_TF,
        [`${DIR}/variables.tf`]: variablesTf(parts),
        [`${DIR}/main.tf`]: mainTf(parts),
        [`${DIR}/outputs.tf`]: outputsTf(parts),
        [`${DIR}/terraform.tfvars`]: tfvars({ project, database }),
        [`${DIR}/terraform.tfvars.example`]: tfvarsExample({ project, database }),
        [`${DIR}/README.md`]: README
    }
    if (frontend) {
        files['frontend/Dockerfile'] =
            frontend === 'html'
                ? htmlDockerfile({ styling: frontendAnswers.styling, backend, ports })
                : nextDockerfile({ backend, ports })
        files['frontend/.dockerignore'] = DOCKERIGNORE
    }
    if (backend) {
        files['backend/Dockerfile'] = backendDockerfile({ backend, database })
        files['backend/.dockerignore'] = DOCKERIGNORE
    }
    return files
}

/** Wat git van Terraform nooit mag meenemen: de status, de providers en de echte waarden. */
export const GITIGNORE = `
# Terraform
terraform/.terraform/
terraform/*.tfstate
terraform/*.tfstate.*
terraform/terraform.tfvars
`

/** De stap: de bestanden schrijven en de .gitignore in de projectmap aanvullen. */
export const terraformSteps = ({ projectDir, frontend, frontendAnswers, backend, database, ports }) => [
    {
        seconds: 1,
        title: 'Terraform (Docker) klaarzetten in ./terraform',
        run: async () => {
            await writeFiles(projectDir, terraformFiles({ projectDir, frontend, frontendAnswers, backend, database, ports }))
            const ignore = path.join(projectDir, '.gitignore')
            if (!existsSync(ignore) || !readFileSync(ignore, 'utf8').includes('terraform/.terraform/'))
                appendFileSync(ignore, GITIGNORE)
        }
    }
]

export const terraformSummary = ({ frontendPort, backendPort } = DEFAULT_PORTS, { backend = true } = {}) => [
    `Terraform (Docker) in ./terraform: cd terraform, terraform init, terraform apply (frontend op poort ${frontendPort}${backend ? `, backend op ${backendPort}` : ''})`
]
