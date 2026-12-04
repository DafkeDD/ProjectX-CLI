import { createRequire } from 'node:module'
import path from 'node:path'
import { start as startProcess } from './runner.js'

/**
 * Controle: start `npm run dev`, vraag de startpagina op en gebruik ze in een echte browser. Sommige fouten zie je alleen
 * in de dev-server (Turbopack is strenger dan `next build`, zoals ongeldige CSS; React meldt meer in de console, zoals
 * "Encountered a script tag"), dus de zelftest op de productiebuild alleen is niet genoeg.
 */
export const DEV_PORT = 3101

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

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
        page.on('console', message => message.type() === 'error' && errors.push(message.text()))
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

export function devCheckStep({
    root,
    start = startProcess,
    fetch = globalThis.fetch,
    browse = browseDev,
    port = DEV_PORT,
    timeout = 180_000,
    interval = 1000
}) {
    return {
        title: 'Controle: npm run dev zonder fouten (ook in de browser)',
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
            }
        }
    }
}
