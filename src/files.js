import fs from 'node:fs/promises'
import path from 'node:path'

/** Schrijft een reeks bestanden ({ 'pad/bestand': inhoud }) onder `root`, mappen worden aangemaakt. */
export async function writeFiles(root, files) {
    for (const [rel, content] of Object.entries(files)) {
        const file = path.join(root, rel)
        await fs.mkdir(path.dirname(file), { recursive: true })
        await fs.writeFile(file, content)
    }
}

/** Leest een JSON-bestand, laat `change` het aanpassen en schrijft het terug (4 spaties, zoals Prettier het wil). */
export async function updateJson(file, change) {
    const data = JSON.parse(await fs.readFile(file, 'utf8'))
    const result = (await change(data)) ?? data
    await fs.writeFile(file, JSON.stringify(result, null, 4) + '\n')
}

/** Voegt npm-scripts toe aan de package.json in `root` (bestaande scripts met dezelfde naam worden vervangen). */
export const addScripts = (root, scripts) =>
    updateJson(path.join(root, 'package.json'), pkg => {
        pkg.scripts = { ...(pkg.scripts ?? {}), ...scripts }
    })
