#!/usr/bin/env node
// De voordeur van de CLI: leest het eerste argument en stuurt door naar het juiste commando.
// Zonder argument start de interactieve wizard (src/index.js).
import { main, version } from '../src/index.js'

const HELP = `projectx v${version}

  projectx              de interactieve wizard in deze map
  projectx --version    toont de versie (ook -v)
  projectx --help       toont deze hulp (ook -h)`

const commands = {
    '--version': () => console.log(version),
    '-v': () => console.log(version),
    '--help': () => console.log(HELP),
    '-h': () => console.log(HELP)
}

const [command] = process.argv.slice(2)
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
