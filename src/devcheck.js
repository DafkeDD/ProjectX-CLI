import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import { API_URL } from './backends/index.js'
import { removeEmptyCache } from './files.js'
import { start as startProcess } from './runner.js'

/**
 * Controle: start `npm run dev`, vraag de startpagina op en gebruik ze in een echte browser. Sommige fouten zie je alleen
 * in de dev-server (Turbopack is strenger dan `next build`, zoals ongeldige CSS; React meldt meer in de console, zoals
 * "Encountered a script tag"), dus de zelftest op de productiebuild alleen is niet genoeg.
 */
export const DEV_PORT = 3101

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Zo meldt de browser een 401 (niet aangemeld): geen fout van de app. */
export const NOT_SIGNED_IN = /status of 401 \(Unauthorized\)/

/**
 * In Chromium (de Playwright van het project zelf): de pagina openen, een andere taal kiezen en licht/donker wisselen.
 * Geeft de fouten uit de console terug. Zonder Playwright in het project: niets te controleren.
 */
export async function browseDev({ root, url }) {
    let chromium
    try {
        ;({ chromium } = createRequire(path.join(root, 'package.json'))('@playwright/test'))
    } catch {
        return []
    }
    const browser = await chromium.launch()
    try {
        const page = await browser.newPage()
        const errors = []
        // 401 van de backend is geen fout: zo zegt /api/auth/me dat je niet aangemeld bent
        page.on('console', message => {
            if (message.type() === 'error' && !NOT_SIGNED_IN.test(message.text())) errors.push(message.text())
        })
        page.on('pageerror', error => errors.push(error.message))
        // de eerste keer compileert de dev-server de pagina: ruim wachten
        await page.goto(url, { waitUntil: 'networkidle', timeout: 120_000 })
        const language = page.getByTestId('language')
        if (await language.count()) {
            const other = (await language.inputValue()) === 'de' ? 'en' : 'de'
            await Promise.all([page.waitForLoadState('networkidle'), language.selectOption(other)])
            await page.waitForTimeout(1500)
        }
        const toggle = page.getByTestId('theme-toggle').first()
        if (await toggle.count()) await toggle.click()
        await page.waitForTimeout(1000)
        return errors
    } finally {
        await browser.close()
    }
}

/** Is de poort vrij? (Probeer er zelf even op te luisteren, zoals de backend dat doet.) */
export function isPortFree(port) {
    return new Promise(resolve => {
        const server = net.createServer()
        server.once('error', () => resolve(false))
        server.once('listening', () => server.close(() => resolve(true)))
        server.listen(port)
    })
}

/** Start de backend (npm run start:dev) en wacht tot /api/health antwoordt. Geeft het proces terug (of null als er al één draait). */
async function startBackend({ backendRoot, start, fetch, timeout, interval, portFree, portWait }) {
    const port = Number(new URL(API_URL).port)
    const healthy = async () => {
        try {
            return (await fetch(`${API_URL}/api/health`)).status === 200
        } catch {
            return false
        }
    }
    // Draait de backend al (bv. in je eigen terminal), dan die gebruiken. Is de poort nog bezet zonder antwoord, dan
    // wachten: de backend van de Playwright-tests stopt net (op Windows duurt dat enkele seconden).
    const until = Date.now() + portWait
    for (;;) {
        if (await healthy()) return null
        if (await portFree(port)) break
        if (Date.now() > until)
            throw new Error(`poort ${port} is bezet door een ander programma: stop dat en probeer opnieuw`)
        await sleep(interval)
    }
    const server = start('npm', ['run', 'start:dev'], { cwd: backendRoot })
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
        if (await healthy()) return server
        // Een ander programma gebruikt de poort al: meteen stoppen, met een duidelijke melding
        if (server.output().includes('EADDRINUSE')) {
            await server.stop()
            throw new Error(`poort ${port} is bezet door een ander programma: stop dat en probeer opnieuw`)
        }
        await sleep(interval)
    }
    const tail = server.output().trim().split('\n').slice(-25).join('\n')
    await server.stop()
    throw new Error(`de backend (npm run start:dev) antwoordde niet binnen ${timeout / 1000} seconden\n\n${tail}`)
}

export function devCheckStep({
    root,
    backendRoot = null,
    start = startProcess,
    fetch = globalThis.fetch,
    browse = browseDev,
    port = DEV_PORT,
    timeout = 180_000,
    interval = 1000,
    portFree = isPortFree,
    portWait = 30_000
}) {
    return {
        title: 'Controle: npm run dev zonder fouten (ook in de browser)',
        run: async () => {
            // De startpagina spreekt de backend aan: die moet dus ook draaien
            const backend = backendRoot ? await startBackend({ backendRoot, start, fetch, timeout, interval, portFree, portWait }) : null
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
                    if (response.status === 200 && !server.output().includes('Parsing CSS source code failed')) {
                        const errors = await browse({ root, url: `http://localhost:${port}/` })
                        if (!errors.length) return
                        throw new Error(`npm run dev: fouten in de console van de browser\n\n${errors.join('\n\n')}`)
                    }
                    const tail = server.output().trim().split('\n').slice(-25).join('\n')
                    throw new Error(`npm run dev geeft HTTP ${response.status} op /\n\n${tail || body.slice(0, 2000)}`)
                }
                throw new Error(`npm run dev antwoordde niet binnen ${timeout / 1000} seconden`)
            } finally {
                await server.stop()
                await backend?.stop()
                await removeEmptyCache(root)
            }
        }
    }
}
