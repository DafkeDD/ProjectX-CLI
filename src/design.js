import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { addScripts, writeFiles } from './files.js'

/**
 * Het ProjectX-design, verplicht: elke app ziet er hetzelfde uit (zoals Pasport). Met ProjectX UI krijgt de frontend:
 * - DESIGN.md: de designgids (de regels, voor mensen en voor Claude);
 * - .claude/skills/projectx-design: Claude leest de gids vóór elke wijziging aan het scherm;
 * - scripts/check-design.mjs en npm run check:design: faalt bij een afwijking, met wat je in de plaats doet;
 * - in het project een Stop-hook voor Claude Code: Claude stopt niet zolang check:design faalt.
 */
export const CHECK_SCRIPT = 'scripts/check-design.mjs'
export const CHECK_COMMAND = 'node scripts/check-design.mjs'
const SOURCE = new URL('./design/check-design.mjs', import.meta.url)

export const DESIGN_MD = `# Het ProjectX-design

Elke app van ProjectX ziet er hetzelfde uit, zoals Pasport: dezelfde componenten, kleuren, lettertypes en schermen.
Dit is geen voorstel maar een regel. \`npm run check:design\` controleert het en faalt bij een afwijking; Claude Code
stopt niet zolang het faalt.

## De regels

1. **Alleen ProjectX UI.** Elke knop, veld, kaart, tabel, menu, venster, melding en icoon komt uit
   \`@/components/ui\` (zie de skill \`projectx-ui\` en de UI-website). Ontbreekt er iets, bouw het dan uit die
   componenten en tokens, in \`src/components\`, zodat de volgende pagina het ook kan gebruiken. Nooit een andere
   componentenbibliotheek of icoonset (MUI, Ant Design, Chakra, Mantine, Bootstrap, Radix, Headless UI, lucide,
   react-icons, Heroicons, Font Awesome ...) en geen styled-components of Emotion. Geen emoji als icoon.
2. **Kleuren alleen uit de tokens.** \`var(--accent)\`, \`var(--surface)\`, \`var(--text-2)\`, \`var(--border)\`,
   \`var(--red)\`, \`var(--green-tint)\` ..., of in Tailwind de klassen ervan (\`bg-accent\`, \`text-text-2\`,
   \`border-border\`, \`bg-red-tint\`). Geen hex-, rgb- of hsl-kleuren en geen Tailwind-kleuren met een tint
   (\`bg-blue-500\`, \`text-gray-700\`, \`text-white\`). Zo werken licht, donker en elke stijl vanzelf.
3. **Eén lettertype.** Het lettertype komt uit de stijl (\`var(--font)\`): geen \`font-family\` en geen \`next/font\`.
4. **Licht en donker, desktop en gsm.** Elk scherm ziet er goed uit in licht én donker, en op een gsm (390 px breed).
   Kijk het na met de screenshots van Playwright (\`npm run test:e2e\`).
5. **Vier talen.** Elke tekst op het scherm staat in \`messages/en.json\`, \`nl.json\`, \`fr.json\` en \`de.json\`, met
   dezelfde sleutels. Nooit een tekst rechtstreeks in een component.
6. **Eén schil.** Elke pagina staat in dezelfde schil als Pasport (\`src/components/app\`, \`<AppFrame>\` in de
   layout): de zijbalk met de hamburgerknop, de bovenbalk met het belletje en rechts het account met Instellingen.
   Een nieuwe pagina: een regel in \`src/lib/nav.ts\` (met \`app.nav.<label>\` in de vier talen). Nooit een eigen
   \`AppShell\`, \`Sidebar\` of \`Topbar\` in een pagina; meldingen komen in het belletje (\`src/lib/notifications.ts\`).
7. **Hetzelfde gedrag.** Thema, stijl en taal kies je in Instellingen (rechtsboven); een lege lijst
   toont een \`EmptyState\`, laden een \`Spinner\` of \`Skeleton\`, een fout een \`Alert\`, iets bevestigen een
   \`Dialog\` of \`AlertDialog\`.
8. **Altijd een rondleiding.** Wie de app voor het eerst gebruikt (met aanmelden: zich voor het eerst aanmeldt), ziet een
   rondleiding (\`src/components/app/tour.tsx\`). Ze is altijd over te slaan, komt daarna niet meer vanzelf en start opnieuw
   via rechtsboven. Een nieuwe pagina in \`src/lib/nav.ts\` is vanzelf een stap; zet haar tekst in
   \`app.tour.steps.<label>\` (\`title\` en \`body\`), in de vier talen. Nooit weghalen.

## Uitzonderingen

Kan het echt niet anders (bv. de kleur van een merk in een logo), zet dan \`design-ok: <waarom>\` in een commentaar op
dezelfde regel. Gebruik dat zelden: elke uitzondering is een plek waar de app er anders uitziet.

## Controleren

\`\`\`bash
npm run check:design
\`\`\`

De componenten in \`src/components/ui\` zelf worden niet gecontroleerd: die komen van ProjectX UI en werk je bij met
\`npx projectx-ui update\`.
`

export const SKILL_MD = `---
name: projectx-design
description: Het verplichte ProjectX-design. Laad dit vóór elke pagina, component, layout, formulier, tekst op het scherm of stijl in ./frontend, en om na te gaan of een wijziging aan het scherm het design volgt.
---

Elke app van ProjectX ziet er hetzelfde uit. Voor je iets aan het scherm verandert:

1. Lees \`DESIGN.md\` in ./frontend: de regels zijn verplicht, geen voorstel.
2. Gebruik de componenten van ProjectX UI (\`@/components/ui\`, zie de skill \`projectx-ui\`) en de tokens
   (\`var(--accent)\`, \`bg-accent\`, \`text-text-2\` ...). Nooit een andere bibliotheek, icoonset, vaste kleur of eigen
   lettertype.
3. Elke pagina staat in de schil (\`<AppFrame>\` in de layout): een nieuwe pagina krijgt een regel in
   \`src/lib/nav.ts\`, nooit een eigen zijbalk of bovenbalk, en een stap in de rondleiding
   (\`app.tour.steps.<label>\`).
4. Zet elke nieuwe tekst in de vier talen (\`messages/en.json\`, \`nl.json\`, \`fr.json\`, \`de.json\`).
5. Kijk na in licht en donker, op desktop en op een gsm.
6. Voer daarna \`npm run check:design\` uit in ./frontend. Een wijziging is pas klaar als die slaagt; de Stop-hook van
   het project laat je anders niet stoppen.
`

/**
 * De Stop-hook van Claude Code (in .claude/settings.json van het project): check:design moet slagen. `frontend` is de
 * map van de frontend vanuit het project ('frontend', of '' als het project zelf de frontend is).
 */
export const stopHook = (frontend = 'frontend') => ({
    matcher: '',
    hooks: [
        {
            type: 'command',
            command: `node "$CLAUDE_PROJECT_DIR/${frontend ? `${frontend}/` : ''}${CHECK_SCRIPT}" --hook`
        }
    ]
})
export const STOP_HOOK = stopHook()

/** Voegt de Stop-hook toe aan een bestaande settings.json (of maakt er een), zonder iets anders te veranderen. */
export function withStopHook(settings = {}, hook = STOP_HOOK) {
    const stop = settings.hooks?.Stop ?? []
    const present = stop.some(entry => entry.hooks?.some(item => item.command?.includes(CHECK_SCRIPT)))
    return present ? settings : { ...settings, hooks: { ...settings.hooks, Stop: [...stop, hook] } }
}

async function readJson(file, fallback) {
    return existsSync(file) ? JSON.parse(await fs.readFile(file, 'utf8')) : fallback
}

/** De stap: de gids, de skill, het script en de hook. root = ./frontend, projectDir = de map van het project. */
export function designStep({ root, projectDir }) {
    return {
        title: 'Het ProjectX-design verplicht maken (DESIGN.md, check:design, de hook voor Claude)',
        run: async () => {
            await writeFiles(root, {
                'DESIGN.md': DESIGN_MD,
                '.claude/skills/projectx-design/SKILL.md': SKILL_MD,
                [CHECK_SCRIPT]: await fs.readFile(SOURCE, 'utf8')
            })
            await addScripts(root, { 'check:design': CHECK_COMMAND })
            const settingsFile = path.join(projectDir, '.claude', 'settings.json')
            const hook = stopHook(path.relative(projectDir, root).replaceAll('\\', '/'))
            await fs.mkdir(path.dirname(settingsFile), { recursive: true })
            await fs.writeFile(settingsFile, JSON.stringify(withStopHook(await readJson(settingsFile, {}), hook), null, 2) + '\n')
        }
    }
}

/** Vóór de zelftest: de nieuwe app zelf volgt het design. */
export function designCheckStep({ root, exec }) {
    return {
        title: 'Het design controleren (npm run check:design)',
        run: () => exec('npm', ['run', 'check:design'], { cwd: root })
    }
}
