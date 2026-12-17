<!-- projectx:tickets -->
# Werken in dit project: alles via een ticket

Dit zijn regels, geen voorstellen. Ze gelden voor Claude en voor mensen.

## 1. Eerst een ticket

- Geen wijziging zonder ticket (GitHub Issue). Vraagt iemand iets zonder ticket, maak dan eerst het ticket aan met het
  sjabloon **Functie** of **Fout**, en begin pas daarna.
- Elk ticket heeft **acceptatiecriteria**: afvinkbare regels `- [ ] Klaar als …` die je met een test kan bewijzen.
  Vaag ("werkt beter") is geen criterium.
- Past het niet in één PR, splits het dan in meerdere tickets.
- Vind je onderweg iets anders (een fout, een idee), maak er een nieuw ticket van in plaats van het mee te nemen.

## 2. Eén ticket = één branch = één PR

- Branch vanaf `developer`, genoemd naar het ticket: `<nummer>-<korte-naam>` (bv. `12-wachtwoord-vergeten`). Krijg je
  een branchnaam opgelegd (bv. `claude/…`), dan mag die, zolang de PR naar het ticket verwijst.
- De PR gaat naar `developer` en heeft `Closes #<nummer>` in de beschrijving. De controle **Ticket** faalt zonder.
- Vul het PR-sjabloon in en vink elke regel af; wat niet van toepassing is, vink je aan met "n.v.t.".
- Bij de merge sluit het ticket vanzelf.

## 3. Eerst de test, dan de code

- Schrijf voor elk acceptatiecriterium eerst een test die faalt, daarna de code tot hij slaagt.
- Alles wat je kan aanklikken of invullen heeft een Playwright-test (`frontend/TESTS.md`), elk endpoint een test
  (`backend/TESTS.md`). `npm run check:tests` en `npm run check:api` controleren dat.

## 4. Alles groen vóór elke commit

- `npm test` in de hoofdmap slaagt vóór elke commit. Nooit een test overslaan, uitzetten of versoepelen om groen te
  krijgen.
- De CI draait dezelfde tests op elke PR. Een rode PR wordt nooit gemerged.

## 5. Afronden

- Werk na elke push ook docs.dafkedd.be bij (repo DafkeDD/ProjectX-Docwebsite), met schermafdrukken bij elke zichtbare stap.
- In de PR: wat er veranderde, hoe het getest is, en schermafdrukken bij alles wat je ziet.
- Zeg eerlijk wat niet lukte of niet getest is, en maak er een nieuw ticket van.

## Vrijgeven

`developer` → `qa` → `acc` → `main` gaat via een PR zonder ticket: de tickets zitten al in `developer`.
