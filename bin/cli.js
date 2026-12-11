#!/usr/bin/env node
// De voordeur van de CLI: leest het eerste argument en stuurt door naar het juiste commando.
// Zonder argument start de interactieve wizard (src/index.js).
import { main, version } from '../src/index.js'
import { designCommand } from '../src/design-command.js'
import { styleCommand } from '../src/style-command.js'
import { terraformCommand } from '../src/terraform-command.js'
import { nodeVersionError } from '../src/node-version.js'

// Dezelfde Node-versie als de projecten die de CLI maakt (24.7 of nieuwer)
const tooOld = nodeVersionError()
if (tooOld) {
    console.error(tooOld)
    process.exit(1)
}

const HELP = `projectx v${version}

  projectx              de interactieve wizard in deze map
  projectx stijl [naam] zet de stijl van de frontend om (ook: theme), bv. projectx stijl dafkedd
                        stijlen: dafkedd, neutraal, oceaan, roos, bos, terra (zonder naam: kies uit een lijst)
  projectx design       maakt het ProjectX-design verplicht in een bestaand project (Next.js met ProjectX UI):
                        DESIGN.md, npm run check:design en de hook voor Claude (nog eens uitvoeren werkt ze bij)
  projectx terraform [doel]
                        zet ./terraform om: docker, google (Cloud Run), aws (App Runner) of azure (Container Apps)
                        (zonder doel: kies uit een lijst); je waarden en wachtwoorden blijven
  projectx --version    toont de versie (ook -v)
  projectx --help       toont deze hulp (ook -h)`

const [command, ...args] = process.argv.slice(2)

const commands = {
    stijl: () => styleCommand({ args }),
    theme: () => styleCommand({ args }),
    design: () => designCommand(),
    terraform: () => terraformCommand({ args }),
    '--version': () => console.log(version),
    '-v': () => console.log(version),
    '--help': () => console.log(HELP),
    '-h': () => console.log(HELP)
}

const action = command === undefined ? () => main() : commands[command]
if (!action) {
    console.error(`Onbekend commando "${command}".\n\n${HELP}`)
    process.exit(1)
}

Promise.resolve()
    .then(action)
    .catch(err => {
        // Ctrl+C tijdens een vraag
        if (err && err.name === 'ExitPromptError') {
            console.log('\nAfgebroken.')
            process.exit(130)
        }
        console.error(err?.message ?? err)
        process.exit(1)
    })
