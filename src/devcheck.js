import { start as startProcess } from './runner.js'

/**
 * Controle: start `npm run dev` en vraag de startpagina op. Sommige fouten zie je alleen in de dev-server (Turbopack is
 * strenger dan `next build`, zoals ongeldige CSS), dus de zelftest op de productiebuild alleen is niet genoeg.
 */
export const DEV_PORT = 3101

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export function devCheckStep({
    root,
    start = startProcess,
    fetch = globalThis.fetch,
    port = DEV_PORT,
    timeout = 180_000,
    interval = 1000
}) {
    return {
        title: 'Controle: npm run dev start zonder fouten',
        run: async () => {
            const server = start('npm', ['run', 'dev', '--', '-p', String(port)], { cwd: root })
            try {
                const deadline = Date.now() + timeout
                while (Date.now() < deadline) {
                    let response
                    try {
                        response = await fetch(`http://localhost:${port}/`)
                    } catch {
                        // de server luistert nog niet
                        await sleep(interval)
                        continue
                    }
                    const body = await response.text()
                    if (response.status === 200 && !server.output().includes('Parsing CSS source code failed')) return
                    const tail = server.output().trim().split('\n').slice(-25).join('\n')
                    throw new Error(`npm run dev geeft HTTP ${response.status} op /\n\n${tail || body.slice(0, 2000)}`)
                }
                throw new Error(`npm run dev antwoordde niet binnen ${timeout / 1000} seconden`)
            } finally {
                await server.stop()
            }
        }
    }
}
