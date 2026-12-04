# ProjectX CLI

Een interactieve CLI: je kiest opties in een menu en de CLI zet alles voor je klaar. Wordt stap voor stap opgebouwd,
naar het voorbeeld van DafkeDD_CLI.

## Installeren

Nodig: [Node.js](https://nodejs.org) 22 of nieuwer en Git. Er staat niets op npm: je installeert rechtstreeks van
GitHub.

### Zonder installeren (aanbevolen)

```
npx --allow-git=all github:DafkeDD/D-ProjectX-CLI
```

> **npm 12 of nieuwer** blokkeert pakketten via git standaard (fout `EALLOWGIT`), daarom `--allow-git=all`. Permanent
> aanzetten kan met `npm config set allow-git all`.

### Eén keer installeren (commando `projectx`)

```
npm install -g --allow-git=all github:DafkeDD/D-ProjectX-CLI
```

Daarna in elke map: `projectx`. Bijwerken = hetzelfde commando opnieuw.

### Versies

| Wat                           | Commando                                                   |
| ----------------------------- | ---------------------------------------------------------- |
| Ontwikkelversie (`developer`) | `npx --allow-git=all github:DafkeDD/D-ProjectX-CLI`        |
| Laatste release (`main`)      | `npx --allow-git=all github:DafkeDD/D-ProjectX-CLI#main`   |
| Vaste versie                  | `npx --allow-git=all github:DafkeDD/D-ProjectX-CLI#v0.1.0` |

## Commando's

| Commando                    | Wat het doet          |
| --------------------------- | --------------------- |
| `projectx`                  | De wizard in deze map |
| `projectx --version` (`-v`) | Toont de versie       |
| `projectx --help` (`-h`)    | Toont de hulp         |

Met `npx` zet je het commando achter het pakket: `npx --allow-git=all github:DafkeDD/D-ProjectX-CLI --version`.

## Structuur

De wizard vraagt eerst welke frontend je wilt installeren, en daarna plain CSS of Tailwind CSS (altijd de laatste
versie). De frontend komt altijd in **`./frontend`** van de map waarin je hem start; een bestaande `./frontend` wordt
nooit overschreven.

| Frontend    | Wat je krijgt                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Next.js** | `create-next-app@latest`: TypeScript, App Router, `src/`, ESLint. Starten: `cd frontend`, `npm run dev`.                                                                                                     |
| **HTML**    | `index.html`, `css/style.css`, `js/main.js`, zonder framework. Plain CSS: geen pakketten, open `index.html`. Tailwind: de Tailwind CLI bouwt `src/input.css` naar `css/style.css` (`npm run dev` houdt die bij). |

```
bin/cli.js            # voordeur: leest het argument en start het juiste commando
src/index.js          # de wizard (vragen en verloop)
src/prompts.js        # de vragen (laag rond @inquirer/prompts)
src/runner.js         # voert commando's (npx, npm) stil uit
src/frontends/        # de keuzes van de frontendvraag: index.js is de lijst, één bestand per frontend
scripts/run-tests.mjs # draait alle tests in ./test
test/                 # tests (node:test)
```

## Ontwikkelen

```
git clone https://github.com/DafkeDD/D-ProjectX-CLI
cd D-ProjectX-CLI
npm install
npm start      # de CLI vanuit de broncode
npm test
```

`developer` is de standaardbranch; `main` is voor releases.

## Licentie

MIT, zie [`LICENSE`](LICENSE).
