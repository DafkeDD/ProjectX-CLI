import fs from 'node:fs/promises'
import path from 'node:path'
import { writeFiles } from '../files.js'
import {
    findPalette,
    FONTS_LINK,
    PALETTE_OPTIONS,
    PALETTE_STORAGE_KEY,
    PALETTES,
    TAILWIND_THEME,
    THEME_SCRIPT,
    THEME_STORAGE_KEY,
    themeCss
} from '../palettes.js'
import { BACKEND_KEYS, BASE_CSS, GITHUB_URL, ICONS, STARTER_MESSAGES, starterCss } from '../starter.js'
import { API_URL } from '../backends/index.js'
import { SHELL_MESSAGES, shellFiles } from './nextjs-shell.js'

/**
 * next-intl, altijd en zonder vraag, zoals op de UI-website: vier talen (EN, NL, FR, DE), standaard Nederlands, en de
 * taal staat niet in de URL (localePrefix "never": de taal komt uit de cookie NEXT_LOCALE of de browser).
 */
export const LOCALES = ['en', 'nl', 'fr', 'de']
export const DEFAULT_LOCALE = 'nl'

/** De teksten van de startpagina, in elke taal dezelfde sleutels (de tests controleren dat). */
export const MESSAGES = {
    en: {
        metadata: { title: 'ProjectX', description: 'Built with ProjectX CLI' },
        home: {
            title: 'Welcome to ProjectX',
            intro: 'Your Next.js frontend is ready, in four languages. Edit src/app/[locale]/page.tsx to get started.',
            language: 'Language',
            docs: 'Next.js documentation',
            ...STARTER_MESSAGES.en
        }
    },
    nl: {
        metadata: { title: 'ProjectX', description: 'Gemaakt met ProjectX CLI' },
        home: {
            title: 'Welkom bij ProjectX',
            intro: 'Je Next.js-frontend staat klaar, in vier talen. Pas src/app/[locale]/page.tsx aan om te beginnen.',
            language: 'Taal',
            docs: 'Next.js-documentatie',
            ...STARTER_MESSAGES.nl
        }
    },
    fr: {
        metadata: { title: 'ProjectX', description: 'Créé avec ProjectX CLI' },
        home: {
            title: 'Bienvenue sur ProjectX',
            intro: 'Votre frontend Next.js est prêt, en quatre langues. Modifiez src/app/[locale]/page.tsx pour commencer.',
            language: 'Langue',
            docs: 'Documentation Next.js',
            ...STARTER_MESSAGES.fr
        }
    },
    de: {
        metadata: { title: 'ProjectX', description: 'Erstellt mit ProjectX CLI' },
        home: {
            title: 'Willkommen bei ProjectX',
            intro: 'Dein Next.js-Frontend ist bereit, in vier Sprachen. Bearbeite src/app/[locale]/page.tsx, um loszulegen.',
            language: 'Sprache',
            docs: 'Next.js-Dokumentation',
            ...STARTER_MESSAGES.de
        }
    }
}

/** De naam van elke taal in die taal zelf (voor de taalkeuze). */
export const LANGUAGE_NAMES = { en: 'English', nl: 'Nederlands', fr: 'Français', de: 'Deutsch' }

const ROUTING = `import { defineRouting } from 'next-intl/routing'

export const routing = defineRouting({
    locales: [${LOCALES.map(locale => `'${locale}'`).join(', ')}],
    defaultLocale: '${DEFAULT_LOCALE}',
    // De taal staat niet in de URL: hij komt uit de cookie NEXT_LOCALE, anders uit de browser (Accept-Language)
    localePrefix: 'never'
})
`

const REQUEST = `import { hasLocale } from 'next-intl'
import { getRequestConfig } from 'next-intl/server'
import { routing } from './routing'

export default getRequestConfig(async ({ requestLocale }) => {
    const requested = await requestLocale
    const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale

    return {
        locale,
        messages: (await import(\`../../messages/\${locale}.json\`)).default
    }
})
`

const NAVIGATION = `import { createNavigation } from 'next-intl/navigation'
import { routing } from './routing'

// Gebruik deze in plaats van die van next/link en next/navigation: ze houden rekening met de taal
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing)
`

const PROXY = `import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'

// Bepaalt de taal van elk verzoek (cookie NEXT_LOCALE, anders Accept-Language). Next 16 noemt dit bestand proxy.ts.
export default createMiddleware(routing)

export const config = {
    matcher: '/((?!api|trpc|_next|_vercel|.*\\\\..*).*)'
}
`

/** De opmaak rond elke pagina: taal, stijl (data-palette), lettertype en licht/donker zonder witte flits. */
const layout = ({ ui, palette }) => `import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
${ui ? "import { AppFrame } from '@/components/app/app-frame'\nimport { ThemeProvider } from '@/components/ui/theme'\n" : ''}import { routing } from '@/i18n/routing'
import '../globals.css'

// De standaardstijl (kleuren en lettertype), gekozen bij de installatie: ${findPalette(palette).label}. De bezoeker kan
// een andere kiezen op de pagina; de lettertypes van alle stijlen staan in één link (alleen wat gebruikt wordt laadt).
const PALETTE = '${palette}'
const FONT = '${FONTS_LINK}'
${
    ui
        ? `// Licht/donker en de stijl: ProjectX UI onthoudt de keuze onder deze sleutel
const THEME_KEY = '${THEME_STORAGE_KEY}'
`
        : ''
}// Zet de bewaarde stijl en licht of donker vóór de pagina getekend wordt (anders die van het systeem). Hier in de layout
// en niet in een client-component: anders meldt React "Encountered a script tag" in npm run dev.
const THEME_SCRIPT = ${JSON.stringify(THEME_SCRIPT)}

export function generateStaticParams() {
    return routing.locales.map(locale => ({ locale }))
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const { locale } = await params
    const t = await getTranslations({ locale, namespace: 'metadata' })
    return { title: t('title'), description: t('description') }
}

export default async function RootLayout({
    children,
    params
}: {
    children: React.ReactNode
    params: Promise<{ locale: string }>
}) {
    const { locale } = await params
    if (!hasLocale(routing.locales, locale)) notFound()
    setRequestLocale(locale)

    return (
        <html lang={locale} data-palette={PALETTE} suppressHydrationWarning>
            <head>
                <link rel='preconnect' href='https://fonts.googleapis.com' />
                <link rel='preconnect' href='https://fonts.gstatic.com' crossOrigin='' />
                <link rel='stylesheet' href={FONT} />
                <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
            </head>
            <body>
                <NextIntlClientProvider>${
                    ui
                        ? `
                    <ThemeProvider storageKey={THEME_KEY} defaultPalette={PALETTE}>
                        {/* Elke pagina in de schil van ProjectX (zijbalk, bovenbalk, belletje, account): zie DESIGN.md */}
                        <AppFrame>{children}</AppFrame>
                    </ThemeProvider>
                `
                        : '{children}'
                }</NextIntlClientProvider>
            </body>
        </html>
    )
}
`

const svg = (inner, className) =>
    `<svg${className ? ` className={styles.${className}}` : ''} width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>${inner}</svg>`

/** Met een backend: het adres van de API en een kleine helper om hem aan te spreken. */
const API_TS = `/**
 * De backend (./backend). Online zet je NEXT_PUBLIC_API_URL op het adres van je API (in .env.local of bij je host).
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? '${API_URL}'

/** Vraagt een pad van de API op en geeft de JSON terug, bv. await api<{ status: string }>('/api/health'). */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(\`\${API_URL}\${path}\`, init)
    if (!response.ok) throw new Error(\`\${path}: HTTP \${response.status}\`)
    return response.json() as Promise<T>
}
`

/** Met een backend: toont op de startpagina of de backend bereikbaar is (in de browser, via /api/health). */
const BACKEND_STATUS = `'use client'

import { useEffect, useState } from 'react'
import { API_URL } from '@/lib/api'
import styles from './page.module.css'

type State = 'checking' | 'ok' | 'down'
type Text = State | 'databaseOk' | 'databaseDown'

/** De tekst volgt /api/health: met een database meldt die ook of de database bereikbaar is. */
const healthText = (body: { status?: string; database?: string }): Text =>
    body.database === 'down' ? 'databaseDown' : body.status !== 'ok' ? 'down' : body.database === 'ok' ? 'databaseOk' : 'ok'

export function BackendStatus({ labels }: { labels: Record<Text, string> }) {
    const [text, setText] = useState<Text>('checking')
    const state: State = text === 'databaseOk' ? 'ok' : text === 'databaseDown' ? 'down' : text

    useEffect(() => {
        let active = true
        fetch(\`\${API_URL}/api/health\`)
            .then(response => response.json() as Promise<{ status?: string; database?: string }>)
            .then(body => active && setText(healthText(body)))
            .catch(() => active && setText('down'))
        return () => {
            active = false
        }
    }, [])

    return (
        <p className={styles.backend} data-testid='backend-status' data-state={state} aria-live='polite'>
            <span className={styles.dot} aria-hidden='true' />
            {labels[text]}
        </p>
    )
}
`

/** De startpagina (met en zonder ProjectX UI): één kaart in het midden met titel, taal, stijl, licht/donker en knoppen. */
const page = ({ backend }) => `import { useTranslations } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'
import { use } from 'react'
${backend ? "import { BackendStatus } from './backend-status'\n" : ''}import { LanguageSwitcher } from './language-switcher'
import { PaletteSwitcher } from './palette-switcher'
import { ThemeToggle } from './theme-toggle'
import styles from './page.module.css'

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = use(params)
    setRequestLocale(locale)
    const t = useTranslations('home')

    return (
        <div className={styles.page}>
            <main className={styles.card}>
                <span className={styles.logo} aria-hidden='true'>
                    X
                </span>
                <span className={styles.badge}>{t('badge')}</span>
                <h1 className={styles.title}>{t('title')}</h1>
                <p className={styles.intro}>{t('intro')}</p>

                {/* Taal, stijl en licht/donker */}
                <div className={styles.controls}>
                    <LanguageSwitcher label={t('language')} />
                    <PaletteSwitcher label={t('palette')} />
                    <ThemeToggle label={t('theme')} />
                </div>
${
    backend
        ? `
                {/* Spreekt de backend aan (GET /api/health) */}
                <BackendStatus
                    labels={{
                        checking: t('${BACKEND_KEYS.checking}'),
                        ok: t('${BACKEND_KEYS.ok}'),
                        down: t('${BACKEND_KEYS.down}'),
                        databaseOk: t('${BACKEND_KEYS.databaseOk}'),
                        databaseDown: t('${BACKEND_KEYS.databaseDown}')
                    }}
                />
`
        : ''
}
                <div className={styles.buttons}>
                    <a className={styles.primary} href='https://nextjs.org/docs' target='_blank' rel='noreferrer'>
                        {t('docs')}
                    </a>
                    <a className={styles.secondary} href='${GITHUB_URL}' target='_blank' rel='noreferrer'>
                        {t('github')}
                    </a>
                </div>
            </main>
            <footer className={styles.footer}>{t('footer')}</footer>
        </div>
    )
}
`

const SWITCHER = `'use client'

import { useLocale } from 'next-intl'
import { routing } from '@/i18n/routing'
import styles from './page.module.css'

const NAMES: Record<string, string> = ${JSON.stringify(LANGUAGE_NAMES)}

/**
 * Kiest de taal: bewaart de keuze in de cookie NEXT_LOCALE (die next-intl leest) en laadt de pagina opnieuw.
 * Bewust geen router.replace: een andere taal is een andere root layout, en die zou React dan in de browser opnieuw
 * opbouwen (het script voor licht/donker draait dan niet en React meldt "Encountered a script tag").
 */
export function LanguageSwitcher({ label }: { label: string }) {
    const locale = useLocale()

    const choose = (next: string) => {
        document.cookie = \`NEXT_LOCALE=\${next}; path=/; max-age=31536000; samesite=lax\`
        window.location.reload()
    }

    return (
        <select
            className={styles.select}
            aria-label={label}
            title={label}
            data-testid='language'
            value={locale}
            onChange={event => choose(event.target.value)}
        >
            {routing.locales.map(code => (
                <option key={code} value={code}>
                    {NAMES[code]}
                </option>
            ))}
        </select>
    )
}
`

/**
 * De stijlkeuze (de kleurthema's van ProjectX UI). Met ProjectX UI via useTheme() van de UI (die onthoudt de keuze);
 * zonder UI zet hij data-palette op <html> en bewaart hij de keuze zelf (zelfde sleutel als de UI).
 */
const paletteSwitcher = ({ ui, palette }) =>
    ui
        ? `'use client'

import { useTheme } from '@/components/ui/theme'
import styles from './page.module.css'

const PALETTES = ${JSON.stringify(PALETTE_OPTIONS)}

/** Kiest de stijl (kleuren en lettertype): de ThemeProvider van ProjectX UI onthoudt de keuze. */
export function PaletteSwitcher({ label }: { label: string }) {
    const { palette, setPalette } = useTheme()

    return (
        <select
            className={styles.select}
            aria-label={label}
            title={label}
            data-testid='palette'
            value={palette}
            onChange={event => setPalette(event.target.value)}
        >
            {PALETTES.map(({ value, label }) => (
                <option key={value} value={value}>
                    {label}
                </option>
            ))}
        </select>
    )
}
`
        : `'use client'

import { useSyncExternalStore } from 'react'
import styles from './page.module.css'

const PALETTES = ${JSON.stringify(PALETTE_OPTIONS)}
const DEFAULT_PALETTE = '${palette}'
const STORAGE_KEY = '${PALETTE_STORAGE_KEY}'

/** Volgt data-palette op <html> (het script in layout.tsx zet daar de bewaarde stijl). */
function subscribe(onChange: () => void) {
    const observer = new MutationObserver(onChange)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] })
    return () => observer.disconnect()
}
const current = () => document.documentElement.dataset.palette ?? DEFAULT_PALETTE

/** Kiest de stijl (kleuren en lettertype) en onthoudt de keuze. De kleuren van alle stijlen staan in globals.css. */
export function PaletteSwitcher({ label }: { label: string }) {
    const palette = useSyncExternalStore(subscribe, current, () => DEFAULT_PALETTE)

    const choose = (next: string) => {
        document.documentElement.dataset.palette = next
        try {
            localStorage.setItem(STORAGE_KEY, next)
        } catch {
            // localStorage kan geblokkeerd zijn: dan geldt de keuze alleen voor deze pagina
        }
    }

    return (
        <select
            className={styles.select}
            aria-label={label}
            title={label}
            data-testid='palette'
            value={palette}
            onChange={event => choose(event.target.value)}
        >
            {PALETTES.map(({ value, label }) => (
                <option key={value} value={value}>
                    {label}
                </option>
            ))}
        </select>
    )
}
`

/** De knop licht/donker. Met ProjectX UI die van de UI, anders een eigen knop (zelfde sleutel in localStorage). */
const toggle = ({ ui }) =>
    ui
        ? `'use client'

import { ThemeToggle as UiThemeToggle } from '@/components/ui/theme'

/** De knop licht/donker van ProjectX UI (onthoudt de keuze via de ThemeProvider in layout.tsx). */
export function ThemeToggle({ label }: { label: string }) {
    return <UiThemeToggle aria-label={label} title={label} data-testid='theme-toggle' />
}
`
        : `'use client'

import styles from './page.module.css'

const STORAGE_KEY = '${THEME_STORAGE_KEY}'

/** Wisselt tussen licht en donker en onthoudt de keuze. Zonder keuze volgt de pagina het systeem. */
export function ThemeToggle({ label }: { label: string }) {
    const toggle = () => {
        const root = document.documentElement
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
        root.setAttribute('data-theme', next)
        try {
            localStorage.setItem(STORAGE_KEY, next)
        } catch {
            // localStorage kan geblokkeerd zijn: dan geldt de keuze alleen voor deze pagina
        }
    }

    return (
        <button
            type='button'
            className={styles.iconButton}
            aria-label={label}
            title={label}
            data-testid='theme-toggle'
            onClick={toggle}
        >
            ${svg(ICONS.sun, 'sun')}
            ${svg(ICONS.moon, 'moon')}
        </button>
    )
}
`

/**
 * globals.css: met ProjectX UI komen de kleuren uit de UI (die stap zet de imports erbij); zonder UI schrijft de CLI
 * de kleuren van de gekozen stijl zelf, in licht en donker.
 */
export function globalsCss({ tailwind, ui, palette }) {
    const parts = []
    if (tailwind) parts.push('@import "tailwindcss";\n')
    if (ui) parts.push('/* De kleuren en het lettertype komen uit ProjectX UI (data-palette en data-theme op <html>) */\n')
    else parts.push(...(tailwind ? [TAILWIND_THEME] : []), themeCss(palette), BASE_CSS)
    return parts.join('\n')
}

/** Alle bestanden die next-intl en de startpagina in de frontend zetten (paden vanaf ./frontend). */
export function intlFiles({ tailwind = false, ui = false, palette = PALETTES[0].id, backend = false } = {}) {
    const messages = locale => (ui ? { ...MESSAGES[locale], app: SHELL_MESSAGES[locale] } : MESSAGES[locale])
    // Met ProjectX UI (verplicht in de wizard): de schil van Pasport rond elke pagina, met Instellingen voor thema,
    // stijl en taal. Zonder UI (alleen nog voor oudere aanroepen): de losse startpagina met de keuzes erop.
    const starter = ui
        ? shellFiles({ backend })
        : {
              'src/app/[locale]/page.tsx': page({ backend }),
              'src/app/[locale]/page.module.css': starterCss({ module: true }),
              'src/app/[locale]/language-switcher.tsx': SWITCHER,
              'src/app/[locale]/palette-switcher.tsx': paletteSwitcher({ ui, palette }),
              'src/app/[locale]/theme-toggle.tsx': toggle({ ui }),
              ...(backend ? { 'src/app/[locale]/backend-status.tsx': BACKEND_STATUS } : {})
          }
    return {
        'src/i18n/routing.ts': ROUTING,
        'src/i18n/request.ts': REQUEST,
        'src/i18n/navigation.ts': NAVIGATION,
        'src/proxy.ts': PROXY,
        'src/app/globals.css': globalsCss({ tailwind, ui, palette }),
        'src/app/[locale]/layout.tsx': layout({ ui, palette }),
        ...starter,
        ...(backend ? { 'src/lib/api.ts': API_TS } : {}),
        ...Object.fromEntries(
            LOCALES.map(locale => [`messages/${locale}.json`, JSON.stringify(messages(locale), null, 4) + '\n'])
        )
    }
}


/** De bestanden van create-next-app die door [locale] vervangen worden. */
export const REPLACED = ['src/app/layout.tsx', 'src/app/page.tsx', 'src/app/page.module.css']

/** Zet de plugin van next-intl rond de config van create-next-app (de rest van die config blijft staan). */
export function patchNextConfig(content) {
    if (content.includes('next-intl/plugin')) return content
    const withImport = `import createNextIntlPlugin from 'next-intl/plugin'\n${content}`
    const patched = withImport.replace(
        /export default nextConfig;?/,
        "const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')\n\nexport default withNextIntl(nextConfig)"
    )
    if (patched === withImport)
        throw new Error('next.config.ts heeft geen "export default nextConfig": kan next-intl niet toevoegen')
    return patched
}

/** De stap: next-intl installeren, de app op vier talen zetten en de startpagina in de gekozen stijl. `root` is ./frontend. */
export function intlStep({ root, tailwind, ui = false, palette, backend = false, exec }) {
    return {
        title: `next-intl installeren (${LOCALES.map(locale => locale.toUpperCase()).join(', ')})`,
        run: async () => {
            await exec('npm', ['install', 'next-intl@latest'], { cwd: root })
            for (const rel of REPLACED) await fs.rm(path.join(root, rel), { force: true })
            await writeFiles(root, intlFiles({ tailwind, ui, palette, backend }))
            const config = path.join(root, 'next.config.ts')
            await fs.writeFile(config, patchNextConfig(await fs.readFile(config, 'utf8')))
        }
    }
}
