# ProjectX CLI

Een interactieve CLI: je kiest opties in een menu en de CLI zet alles voor je klaar. Wordt stap voor stap opgebouwd,
naar het voorbeeld van DafkeDD_CLI.

## Installeren

Nodig: [Node.js](https://nodejs.org) 24.7 of nieuwer en Git. Er staat niets op npm: je installeert rechtstreeks van
GitHub.

### Zonder installeren (aanbevolen)

```
npx --allow-git=all github:DafkeDD/ProjectX-CLI
```

> **npm 12 of nieuwer** blokkeert pakketten via git standaard (fout `EALLOWGIT`), daarom `--allow-git=all`. Permanent
> aanzetten kan met `npm config set allow-git all`.

### Eén keer installeren (commando `projectx`)

```
npm install -g --allow-git=all github:DafkeDD/ProjectX-CLI
```

Daarna in elke map: `projectx`. Bijwerken = hetzelfde commando opnieuw.

### Versies

| Wat                           | Commando                                                 |
| ----------------------------- | -------------------------------------------------------- |
| Ontwikkelversie (`developer`) | `npx --allow-git=all github:DafkeDD/ProjectX-CLI`        |
| Laatste release (`main`)      | `npx --allow-git=all github:DafkeDD/ProjectX-CLI#main`   |
| Vaste versie                  | `npx --allow-git=all github:DafkeDD/ProjectX-CLI#v0.1.0` |

## Commando's

| Commando                          | Wat het doet                                                             |
| --------------------------------- | ------------------------------------------------------------------------ |
| `projectx`                        | De wizard in deze map                                                    |
| `projectx stijl [naam]` (`theme`) | Zet de stijl van een bestaande frontend om, bv. `projectx stijl dafkedd` |
| `projectx --version` (`-v`)       | Toont de versie                                                          |
| `projectx --help` (`-h`)          | Toont de hulp                                                            |

Met `npx` zet je het commando achter het pakket: `npx --allow-git=all github:DafkeDD/ProjectX-CLI stijl dafkedd`.

**`stijl`** werkt in de projectmap (met `./frontend`) of in de frontend zelf. Stijlen: `dafkedd`, `neutraal`, `oceaan`,
`roos`, `bos`, `terra`; zonder naam kies je uit een lijst. De CLI past de standaardstijl aan in de bestanden die hij
aanmaakte (de layout of `index.html`, de keuzelijst en de CSS) en maakt ze op met Prettier. Daarna: met Tailwind in HTML
`npm run build`, en `npm run test:e2e:update` voor de nieuwe screenshots. De browser toont meteen de nieuwe stijl: een
keuze op de pagina geldt alleen zolang de standaard niet verandert (ook een nieuw project op dezelfde poort begint dus
met de stijl die je in de CLI koos).

## Structuur

De wizard vraagt eerst welke frontend je wilt installeren, daarna plain CSS of Tailwind CSS (altijd de laatste
versie), bij Next.js of je ProjectX UI wilt, en tot slot **welke stijl**: de kleurthema's van ProjectX UI (DafkeDD,
Neutraal, Oceaan, Roos, Bos, Terra), elk met eigen kleuren en lettertype. De frontend komt altijd in **`./frontend`**
van de map waarin je hem start; een bestaande `./frontend` wordt nooit overschreven.

Altijd, zonder te vragen:

- **Een startpagina**: één kaart in het midden van het scherm met de titel, de taal, de stijl, licht/donker en twee knoppen, in
  de gekozen stijl. De stijl kies je ook achteraf op de pagina zelf (de keuze wordt onthouden).
- **Licht en donker**: standaard volgens het systeem; de knop op de startpagina wisselt en onthoudt de keuze (dezelfde
  sleutel als ProjectX UI). Met ProjectX UI via de `ThemeProvider` van de UI, anders met eigen CSS-variabelen.
- **Vier talen**: EN, NL, FR, DE (standaard NL), met een taalkeuze op de pagina. Next.js via `next-intl` (teksten in
  `messages/*.json`), HTML via `js/i18n.js`.
- **Prettier** met de vaste instellingen (4 spaties, enkele quotes, geen puntkomma's, 120 tekens; met Tailwind de
  plugin die de classes sorteert). `npm run format` en `npm run format:check`.
- **Playwright**: `npm run test:e2e` start de app en controleert elke taal op desktop en gsm (juiste titel, geen fouten
  in de console, niets breder dan het scherm, de taalkeuze, de stijlkeuze en de knop licht/donker werken). Screenshots in `e2e/screenshots/`; wijkt de pagina
  af van de vorige keer, dan faalt de test (`npm run test:e2e:update` na een bewuste wijziging). De CLI draait die test
  als laatste stap zelf.

**ProjectX UI** (alleen Next.js, de CLI daarvan kopieert React-componenten): alle componenten van de laatste release
van [ProjectX UI](https://github.com/DafkeDD/ProjectX-UI) in `src/components/ui`, gekoppeld in `globals.css`.

| Frontend    | Wat je krijgt                                                                                                                                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Next.js** | `create-next-app@latest`: TypeScript, App Router, `src/`, ESLint. Starten: `cd frontend`, `npm run dev`.                                                                                                         |
| **HTML**    | `index.html`, `css/style.css`, `js/main.js`, zonder framework. Plain CSS: geen pakketten, open `index.html`. Tailwind: de Tailwind CLI bouwt `src/input.css` naar `css/style.css` (`npm run dev` houdt die bij). |

### Backend

Na de frontend vraagt de wizard **welke backend**: NestJS, Node.js met Express, of geen. De backend komt in **`./backend`** (een bestaande
`./backend` wordt nooit overschreven) en de CLI installeert alles in één keer met de frontend.

| Backend               | Wat je krijgt                                                                                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **NestJS**            | `@nestjs/cli@latest`: TypeScript (strict), ESM, Vitest, oxlint. Poort **3001** (Next.js zit op 3000, `PORT` wijzigt dat), CORS voor elke poort op localhost (online: `FRONTEND_URL`, met komma's), `GET /api/health` met tests. Starten: `cd backend`, `npm run dev`. |
| **Node.js (Express)** | Express, `cors`, TypeScript (ESM, `tsx watch` om te ontwikkelen), Vitest met supertest, oxlint, alles op `@latest`. Dezelfde afspraken: poort **3001**, CORS (`FRONTEND_URL`), `GET /api/health` met tests. Starten: `cd backend`, `npm run dev`.                     |

Ook de backend krijgt Prettier met dezelfde instellingen. De CLI controleert hem op het einde: build, lint, de tests
(unit en e2e) en `npm run start:dev` met een antwoord op `/api/health`.

**Gekoppeld aan de frontend**: de startpagina vraagt `/api/health` op en toont "Backend verbonden" of "Backend niet
bereikbaar" (in de vier talen). Next.js krijgt `src/lib/api.ts` (`API_URL` uit `NEXT_PUBLIC_API_URL`, anders
`http://localhost:3001`, en een helper `api()`), HTML een `API_URL` en `api()` in `js/main.js` en `npm start` (de site op
http://localhost:3000; vanuit `file://` laat de browser de API niet toe). De Playwright-test van de frontend start de
backend mee op een eigen poort (**3300**, dus nooit in de weg van je eigen `npm run dev` op 3001) en controleert dat de
pagina hem bereikt. De CLI installeert daarom eerst de backend, dan de frontend.

### Database

Met een backend vraagt de wizard daarna **welke database**: voorlopig enkel **PostgreSQL** (of geen). De lijst is een
register zoals de frontends en backends, dus MySQL of SQL Server kunnen later bij zonder dat de vraag verandert.
Daarna: **waar draait de database?**

- **Docker**: de CLI schrijft `backend/docker-compose.yml` (PostgreSQL 18, een volume zodat je data blijft, de eerste
  vrije poort vanaf 5432) en start de container. Docker Desktop moet draaien.
- **Lokaal**: PostgreSQL staat al op je pc of server. De CLI vraagt adres, poort, beheerder en wachtwoord en test de
  verbinding (lukt ze niet, dan zegt hij waarom en vraagt hij opnieuw). Het wachtwoord van de beheerder wordt nergens
  bewaard.

Dan de naam van de database (de projectmap is het voorstel). De CLI maakt de database aan met een **eigen gebruiker
per database** (de approle `<naam>_app`): eigenaar van alleen die database, geen beheerder, geen rechten om databases of
gebruikers te maken, en andere gebruikers mogen niet verbinden. De app verbindt alleen met die gebruiker
(`DATABASE_URL` in `backend/.env`, staat in `.gitignore`; `.env.example` zonder wachtwoorden).

**Geen ORM**: alleen de driver `pg` en een eigen kleine laag in `backend/src/database/db.ts` (`query`, `one`,
`execute`, `transaction`, `ping`), met gewone SQL en parameters (`$1`, `$2`). Migraties zijn SQL-bestanden in
`backend/migrations/postgres` (`001_notes.sql` ...), uitgevoerd met `npm run db:migrate` en onthouden in de tabel
`schema_migrations`. `npm run dev` doet alles vanzelf: (bij Docker de database starten,) migreren, dan de server.

De voorbeeldtabel `notes` met API-routes (in NestJS en Express dezelfde), getest tegen de echte database:

| Methode | Route            | Antwoord                                                        |
| ------- | ---------------- | --------------------------------------------------------------- |
| GET     | `/api/health`    | `{ "status": "ok", "database": "ok" }`, of 503 als de database niet bereikbaar is |
| GET     | `/api/notes`     | alle notities, nieuwste eerst                                   |
| GET     | `/api/notes/:id` | de notitie, of 404                                              |
| POST    | `/api/notes`     | `{ "title", "body" }`: 201 met de notitie, 400 bij een lege titel |
| PUT     | `/api/notes/:id` | de gewijzigde notitie, 400 of 404                               |
| DELETE  | `/api/notes/:id` | 204, of 404                                                     |

De startpagina toont dan "Backend en database verbonden" (of "Database niet bereikbaar").

### Alles via een ticket

Altijd, zonder te vragen, krijgt de projectmap de regels om met tickets (GitHub Issues) te werken, zodat Claude (en
jij) elke wijziging kan nakijken tegen wat er gevraagd was:

- **`CLAUDE.md`**: eerst een ticket met acceptatiecriteria, één ticket = één branch = één PR (`Closes #12`), eerst de
  test en dan de code, alles groen (`npm test`) vóór elke commit. Een bestaande `CLAUDE.md` houdt zijn inhoud.
- **Issue-sjablonen** `Functie` en `Fout` (`.github/ISSUE_TEMPLATE`), elk met een verplicht veld **Acceptatiecriteria**
  (`- [ ] Klaar als …`). Een leeg ticket kan niet.
- **PR-sjabloon** met `Closes #` en een checklist: tests, `check:tests`, `check:api`, `check:design`, docs,
  schermafdrukken.
- **De controle Ticket** (`.github/workflows/ticket.yml`) op elke PR: faalt zonder `Closes #n`, als het ticket geen
  acceptatiecriteria heeft, of als de checklist niet afgevinkt is (een draft mag). Bij de merge sluit het ticket
  vanzelf, ook als de PR naar `developer` gaat. Een vrijgave (`developer` → `qa` → `acc` → `main`) heeft geen ticket
  nodig.

Bij een push maakt de CLI ook de branch `developer` (de standaardbranch) en de labels `functie` en `fout`. Zet daarna in
GitHub de branch rules aan (Settings → Rules): mergen naar `developer`, `qa`, `acc` en `main` enkel via een PR met de
controles groen. Op een privérepo kan dat pas met GitHub Pro.

### Pushen naar GitHub

Na de backend (en de database) vraagt de CLI of je het project naar een repo wilt pushen. Voorlopig kan dat alleen naar **GitHub**, met
de GitHub CLI (`gh`, ingelogd met `gh auth login`). Je vult zelf de naam van de repo in (de map is het voorstel); een
naam die al bestaat op je account wordt geweigerd. Pas na de installatie vraagt de CLI "Wil je nu pushen?". Bij ja:
`git init` (branch `main`), een `.gitignore` in de projectmap (zonder `node_modules`, builds en testrapporten), de
eerste commit en `gh repo create <naam> --private --push`. De repo is privé en bevat frontend en backend samen. Staat
`gh` niet op je pc, of ben je niet ingelogd, dan zegt de CLI wat je moet doen en installeert hij zonder push. Na de
push: de branch `developer` wordt de standaardbranch, en de labels `functie` en `fout` voor de tickets.

```
bin/cli.js            # voordeur: leest het argument en start het juiste commando
src/index.js          # de wizard (vragen en verloop)
src/github.js         # pushen naar GitHub: de vragen, git init, de eerste commit en gh repo create
src/tickets.js        # alles via een ticket: CLAUDE.md, issue- en PR-sjablonen, de controle Ticket (tickets/ticket.yml)
src/prompts.js        # de vragen (laag rond @inquirer/prompts)
src/runner.js         # voert commando's (npx, npm) stil uit
src/frontends/        # de keuzes van de frontendvraag: index.js is de lijst, één bestand per frontend (+ talen)
src/backends/         # de keuzes van de backendvraag: index.js is de lijst, één bestand per backend
src/backend-check.js  # controle dat de backend start en /api/health beantwoordt
src/databases/        # de keuzes van de databasevraag: index.js is de lijst, postgres.js (vragen, approle) en postgres-files.js
src/node-version.js   # Node 24.7 of nieuwer
src/prettier.js       # Prettier-instellingen en -stappen
src/playwright.js     # de Playwright-config, de test per taal en de zelftest
src/palettes.js       # de stijlen (kleurthema's van ProjectX UI) en licht/donker
src/starter.js        # de startpagina: teksten en CSS (gedeeld door Next.js en HTML)
src/progress.js       # één voortgangsbalk voor de hele installatie
src/devcheck.js       # controle dat npm run dev zonder fouten start (Next.js)
src/projectx-ui.js    # ProjectX UI uit de laatste GitHub-release
scripts/run-tests.mjs # draait alle tests in ./test
test/                 # tests (node:test)
```

## Ontwikkelen

```
git clone https://github.com/DafkeDD/ProjectX-CLI
cd ProjectX-CLI
npm install
npm start      # de CLI vanuit de broncode
npm test
```

`developer` is de standaardbranch; `main` is voor releases. Ook voor de CLI zelf geldt: alles via een ticket (zie
`CLAUDE.md`), en de CI draait `npm test` op elke PR.

## Licentie

MIT, zie [`LICENSE`](LICENSE).
