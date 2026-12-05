import { express } from './express.js'
import { nestjs, PORT } from './nestjs.js'

/** Waar de frontend de backend vindt tijdens het ontwikkelen. */
export const API_URL = `http://localhost:${PORT}`

// De lijst van backends in het keuzemenu (in deze volgorde). Een nieuwe backend: één bestand erbij en één regel hier.
export const backends = { [nestjs.id]: nestjs, [express.id]: express }

/** De laatste keuze in het menu: geen backend. */
export const NO_BACKEND = { id: 'none', label: 'Geen backend', description: 'alleen de frontend' }
