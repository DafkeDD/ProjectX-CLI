/**
 * De startpagina van een nieuw project, gedeeld door Next.js en HTML: één kaart in het midden van het scherm met de
 * titel, de taal, de stijl, licht/donker en twee knoppen. De kleuren komen uit de gekozen stijl (palettes.js), met dezelfde namen
 * als ProjectX UI (--bg, --surface, --text, --accent ...), dus licht en donker volgen vanzelf.
 */

/** De status van de backend op de startpagina (alleen getoond als er een backend is), per taal. */
export const BACKEND_MESSAGES = {
    en: { backendChecking: 'Checking the backend…', backendOk: 'Backend connected', backendDown: 'Backend not reachable', databaseOk: 'Backend and database connected', databaseDown: 'Database not reachable' },
    nl: { backendChecking: 'Backend controleren…', backendOk: 'Backend verbonden', backendDown: 'Backend niet bereikbaar', databaseOk: 'Backend en database verbonden', databaseDown: 'Database niet bereikbaar' },
    fr: { backendChecking: 'Vérification du backend…', backendOk: 'Backend connecté', backendDown: 'Backend injoignable', databaseOk: 'Backend et base de données connectés', databaseDown: 'Base de données injoignable' },
    de: { backendChecking: 'Backend wird geprüft…', backendOk: 'Backend verbunden', backendDown: 'Backend nicht erreichbar', databaseOk: 'Backend und Datenbank verbunden', databaseDown: 'Datenbank nicht erreichbar' }
}

/** De sleutel van de tekst per toestand van de backend. */
export const BACKEND_KEYS = {
    checking: 'backendChecking',
    ok: 'backendOk',
    down: 'backendDown',
    databaseOk: 'databaseOk',
    databaseDown: 'databaseDown'
}

/** De extra teksten van de startpagina, per taal (de titel en intro staan per frontend). */
export const STARTER_MESSAGES = {
    en: { palette: 'Style', badge: 'Ready to build', theme: 'Light or dark', github: 'ProjectX on GitHub', footer: 'Made with ProjectX CLI', ...BACKEND_MESSAGES.en },
    nl: { palette: 'Stijl', badge: 'Klaar om te bouwen', theme: 'Licht of donker', github: 'ProjectX op GitHub', footer: 'Gemaakt met ProjectX CLI', ...BACKEND_MESSAGES.nl },
    fr: { palette: 'Style', badge: 'Prêt à construire', theme: 'Clair ou sombre', github: 'ProjectX sur GitHub', footer: 'Créé avec ProjectX CLI', ...BACKEND_MESSAGES.fr },
    de: { palette: 'Stil', badge: 'Bereit zum Bauen', theme: 'Hell oder dunkel', github: 'ProjectX auf GitHub', footer: 'Erstellt mit ProjectX CLI', ...BACKEND_MESSAGES.de }
}

export const GITHUB_URL = 'https://github.com/DafkeDD/ProjectX-CLI'

/** Lijn-icoontjes (24x24, stroke = currentColor), als inhoud van een <svg>. */
export const ICONS = {
    sun: '<circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z" />'
}

/** De CSS van de pagina. Als CSS-module (Next.js) moeten selectors op <html> in :global(). */
export function starterCss({ module = false } = {}) {
    const root = selector => (module ? `:global(${selector})` : selector)
    return `.page {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.5rem;
    padding: 1.5rem;
    background:
        radial-gradient(50rem 30rem at 50% 0%, var(--accent-tint), transparent 70%),
        var(--bg);
    color: var(--text);
    font-family: var(--font);
}

.card {
    width: 100%;
    max-width: 34rem;
    padding: 2.5rem 2rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    border: 1px solid var(--border);
    border-radius: 1.25rem;
    background: var(--surface);
    box-shadow: var(--sh-md, 0 1px 2px rgb(0 0 0 / 0.04), 0 12px 32px -12px rgb(0 0 0 / 0.12));
}

.logo {
    display: grid;
    place-items: center;
    width: 3rem;
    height: 3rem;
    border-radius: 0.875rem;
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 1.25rem;
    font-weight: 800;
}

.badge {
    margin-top: 1.25rem;
    padding: 0.25rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--accent-tint);
    color: var(--accent);
    font-size: 0.8125rem;
    font-weight: 600;
}

.title {
    margin: 1rem 0 0;
    font-size: clamp(1.875rem, 5vw, 2.5rem);
    font-weight: 800;
    line-height: 1.1;
    letter-spacing: -0.03em;
    color: var(--text);
}

.intro {
    margin: 0.875rem 0 0;
    font-size: 1rem;
    line-height: 1.6;
    color: var(--text-2);
}

.controls {
    margin-top: 1.75rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
}

.select {
    height: 2.5rem;
    padding: 0 0.75rem;
    border: 1px solid var(--border);
    border-radius: 0.625rem;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.875rem;
    cursor: pointer;
}

.iconButton {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 0.625rem;
    background: var(--surface);
    color: var(--text-2);
    cursor: pointer;
}

.iconButton:hover,
.select:hover {
    border-color: var(--accent);
    color: var(--text);
}

.sun {
    display: none;
}

${root(":root[data-theme='dark']")} .sun {
    display: block;
}

${root(":root[data-theme='dark']")} .moon {
    display: none;
}

.backend {
    margin: 1.25rem 0 0;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-2);
}

.dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: var(--text-3);
}

.backend[data-state='ok'] .dot {
    background: var(--green, #16a34a);
}

.backend[data-state='down'] .dot {
    background: var(--red, #dc2626);
}

.buttons {
    margin-top: 1.75rem;
    padding-top: 1.75rem;
    width: 100%;
    border-top: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
}

.primary,
.secondary {
    display: inline-flex;
    align-items: center;
    height: 2.75rem;
    padding: 0 1.25rem;
    border-radius: 0.75rem;
    font: inherit;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition: border-color 0.15s;
}

.primary {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--accent-fg);
}

.primary:hover {
    background: var(--accent-hover);
}

.secondary {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
}

.secondary:hover {
    border-color: var(--accent);
}

.footer {
    font-size: 0.8125rem;
    color: var(--text-3);
}
`
}

/** De basis voor body (zonder ProjectX UI; met UI doet base.css van de UI dit). */
export const BASE_CSS = `*,
*::before,
*::after {
    box-sizing: border-box;
}

body {
    margin: 0;
    font-family: var(--font);
    background: var(--bg);
    color: var(--text);
    -webkit-font-smoothing: antialiased;
}
`
