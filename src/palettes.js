/**
 * De stijlen (kleurthema's) van ProjectX UI: dezelfde als de kleurbolletjes bovenaan de UI-website. Elk thema heeft een
 * lettertype en kleuren voor licht en donker. Met ProjectX UI komen de kleuren uit de componenten zelf (data-palette);
 * zonder ProjectX UI schrijft de CLI deze kleuren zelf in de CSS, met dezelfde namen (--bg, --text, --accent ...).
 * Overgenomen uit themes.css van ProjectX UI v0.2.1.
 */
export const STYLE_QUESTION = 'Welke stijl?'
export const THEME_STORAGE_KEY = 'lui-theme'

const stack = family => `"${family}", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`

const LIGHT_BASE = { bg: '#f7f8fa', surface: '#ffffff', 'surface-2': '#f9fafb', border: '#e7e9ee', text: '#0f1729', 'text-2': '#475063', 'text-3': '#8a93a6' }
const DARK_BASE = { bg: '#0a0c10', surface: '#14171d', 'surface-2': '#181c23', border: '#262b34', text: '#eef1f6', 'text-2': '#a7b0c0', 'text-3': '#6b7484' }
const LIGHT_STONE = { bg: '#fafaf9', surface: '#ffffff', 'surface-2': '#fafaf9', border: '#e7e5e4', text: '#1c1917', 'text-2': '#57534e', 'text-3': '#a8a29e' }
const DARK_STONE = { bg: '#0c0a09', surface: '#1c1917', 'surface-2': '#201d1b', border: '#292524', text: '#fafaf9', 'text-2': '#a8a29e', 'text-3': '#78716c' }

export const PALETTES = [
    {
        id: 'dafkedd',
        label: 'DafkeDD',
        description: 'teal, lettertype Hanken Grotesk (standaard)',
        family: 'Hanken Grotesk',
        light: { ...LIGHT_BASE, accent: '#0d9488', 'accent-hover': '#0f766e', 'accent-fg': '#ffffff', 'accent-tint': '#f0fdfa' },
        dark: { ...DARK_BASE, accent: '#2dd4bf', 'accent-hover': '#5eead4', 'accent-fg': '#04201d', 'accent-tint': '#0c2925' }
    },
    {
        id: 'neutraal',
        label: 'Neutraal',
        description: 'zwart-wit, lettertype Inter',
        family: 'Inter',
        light: {
            bg: '#fafafa',
            surface: '#ffffff',
            'surface-2': '#fafafa',
            border: '#e4e4e7',
            text: '#09090b',
            'text-2': '#52525b',
            'text-3': '#a1a1aa',
            accent: '#18181b',
            'accent-hover': '#27272a',
            'accent-fg': '#fafafa',
            'accent-tint': '#f4f4f5'
        },
        dark: {
            bg: '#09090b',
            surface: '#18181b',
            'surface-2': '#1c1c1f',
            border: '#27272a',
            text: '#fafafa',
            'text-2': '#a1a1aa',
            'text-3': '#71717a',
            accent: '#fafafa',
            'accent-hover': '#e4e4e7',
            'accent-fg': '#18181b',
            'accent-tint': '#27272a'
        }
    },
    {
        id: 'oceaan',
        label: 'Oceaan',
        description: 'blauw, lettertype Plus Jakarta Sans',
        family: 'Plus Jakarta Sans',
        light: { ...LIGHT_BASE, accent: '#2563eb', 'accent-hover': '#1d4ed8', 'accent-fg': '#ffffff', 'accent-tint': '#eff6ff' },
        dark: { ...DARK_BASE, accent: '#60a5fa', 'accent-hover': '#93c5fd', 'accent-fg': '#0b1a33', 'accent-tint': '#0f1d33' }
    },
    {
        id: 'roos',
        label: 'Roos',
        description: 'roze-rood, lettertype Nunito',
        family: 'Nunito',
        light: { ...LIGHT_STONE, accent: '#e11d48', 'accent-hover': '#be123c', 'accent-fg': '#ffffff', 'accent-tint': '#fff1f2' },
        dark: { ...DARK_STONE, accent: '#fb7185', 'accent-hover': '#fda4af', 'accent-fg': '#2a0a12', 'accent-tint': '#2a1117' }
    },
    {
        id: 'bos',
        label: 'Bos',
        description: 'groen, lettertype Manrope',
        family: 'Manrope',
        light: { ...LIGHT_STONE, accent: '#059669', 'accent-hover': '#047857', 'accent-fg': '#ffffff', 'accent-tint': '#ecfdf5' },
        dark: { ...DARK_STONE, accent: '#34d399', 'accent-hover': '#6ee7b7', 'accent-fg': '#022c22', 'accent-tint': '#0b241c' }
    },
    {
        id: 'terra',
        label: 'Terra',
        description: 'warm oranje, lettertype Inter',
        family: 'Inter',
        light: {
            bg: '#faf9f5',
            surface: '#ffffff',
            'surface-2': '#f5f0e8',
            border: '#e8e0d5',
            text: '#191919',
            'text-2': '#4d4640',
            'text-3': '#8f867d',
            accent: '#c96442',
            'accent-hover': '#b4573a',
            'accent-fg': '#ffffff',
            'accent-tint': '#f8ede6'
        },
        dark: {
            bg: '#191919',
            surface: '#1f1e1d',
            'surface-2': '#2e211b',
            border: '#302b27',
            text: '#f0efef',
            'text-2': '#bdb6af',
            'text-3': '#878079',
            accent: '#d97757',
            'accent-hover': '#e38b6d',
            'accent-fg': '#191919',
            'accent-tint': '#2e211b'
        }
    }
]

export const findPalette = id => PALETTES.find(palette => palette.id === id) ?? PALETTES[0]

/** De vraag: welke stijl (kleuren en lettertype). */
export const askPalette = prompts =>
    prompts.select({
        message: STYLE_QUESTION,
        choices: PALETTES.map(palette => ({ name: palette.label, value: palette.id, description: palette.description }))
    })

/** De samenvattingsregel na de installatie. */
export const styleLine = answers => {
    const palette = findPalette(answers.palette)
    return `Stijl: ${palette.label} (${palette.description.replace(' (standaard)', '')}), licht en donker`
}

/** De sleutel waaronder de gekozen stijl bewaard wordt (dezelfde als de ThemeProvider van ProjectX UI). */
export const PALETTE_STORAGE_KEY = `${THEME_STORAGE_KEY}-palette`

/** De keuzes voor de stijlkeuze op de pagina. */
export const PALETTE_OPTIONS = PALETTES.map(palette => ({ value: palette.id, label: palette.label }))

/**
 * Eén link naar de lettertypes van alle stijlen (Google Fonts). De browser downloadt alleen het lettertype dat de
 * pagina echt gebruikt, dus de andere kosten niets tot je van stijl wisselt.
 */
export const FONTS_LINK = `https://fonts.googleapis.com/css2?${[...new Set(PALETTES.map(palette => palette.family))]
    .map(family => `family=${family.replaceAll(' ', '+')}:wght@400;500;600;700;800`)
    .join('&')}&display=swap`

const vars = (colors, indent) =>
    Object.entries(colors)
        .map(([name, value]) => `${indent}--${name}: ${value};`)
        .join('\n')

/**
 * De kleuren van alle stijlen als CSS-variabelen (alleen zonder ProjectX UI; de UI heeft ze zelf). De stijl staat in
 * data-palette op <html>, licht/donker in data-theme; zonder keuze volgt donker het systeem. `id` is de standaard.
 */
export function themeCss(id) {
    const blocks = PALETTES.map(
        palette => `/* ${palette.label} */
:root[data-palette='${palette.id}'] {
    color-scheme: light;
    --font: ${stack(palette.family)};
${vars(palette.light, '    ')}
}

:root[data-palette='${palette.id}'][data-theme='dark'] {
    color-scheme: dark;
${vars(palette.dark, '    ')}
}

@media (prefers-color-scheme: dark) {
    :root[data-palette='${palette.id}']:not([data-theme='light']) {
        color-scheme: dark;
${vars(palette.dark, '        ')}
    }
}
`
    )
    return `${fallbackCss(id)}

${blocks.join('\n')}`
}

/** Het begin van themeCss: de standaardstijl, voor als data-palette ontbreekt. `projectx stijl` vervangt dit blok. */
export function fallbackCss(id) {
    const fallback = findPalette(id)
    return `/* De stijlen (licht en donker), van ProjectX CLI. Standaard: ${fallback.label} (data-palette op <html>). */
:root {
    --font: ${stack(fallback.family)};
${vars(fallback.light, '    ')}
}`
}

/** Herkent het blok van fallbackCss in een (eventueel door Prettier opgemaakt) CSS-bestand. */
export const FALLBACK_CSS_PATTERN = /\/\* De stijlen \(licht en donker\), van ProjectX CLI\.[^\n]*\n:root \{[^}]*\}/

/**
 * Zet de bewaarde stijl en licht of donker op <html> vóór de pagina getekend wordt (geen witte flits): de bewaarde
 * keuze, anders die van het systeem. Dezelfde sleutels als ProjectX UI, zodat beide hetzelfde onthouden.
 * In Next.js staat dit in de layout zelf (een servercomponent), niet in de ThemeScript van de UI: dat is een
 * client-component, en dan meldt React "Encountered a script tag".
 * De stijl uit de CLI gaat voor: een bewaarde keuze telt alleen zolang de standaard (data-palette op <html>) dezelfde is
 * als toen ze gemaakt werd. Een nieuw project op dezelfde poort of `projectx stijl` zet zo de CLI-keuze weer voorop.
 */
export const PALETTE_DEFAULT_KEY = `${PALETTE_STORAGE_KEY}-default`
export const THEME_SCRIPT = `(function(){try{var r=document.documentElement;var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);r.setAttribute('data-theme',d?'dark':'light');r.style.colorScheme=d?'dark':'light';var b=r.getAttribute('data-palette');if(localStorage.getItem('${PALETTE_DEFAULT_KEY}')!==b){localStorage.removeItem('${PALETTE_STORAGE_KEY}');localStorage.setItem('${PALETTE_DEFAULT_KEY}',b)}var p=localStorage.getItem('${PALETTE_STORAGE_KEY}');if(p)r.setAttribute('data-palette',p)}catch(e){}})()`

/** Tailwind: dark: volgt de knop (data-theme), en de kleuren als utilities (bg-surface, text-text-2, bg-accent ...). */
export const TAILWIND_THEME = `@custom-variant dark (&:where([data-theme='dark'], [data-theme='dark'] *));

@theme inline {
    --font-sans: var(--font);
${['bg', 'surface', 'surface-2', 'border', 'text', 'text-2', 'text-3', 'accent', 'accent-hover', 'accent-fg', 'accent-tint']
    .map(name => `    --color-${name}: var(--${name});`)
    .join('\n')}
}
`
