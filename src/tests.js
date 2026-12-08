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
    const stop = settings.hooks?.Stop ?? []
    const present = stop.some(entry => entry.hooks?.some(item => item.command?.includes(TESTS_SCRIPT)))
    return present ? settings : { ...settings, hooks: { ...settings.hooks, Stop: [...stop, hook] } }
}

async function readJson(file, fallback) {
    return existsSync(file) ? JSON.parse(await fs.readFile(file, 'utf8')) : fallback
}

/** De regel, de skill, het script, npm run check:tests en de hook. root = ./frontend, projectDir = het project. */
export async function writeTestsRule({ root, projectDir = path.dirname(root) }) {
    await writeFiles(root, {
        'TESTS.md': TESTS_MD,
        '.claude/skills/projectx-tests/SKILL.md': TESTS_SKILL_MD,
        [TESTS_SCRIPT]: await fs.readFile(SOURCE, 'utf8')
    })
    await addScripts(root, { 'check:tests': TESTS_COMMAND })
    const settingsFile = path.join(projectDir, '.claude', 'settings.json')
    const hook = testsStopHook(path.relative(projectDir, root).replaceAll('\\', '/'))
    await fs.mkdir(path.dirname(settingsFile), { recursive: true })
    await fs.writeFile(
        settingsFile,
        JSON.stringify(withTestsStopHook(await readJson(settingsFile, {}), hook), null, 2) + '\n'
    )
}
