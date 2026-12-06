import { postgres } from './postgres.js'

// De lijst van databases in het keuzemenu. Nu enkel PostgreSQL; een nieuwe database (MySQL, SQL Server ...): één
// bestand erbij en één regel hier. De vraag en de opbouw blijven dezelfde.
export const databases = { [postgres.id]: postgres }

/** De laatste keuze in het menu: geen database. */
export const NO_DATABASE = { id: 'none', label: 'Geen database', description: 'alleen de backend' }

/** De vraag "Welke database?" en daarna de eigen vragen van die database. Geeft null (geen) of de antwoorden. */
export async function askDatabase({ projectDir, prompts, log, registry = databases }) {
    const choice = await prompts.select({
        message: 'Welke database wil je gebruiken?',
        choices: [...Object.values(registry), NO_DATABASE].map(item => ({
            name: item.label,
            value: item.id,
            description: item.description
        }))
    })
    const database = registry[choice]
    return database ? database.ask({ projectDir, prompts, log }) : null
}
