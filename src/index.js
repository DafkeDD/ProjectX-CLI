import { readFileSync } from 'node:fs'
import pc from 'picocolors'

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

/**
 * De wizard. In stap 1 toont hij alleen wie hij is en in welke map hij werkt; de menu's komen in stap 2.
 * Alles is injecteerbaar zodat de tests hem zonder echte vragen kunnen draaien.
 */
export async function main({ projectDir = process.cwd(), log = console.log } = {}) {
    log(pc.bold('\nProjectX CLI') + pc.dim(` v${version}`))
    log(pc.dim(`Projectmap: ${projectDir}\n`))
    log("Nog niets te kiezen: de menu's komen in de volgende stap.\n")
}
