import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { writeFiles } from './files.js'

/**
 * Alles via een ticket, verplicht in elk project van de CLI. De hoofdmap krijgt:
 * - CLAUDE.md: de regels voor Claude (en voor mensen): eerst een ticket, één ticket = één branch = één PR,
 *   eerst de test, alles groen vóór elke commit;
 * - .github/ISSUE_TEMPLATE: een ticket is een Functie of een Fout, altijd met acceptatiecriteria ("klaar als…");
 * - .github/pull_request_template.md: "Closes #n" en een checklist die afgevinkt moet zijn;
 * - .github/workflows/ticket.yml: de controle "Ticket" op elke PR, en het ticket sluit vanzelf bij de merge.
 */
export const DEV_BRANCH = 'developer'
export const TICKET_LABELS = [
    { name: 'functie', color: '1d76db', description: 'Nieuwe functie of verbetering' },
    { name: 'fout', color: 'd73a4a', description: 'Iets werkt niet zoals het hoort' }
]

const MARKER = '<!-- projectx:tickets -->'
const WORKFLOW_SOURCE = new URL('./tickets/ticket.yml', import.meta.url)

/** De regels voor Claude. `dev` = de branch waar het werk naartoe gaat, `docs` = wat er met de documentatie moet. */
export const claudeMd = ({ dev = DEV_BRANCH, docs = 'Werk de documentatie bij (README, TESTS.md, DESIGN.md) als je wijziging die verandert.' } = {}) => `${MARKER}
# Werken in dit project: alles via een ticket

Dit zijn regels, geen voorstellen. Ze gelden voor Claude en voor mensen.

## 1. Eerst een ticket

- Geen wijziging zonder ticket (GitHub Issue). Vraagt iemand iets zonder ticket, maak dan eerst het ticket aan met het
  sjabloon **Functie** of **Fout**, en begin pas daarna.
- Elk ticket heeft **acceptatiecriteria**: afvinkbare regels \`- [ ] Klaar als …\` die je met een test kan bewijzen.
  Vaag ("werkt beter") is geen criterium.
- Past het niet in één PR, splits het dan in meerdere tickets.
- Vind je onderweg iets anders (een fout, een idee), maak er een nieuw ticket van in plaats van het mee te nemen.

## 2. Eén ticket = één branch = één PR

- Branch vanaf \`${dev}\`, genoemd naar het ticket: \`<nummer>-<korte-naam>\` (bv. \`12-wachtwoord-vergeten\`). Krijg je
  een branchnaam opgelegd (bv. \`claude/…\`), dan mag die, zolang de PR naar het ticket verwijst.
- De PR gaat naar \`${dev}\` en heeft \`Closes #<nummer>\` in de beschrijving. De controle **Ticket** faalt zonder.
- Vul het PR-sjabloon in en vink elke regel af; wat niet van toepassing is, vink je aan met "n.v.t.".
- Bij de merge sluit het ticket vanzelf.

## 3. Eerst de test, dan de code

- Schrijf voor elk acceptatiecriterium eerst een test die faalt, daarna de code tot hij slaagt.
- Alles wat je kan aanklikken of invullen heeft een Playwright-test (\`frontend/TESTS.md\`), elk endpoint een test
  (\`backend/TESTS.md\`). \`npm run check:tests\` en \`npm run check:api\` controleren dat.

## 4. Alles groen vóór elke commit

- \`npm test\` in de hoofdmap slaagt vóór elke commit. Nooit een test overslaan, uitzetten of versoepelen om groen te
  krijgen.
- De CI draait dezelfde tests op elke PR. Een rode PR wordt nooit gemerged.

## 5. Afronden

- ${docs}
- In de PR: wat er veranderde, hoe het getest is, en schermafdrukken bij alles wat je ziet.
- Zeg eerlijk wat niet lukte of niet getest is, en maak er een nieuw ticket van.

## Vrijgeven

\`${dev}\` → \`qa\` → \`acc\` → \`main\` gaat via een PR zonder ticket: de tickets zitten al in \`${dev}\`.
`

export const FEATURE_TEMPLATE = `name: Functie
description: Een nieuwe functie of een verbetering
title: '[Functie] '
labels: [functie]
body:
    - type: textarea
      id: wat
      attributes:
          label: Wat
          description: Wat moet er kunnen, voor wie?
      validations:
          required: true
    - type: textarea
      id: waarom
      attributes:
          label: Waarom
          description: Waarom is dit nodig? (mag leeg)
    - type: textarea
      id: criteria
      attributes:
          label: Acceptatiecriteria
          description: Wanneer is het klaar? Eén afvinkbare regel per criterium, elk te bewijzen met een test.
          value: |
              - [ ] Klaar als …
              - [ ] Getest op desktop en gsm (Playwright)
      validations:
          required: true
    - type: textarea
      id: tests
      attributes:
          label: Tests
          description: Welke tests bewijzen het? (Playwright in frontend/e2e, Vitest in backend)
    - type: textarea
      id: niet
      attributes:
          label: Niet in dit ticket
          description: Wat hoort er bewust niet bij? (mag leeg)
`

export const BUG_TEMPLATE = `name: Fout
description: Iets werkt niet zoals het hoort
title: '[Fout] '
labels: [fout]
body:
    - type: textarea
      id: wat
      attributes:
          label: Wat gebeurt er?
      validations:
          required: true
    - type: textarea
      id: verwacht
      attributes:
          label: Wat verwacht je?
      validations:
          required: true
    - type: textarea
      id: stappen
      attributes:
          label: Stappen om het te zien
          value: |
              1.
              2.
    - type: textarea
      id: criteria
      attributes:
          label: Acceptatiecriteria
          description: Wanneer is het opgelost?
          value: |
              - [ ] Een test toont de fout (faalt vóór de fix) en slaagt na de fix
              - [ ] Klaar als …
      validations:
          required: true
    - type: textarea
      id: extra
      attributes:
          label: Schermafdruk of foutmelding
`

export const ISSUE_CONFIG = `blank_issues_enabled: false
`

export const PR_TEMPLATE = `Closes #

## Wat

<!-- Wat veranderde er, in een paar zinnen? -->

## Hoe getest

<!-- Welke tests, en wat toonden ze? -->

## Checklist

Vink alles af; wat niet van toepassing is, vink je aan met "n.v.t.".

- [ ] Elk acceptatiecriterium van het ticket heeft een test, en die slaagt
- [ ] \`npm test\` in de hoofdmap is groen
- [ ] \`npm run check:tests\` (elke knop een test)
- [ ] \`npm run check:api\` (elk endpoint een test)
- [ ] \`npm run check:design\` (DESIGN.md gevolgd)
- [ ] Documentatie bijgewerkt
- [ ] Schermafdrukken hieronder (desktop en gsm) bij alles wat je ziet

## Schermafdrukken
`

/** Alle bestanden van de regel, met het pad vanuit de hoofdmap van het project (zonder CLAUDE.md). */
export async function ticketFiles() {
    return {
        '.github/ISSUE_TEMPLATE/functie.yml': FEATURE_TEMPLATE,
        '.github/ISSUE_TEMPLATE/fout.yml': BUG_TEMPLATE,
        '.github/ISSUE_TEMPLATE/config.yml': ISSUE_CONFIG,
        '.github/pull_request_template.md': PR_TEMPLATE,
        '.github/workflows/ticket.yml': await fs.readFile(WORKFLOW_SOURCE, 'utf8')
    }
}

/** Een bestaande CLAUDE.md houdt zijn inhoud: de regels komen erbij (één keer). */
export function withTicketRules(current, rules) {
    if (!current) return rules
    if (current.includes(MARKER)) return current
    return `${current.replace(/\s*$/, '')}\n\n${rules}`
}

/** Schrijft CLAUDE.md, de sjablonen en de controle in de hoofdmap van het project. */
export async function writeTicketRules({ projectDir, dev, docs }) {
    await writeFiles(projectDir, await ticketFiles())
    const file = path.join(projectDir, 'CLAUDE.md')
    const current = existsSync(file) ? await fs.readFile(file, 'utf8') : ''
    await fs.writeFile(file, withTicketRules(current, claudeMd({ dev, docs })))
}

/** De stap in de wizard: altijd, zonder vraag. */
export const ticketsStep = ({ projectDir }) => ({
    seconds: 1,
    title: 'Alles via een ticket (CLAUDE.md, sjablonen, controle op elke PR)',
    run: () => writeTicketRules({ projectDir })
})
