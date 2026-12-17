import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { run } from './runner.js'
import { DEV_BRANCH, TICKET_LABELS } from './tickets.js'

/**
 * Het project naar GitHub pushen (met de GitHub CLI, `gh`). Drie vragen, in deze volgorde:
 * 1. vóór de installatie: naar waar pushen? (nu enkel GitHub, of niet pushen)
 * 2. vóór de installatie: hoe heet de repo? (zelf invullen; de map als voorstel)
 * 3. na de installatie: nu pushen, ja of nee? Pas dan gebeurt er iets op GitHub.
 * De repo wordt privé aangemaakt onder je eigen account, met de hele projectmap (frontend en backend samen).
 */

export const NO_PUSH = 'none'
export const TARGETS = { github: { id: 'github', label: 'GitHub', description: 'een nieuwe privérepo op je account' } }

/** Toegelaten in een reponaam op GitHub: letters, cijfers, punt, koppelteken en underscore. */
export const REPO_NAME = /^[A-Za-z0-9._-]{1,100}$/

/** Een voorstel uit de mapnaam: spaties en vreemde tekens worden koppeltekens. */
export const suggestName = projectDir =>
    path
        .basename(path.resolve(projectDir))
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'mijn-project'

/** Wat git nooit mag meenemen (ook als een onderdeel zelf geen .gitignore heeft). */
export const ROOT_GITIGNORE = `# ProjectX CLI: wat niet in git hoort
node_modules/
.env
.env*.local
dist/
.next/
coverage/
playwright-report/
test-results/
*.tsbuildinfo
`

/** Is `gh` er, en ben je ingelogd? Geeft je GitHub-naam terug, of een fout met wat je moet doen. */
export async function githubAccount({ exec = run } = {}) {
    try {
        await exec('gh', ['--version'])
    } catch {
        throw new Error('de GitHub CLI (gh) staat niet op je pc: installeer hem via https://cli.github.com')
    }
    try {
        return (await exec('gh', ['api', 'user', '--jq', '.login'])).trim()
    } catch {
        throw new Error('je bent niet ingelogd bij GitHub: voer `gh auth login` uit en probeer opnieuw')
    }
}

/** Bestaat de repo al op je account? */
export async function repoExists(fullName, { exec = run } = {}) {
    try {
        await exec('gh', ['repo', 'view', fullName, '--json', 'name'])
        return true
    } catch {
        return false
    }
}

/**
 * De vragen vóór de installatie. Geeft `null` (niet pushen) of `{ target, owner, name }`.
 * Lukt gh niet (niet geïnstalleerd, niet ingelogd), dan zeggen we dat en gaat de installatie gewoon door zonder push.
 */
export async function askPush({ projectDir, prompts, exec = run, log = console.log }) {
    const choice = await prompts.select({
        message: 'Wil je het project naar een repo pushen?',
        choices: [
            ...Object.values(TARGETS).map(target => ({ name: target.label, value: target.id, description: target.description })),
            { name: 'Niet pushen', value: NO_PUSH, description: 'alleen op je pc' }
        ]
    })
    if (choice === NO_PUSH) return null

    let owner
    try {
        owner = await githubAccount({ exec })
    } catch (error) {
        log(`GitHub: ${error.message}. Het project wordt niet gepusht.`)
        return null
    }
    const name = (
        await prompts.input({
            message: 'Hoe wil je de repo noemen?',
            default: suggestName(projectDir),
            validate: async value => {
                const name = value.trim()
                if (!REPO_NAME.test(name)) return 'Alleen letters, cijfers, punt, koppelteken en underscore (geen spaties).'
                if (await repoExists(`${owner}/${name}`, { exec })) return `${owner}/${name} bestaat al op GitHub: kies een andere naam.`
                return true
            }
        })
    ).trim()
    return { target: choice, owner, name }
}

/** De stappen van de push: git klaarzetten, de eerste commit, de repo aanmaken en pushen. */
export function pushSteps({ projectDir, push, exec = run }) {
    const git = (...args) => exec('git', args, { cwd: projectDir })
    return [
        {
            seconds: 3,
            title: 'Git klaarzetten en de eerste commit',
            run: async () => {
                if (!existsSync(path.join(projectDir, '.git'))) await git('init', '-b', 'main')
                const ignore = path.join(projectDir, '.gitignore')
                const current = existsSync(ignore) ? readFileSync(ignore, 'utf8') : ''
                if (!current.includes('node_modules')) writeFileSync(ignore, `${current}${current ? '\n' : ''}${ROOT_GITIGNORE}`)
                await git('add', '-A')
                await git('commit', '-m', 'Eerste versie (ProjectX CLI)')
            }
        },
        {
            seconds: 8,
            title: `Repo ${push.owner}/${push.name} aanmaken op GitHub en pushen`,
            run: () =>
                exec('gh', ['repo', 'create', push.name, '--private', '--source', '.', '--remote', 'origin', '--push'], {
                    cwd: projectDir
                })
        },
        {
            seconds: 4,
            title: `Werken met tickets: branch ${DEV_BRANCH} (standaard) en de labels functie en fout`,
            run: async () => {
                const repo = `${push.owner}/${push.name}`
                await git('push', 'origin', `HEAD:refs/heads/${DEV_BRANCH}`)
                await exec('gh', ['api', '-X', 'PATCH', `repos/${repo}`, '-f', `default_branch=${DEV_BRANCH}`], { cwd: projectDir })
                for (const label of TICKET_LABELS)
                    await exec('gh', ['label', 'create', label.name, '--repo', repo, '--color', label.color, '--description', label.description, '--force'], {
                        cwd: projectDir
                    })
            }
        }
    ]
}

/** Het adres van de repo op GitHub. */
export const repoUrl = push => `https://github.com/${push.owner}/${push.name}`
