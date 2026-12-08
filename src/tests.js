import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { addScripts, writeFiles } from './files.js'

/**
 * Elke knop heeft een test, verplicht in elk project van de CLI (Next.js en HTML). De frontend krijgt:
 * - TESTS.md: de regel (voor mensen en voor Claude);
 * - .claude/skills/projectx-tests: Claude leest de regel vóór elke wijziging aan het scherm;
 * - scripts/check-tests.mjs en npm run check:tests: faalt als iets dat je kan aanklikken of invullen geen
 *   data-testid heeft, of als een data-testid in geen enkele Playwright-test staat;
 * - in het project een Stop-hook voor Claude Code: Claude stopt niet zolang check:tests faalt.
 */
export const TESTS_SCRIPT = 'scripts/check-tests.mjs'
export const TESTS_COMMAND = 'node scripts/check-tests.mjs'
const SOURCE = new URL('./tests/check-tests.mjs', import.meta.url)

export const TESTS_MD = `# Elke knop heeft een test

Alles wat je in de app kan aanklikken of invullen heeft een Playwright-test in \`e2e/\`. Dit is geen voorstel maar een
regel. \`npm run check:tests\` controleert het en faalt bij een ontbrekende test; Claude Code stopt niet zolang het
faalt.

## De regels

1. **Een data-testid op alles wat je kan gebruiken.** Elke knop, link, veld, keuze, menu-item, tab en elk element met
   een \`onClick\` krijgt een \`data-testid\` die zegt wat het is (\`data-testid='invoice-save'\`). In een lijst: een
   vast begin met het id erachter (\`data-testid={'invoice-' + invoice.id}\`). Een element met \`asChild\` geeft zijn
   testid door aan zijn kind.
2. **Elke data-testid staat in een test.** Klik het aan of vul het in met \`page.getByTestId('…')\` in een test in
   \`e2e/\`, en kijk na wat er gebeurt: de pagina die opent, de melding, wat er bewaard is. Alleen kijken of het er
   staat is geen test.
3. **Ook de foutgevallen.** Een verkeerde invoer, een lege lijst, een fout van de backend (\`page.route\` bootst de
   backend na als dat nodig is).
4. **Desktop en gsm.** De tests draaien op beide (\`npm run test:e2e\`); een knop die alleen op een gsm bestaat, test
   je op een gsm.
5. **Een nieuwe functie is pas klaar** als \`npm run check:tests\` en \`npm run test:e2e\` slagen.

## Uitzonderingen

Kan het echt niet getest worden, zet dan \`test-ok: <waarom>\` in een commentaar in het element. Gebruik dat zelden:
elke uitzondering is een knop die stuk kan gaan zonder dat iemand het merkt.

## Controleren

\`\`\`bash
npm run check:tests   # bestaat er voor alles een test?
npm run test:e2e      # slagen ze?
\`\`\`

\`check:tests\` kijkt of er een test bestaat, niet of hij slaagt: dat doet \`npm run test:e2e\`. De componenten in
\`src/components/ui\` (ProjectX UI) worden niet gecontroleerd: die zijn al getest.
`

export const TESTS_SKILL_MD = `---
name: projectx-tests
description: Elke knop heeft een Playwright-test (verplicht). Laad dit vóór je een knop, link, veld, menu, formulier, pagina of functie toevoegt of verandert in ./frontend, en om na te gaan of een wijziging getest is.
---

Alles wat je in de app kan aanklikken of invullen heeft een Playwright-test. Voor je iets aan het scherm verandert:

1. Lees \`TESTS.md\` in ./frontend: de regels zijn verplicht, geen voorstel.
2. Geef elk nieuw element dat je kan gebruiken een \`data-testid\` die zegt wat het is.
3. Schrijf of breid een test uit in \`e2e/\`: klik het aan of vul het in (\`page.getByTestId('…')\`) en kijk het
   resultaat na, ook de foutgevallen, op desktop en gsm.
4. Voer \`npm run check:tests\` en \`npm run test:e2e\` uit in ./frontend. Een wijziging is pas klaar als beide
   slagen; de Stop-hook van het project laat je anders niet stoppen.
`

/** De Stop-hook van Claude Code: check:tests moet slagen. `frontend` is de map van de frontend vanuit het project. */
export const testsStopHook = (frontend = 'frontend') => ({
    matcher: '',
    hooks: [
        {
            type: 'command',
            command: `node "$CLAUDE_PROJECT_DIR/${frontend ? `${frontend}/` : ''}${TESTS_SCRIPT}" --hook`
        }
    ]
})

/** Voegt de Stop-hook toe aan een bestaande settings.json (of maakt er een), zonder iets anders te veranderen. */
export function withTestsStopHook(settings = {}, hook = testsStopHook()) {
    const command = hook.hooks[0].command
    const stop = settings.hooks?.Stop ?? []
    const present = stop.some(entry => entry.hooks?.some(item => item.command === command))
    return present ? settings : { ...settings, hooks: { ...settings.hooks, Stop: [...stop, hook] } }
}

async function readJson(file, fallback) {
    return existsSync(file) ? JSON.parse(await fs.readFile(file, 'utf8')) : fallback
}

/** Zet de Stop-hook in .claude/settings.json van het project (één keer). */
async function addStopHook(projectDir, hook) {
    const settingsFile = path.join(projectDir, '.claude', 'settings.json')
    await fs.mkdir(path.dirname(settingsFile), { recursive: true })
    await fs.writeFile(
        settingsFile,
        JSON.stringify(withTestsStopHook(await readJson(settingsFile, {}), hook), null, 2) + '\n'
    )
}

/**
 * Eén commando voor alles: npm test in de hoofdmap draait scripts/test-all.mjs (check:api, build en de tests van de
 * backend, dan check:tests, check:design en de Playwright-tests van de frontend) en zegt op het einde wat slaagde.
 */
export const TEST_ALL_SCRIPT = 'scripts/test-all.mjs'
export const TEST_ALL_COMMAND = 'node scripts/test-all.mjs'
const TEST_ALL_SOURCE = new URL('./tests/test-all.mjs', import.meta.url)

/** De hoofdmap krijgt scripts/test-all.mjs en een package.json met npm test (een bestaand test-script blijft). */
export async function writeTestAll(projectDir) {
    await writeFiles(projectDir, { [TEST_ALL_SCRIPT]: await fs.readFile(TEST_ALL_SOURCE, 'utf8') })
    const file = path.join(projectDir, 'package.json')
    const pkg = await readJson(file, {
        name: path.basename(projectDir).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'project',
        private: true
    })
    pkg.scripts = { test: TEST_ALL_COMMAND, ...(pkg.scripts ?? {}) }
    await fs.writeFile(file, JSON.stringify(pkg, null, 4) + '\n')
}

const relativeDir = (projectDir, root) => path.relative(projectDir, root).replaceAll('\\', '/')

/** De regel, de skill, het script, npm run check:tests en de hook. root = ./frontend, projectDir = het project. */
export async function writeTestsRule({ root, projectDir = path.dirname(root) }) {
    await writeFiles(root, {
        'TESTS.md': TESTS_MD,
        '.claude/skills/projectx-tests/SKILL.md': TESTS_SKILL_MD,
        [TESTS_SCRIPT]: await fs.readFile(SOURCE, 'utf8')
    })
    await addScripts(root, { 'check:tests': TESTS_COMMAND })
    await addStopHook(projectDir, testsStopHook(relativeDir(projectDir, root)))
    await writeTestAll(projectDir)
}

/**
 * Elk endpoint heeft een test, verplicht in elke backend van de CLI (Express en NestJS). De backend krijgt:
 * - TESTS.md: de regel;
 * - .claude/skills/projectx-api-tests: Claude leest de regel vóór elke wijziging aan de API;
 * - scripts/check-api.mjs en npm run check:api: faalt als een route (methode + pad) in geen enkele test aangeroepen
 *   wordt;
 * - in het project een Stop-hook voor Claude Code: Claude stopt niet zolang check:api faalt.
 */
export const API_SCRIPT = 'scripts/check-api.mjs'
export const API_COMMAND = 'node scripts/check-api.mjs'
const API_SOURCE = new URL('./tests/check-api.mjs', import.meta.url)

export const API_TESTS_MD = `# Elk endpoint heeft een test

Elke route van de API (methode + pad) heeft een test die hem echt aanroept. Dit is geen voorstel maar een regel.
\`npm run check:api\` controleert het en faalt bij een route zonder test; Claude Code stopt niet zolang het faalt.

## De regels

1. **Elke route wordt aangeroepen in een test**, met dezelfde methode: \`request(app).post('/api/notes')\` (Express)
   of \`request(app.getHttpServer()).post('/api/notes')\` (NestJS), in \`test/\` of in een \`*.spec.ts\`/\`*.test.ts\`.
   Een pad met een parameter (\`/api/notes/:id\`) mag je aanroepen met een echte waarde
   (\`\`/api/notes/\${id}\`\`).
2. **Kijk het antwoord na**: de status en de inhoud, en wat er in de database veranderd is. Alleen aanroepen is geen
   test.
3. **Ook de foutgevallen**: zonder aanmelding (401), zonder rechten (403), verkeerde invoer (400), iets dat niet
   bestaat (404).
4. **Met de echte database** als de backend er een heeft: geen mocks voor de SQL.
5. **Een nieuw endpoint is pas klaar** als \`npm run check:api\` en \`npm test\` slagen.

## Uitzonderingen

Kan een route echt niet getest worden, zet dan \`test-ok: <waarom>\` in een commentaar op de regel van de route (of
de regel erboven). Gebruik dat zelden.

## Controleren

\`\`\`bash
npm run check:api   # heeft elk endpoint een test?
npm test            # slagen ze?
\`\`\`

\`check:api\` kijkt of er een test bestaat, niet of hij slaagt: dat doet \`npm test\`.
`

export const API_TESTS_SKILL_MD = `---
name: projectx-api-tests
description: Elk endpoint van de backend heeft een test (verplicht). Laad dit vóór je een route, controller, endpoint of databasequery toevoegt of verandert in ./backend, en om na te gaan of een wijziging getest is.
---

Elke route van de API heeft een test die hem aanroept. Voor je iets aan de API verandert:

1. Lees \`TESTS.md\` in ./backend: de regels zijn verplicht, geen voorstel.
2. Schrijf of breid een test uit (Vitest + Supertest): roep de route aan met dezelfde methode en kijk de status, de
   inhoud en de database na, ook de foutgevallen (401, 403, 400, 404).
3. Voer \`npm run check:api\` en \`npm test\` uit in ./backend. Een wijziging is pas klaar als beide slagen; de
   Stop-hook van het project laat je anders niet stoppen.
`

/** De Stop-hook van Claude Code: check:api moet slagen. `backend` is de map van de backend vanuit het project. */
export const apiStopHook = (backend = 'backend') => ({
    matcher: '',
    hooks: [
        {
            type: 'command',
            command: `node "$CLAUDE_PROJECT_DIR/${backend ? `${backend}/` : ''}${API_SCRIPT}" --hook`
        }
    ]
})

/** De regel, de skill, het script, npm run check:api en de hook. root = ./backend, projectDir = het project. */
export async function writeApiRule({ root, projectDir = path.dirname(root) }) {
    await writeFiles(root, {
        'TESTS.md': API_TESTS_MD,
        '.claude/skills/projectx-api-tests/SKILL.md': API_TESTS_SKILL_MD,
        [API_SCRIPT]: await fs.readFile(API_SOURCE, 'utf8')
    })
    await addScripts(root, { 'check:api': API_COMMAND })
    await addStopHook(projectDir, apiStopHook(relativeDir(projectDir, root)))
    await writeTestAll(projectDir)
}

/** De stap voor een backend: de regel schrijven en npm run check:api (faalt bij een endpoint zonder test). */
export const apiTestsStep = ({ root, projectDir, exec }) => ({
    seconds: 2,
    title: 'Elk endpoint heeft een test (npm run check:api)',
    run: async () => {
        await writeApiRule({ root, projectDir })
        await exec('npm', ['run', 'check:api'], { cwd: root })
    }
})
