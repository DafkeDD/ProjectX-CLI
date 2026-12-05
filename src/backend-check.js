import { start as startProcess } from './runner.js'

/**
 * Controle van een backend: start de dev-server (zoals je hem zelf start) op een vrije poort en vraag /api/health op.
 * Faalt met de laatste regels van de server als hij niet binnen `timeout` met { status: 'ok' } antwoordt.
 */
export const BACKEND_CHECK_PORT = 3201

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export function backendCheckStep({
    root,
    script = 'start:dev',
    start = startProcess,
    fetch = globalThis.fetch,
    port = BACKEND_CHECK_PORT,
    timeout = 120_000,
    interval = 1000
}) {
    return {
        title: `Controle: npm run ${script} en /api/health`,
        run: async () => {
            const server = start('npm', ['run', script], { cwd: root, env: { PORT: String(port) } })
            const tail = () => server.output().trim().split('\n').slice(-25).join('\n')
            try {
                const deadline = Date.now() + timeout
                while (Date.now() < deadline) {
                    let response
                    try {
                        response = await fetch(`http://localhost:${port}/api/health`)
                    } catch {
                        // de server luistert nog niet
                        await sleep(interval)
                        continue
                    }
                    const body = await response.text()
                    if (response.status === 200 && /"status"\s*:\s*"ok"/.test(body)) return
                    throw new Error(`npm run ${script}: /api/health geeft HTTP ${response.status}\n\n${tail() || body}`)
                }
                throw new Error(`npm run ${script} antwoordde niet binnen ${timeout / 1000} seconden\n\n${tail()}`)
            } finally {
                await server.stop()
            }
        }
    }
}
