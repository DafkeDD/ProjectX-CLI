import { html } from './html.js'
import { nextjs } from './nextjs.js'

// De lijst van frontends in het keuzemenu (in deze volgorde). Een nieuwe frontend: één bestand erbij en één regel hier.
export const frontends = { [nextjs.id]: nextjs, [html.id]: html }
