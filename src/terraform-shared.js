import { randomBytes } from 'node:crypto'
import path from 'node:path'

/**
 * Wat alle Terraform-doelen (Docker, Google Cloud, AWS) delen: de naam, de wachtwoorden, de Dockerfiles en de
 * opmaak van terraform.tfvars. De doelen zelf staan in terraform.js (Docker) en terraform-clouds.js.
 */

export const DIR = 'terraform'
/** De poort van de backend in zijn container (zoals bij `npm run dev`). */
export const BACKEND_INTERNAL = 3001
/** Het standaardadres van de backend in de HTML (js/main.js), dat bij het bouwen vervangen wordt. */
const DEV_API_URL = `http://localhost:${BACKEND_INTERNAL}`

export const newPassword = () => randomBytes(24).toString('base64url')

/** Een naam voor containers, images en diensten: kleine letters, cijfers en koppeltekens, begint met een letter. */
export const projectName = projectDir => {
    const name = path
        .basename(path.resolve(projectDir))
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
    if (!name) return 'projectx'
    return /^[a-z]/.test(name) ? name : `app-${name}`
}

/** De poort van de frontend in zijn container: Next.js op 3000, HTML via nginx op 80. */
export const frontendInternalPort = frontend => (frontend === 'html' ? 80 : 3000)

/** Zoals `terraform fmt` het wil: de = onder elkaar. */
export const assignments = values => {
    const width = Math.max(...values.map(([key]) => key.length))
    return values.map(([key, value]) => `${key.padEnd(width)} = "${value}"\n`).join('')
}

/** Welke bestanden de code van een onderdeel zijn: bij HTML de pagina's, css, js en src; anders src/. */
export const sourceFiles = (dir, frontend) =>
    frontend === 'html'
        ? { root: dir, patterns: ['*.html', 'css/**', 'js/**', 'src/**'] }
        : { root: `${dir}/src`, patterns: ['**'] }

/**
 * De hash van de code: verandert ze, dan bouwt `terraform apply` een nieuw image. Meerdere patronen via setunion
 * (fileset kent geen {a,b}).
 */
export const sourceHash = (dir, frontend) => {
    const { root, patterns } = sourceFiles(dir, frontend)
    const sets = patterns.map(pattern => `fileset("\${path.module}/../${root}", "${pattern}")`)
    const files = sets.length === 1 ? sets[0] : `setunion(${sets.join(', ')})`
    return `sha1(join("", [for file in sort(${files}) : filesha1("\${path.module}/../${root}/\${file}")]))`
}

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
export const nextDockerfile = ({ backend, apiUrl = DEV_API_URL }) => `FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
${backend ? `ARG API_URL=${apiUrl}\nENV NEXT_PUBLIC_API_URL=$API_URL\n` : ''}ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
EXPOSE 3000
CMD ["npm", "start", "--", "-p", "3000"]
`

/** HTML: nginx (met Tailwind eerst bouwen). Met een backend wordt zijn adres in js/main.js gezet. */
export const htmlDockerfile = ({ styling, backend, apiUrl = DEV_API_URL }) =>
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
        ? `ARG API_URL=${apiUrl}
RUN sed -i "s#${DEV_API_URL}#$API_URL#g" /usr/share/nginx/html/js/main.js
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

/** De Dockerfiles in de mappen van de onderdelen (voor elk doel dezelfde). */
export function dockerfiles({ frontend, frontendAnswers = {}, backend, database, apiUrl }) {
    const files = {}
    if (frontend) {
        files['frontend/Dockerfile'] =
            frontend === 'html'
                ? htmlDockerfile({ styling: frontendAnswers.styling, backend, apiUrl })
                : nextDockerfile({ backend, apiUrl })
        files['frontend/.dockerignore'] = DOCKERIGNORE
    }
    if (backend) {
        files['backend/Dockerfile'] = backendDockerfile({ backend, database })
        files['backend/.dockerignore'] = DOCKERIGNORE
    }
    return files
}

/** Het kopje boven de waarden van een ander doel (als commentaar, zodat Terraform ze niet ziet). */
export const KEPT_HEADER = '# Bewaard van een ander doel (komt terug als je terugwisselt):'

/**
 * terraform.tfvars en het voorbeeld. `fields`: [{ key, value?, example, secret? }]. Bestaande waarden (`keep`) gaan voor:
 * wie van doel wisselt, houdt zijn project, wachtwoorden en instellingen. Een geheim zonder waarde krijgt een nieuw.
 * Waarden die dit doel niet kent (bv. gcp_project bij AWS), blijven als commentaar onderaan staan.
 */
export function tfvarsFiles({ fields, keep = {}, comment }) {
    const real = fields.map(({ key, value, example, secret }) => [
        key,
        keep[key] ?? value ?? (secret ? newPassword() : example)
    ])
    const known = new Set(fields.map(field => field.key))
    const others = Object.entries(keep).filter(([key]) => !known.has(key))
    const kept = others.length
        ? `\n${KEPT_HEADER}\n${others.map(([key, value]) => `# ${key} = "${value}"\n`).join('')}`
        : ''
    const sample = fields.map(({ key, example, secret }) => [key, secret ? 'WACHTWOORD' : example])
    return {
        [`${DIR}/terraform.tfvars`]: `# Niet in git (.gitignore). ${comment}\n${assignments(real)}${kept}`,
        [`${DIR}/terraform.tfvars.example`]: `# Kopieer naar terraform.tfvars en vul aan. ${comment}\n${assignments(sample)}`
    }
}

const ASSIGNMENT = /^\s*([A-Za-z_][\w-]*)\s*=\s*"([^"\n]*)"\s*$/gm
const KEPT = /^#\s([A-Za-z_][\w-]*) = "([^"\n]*)"\s*$/gm

/** Leest de waarden uit een bestaande terraform.tfvars (`naam = "waarde"`), ook die van een ander doel (commentaar). */
export function parseTfvars(text) {
    const at = text.indexOf(KEPT_HEADER)
    const kept = at >= 0 ? [...text.slice(at).matchAll(KEPT)] : []
    const real = [...text.matchAll(ASSIGNMENT)]
    return Object.fromEntries([...kept, ...real].map(([, key, value]) => [key, value]))
}

/** De eigen gebruiker van de app in de database. */
export const appUser = database => `${database.name}_app`
