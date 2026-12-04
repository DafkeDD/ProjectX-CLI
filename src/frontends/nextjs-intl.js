import fs from 'node:fs/promises'
import path from 'node:path'
import { writeFiles } from '../files.js'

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
            language: 'Language'
        }
    },
    nl: {
        metadata: { title: 'ProjectX', description: 'Gemaakt met ProjectX CLI' },
        home: {
            title: 'Welkom bij ProjectX',
            intro: 'Je Next.js-frontend staat klaar, in vier talen. Pas src/app/[locale]/page.tsx aan om te beginnen.',
            language: 'Taal'
        }
    },
    fr: {
        metadata: { title: 'ProjectX', description: 'Créé avec ProjectX CLI' },
        home: {
            title: 'Bienvenue sur ProjectX',
            intro: 'Votre frontend Next.js est prêt, en quatre langues. Modifiez src/app/[locale]/page.tsx pour commencer.',
            language: 'Langue'
        }
    },
    de: {
        metadata: { title: 'ProjectX', description: 'Erstellt mit ProjectX CLI' },
        home: {
            title: 'Willkommen bei ProjectX',
            intro: 'Dein Next.js-Frontend ist bereit, in vier Sprachen. Bearbeite src/app/[locale]/page.tsx, um loszulegen.',
            language: 'Sprache'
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

const LAYOUT = `import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { hasLocale, NextIntlClientProvider } from 'next-intl'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { routing } from '@/i18n/routing'
import '../globals.css'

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
        <html lang={locale}>
            <body>
                <NextIntlClientProvider>{children}</NextIntlClientProvider>
            </body>
        </html>
    )
}
`

const cls = (tailwind, tw, css) => (tailwind ? `className='${tw}'` : `className={styles.${css}}`)

const page = ({ tailwind }) => `import { useTranslations } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'
import { use } from 'react'
import { LanguageSwitcher } from './language-switcher'
${tailwind ? '' : "import styles from './page.module.css'\n"}
export default function Home({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = use(params)
    setRequestLocale(locale)
    const t = useTranslations('home')

    return (
        <main ${cls(tailwind, 'mx-auto max-w-2xl px-6 py-24', 'main')}>
            <h1 ${cls(tailwind, 'text-4xl font-bold tracking-tight', 'title')}>{t('title')}</h1>
            <p ${cls(tailwind, 'mt-4 text-lg opacity-75', 'intro')}>{t('intro')}</p>
            <LanguageSwitcher label={t('language')} />
        </main>
    )
}
`

const switcher = ({ tailwind }) => `'use client'

import { useLocale } from 'next-intl'
import { useTransition } from 'react'
import { usePathname, useRouter } from '@/i18n/navigation'
import { routing } from '@/i18n/routing'
${tailwind ? '' : "import styles from './page.module.css'\n"}
const NAMES: Record<string, string> = ${JSON.stringify(LANGUAGE_NAMES)}

/** Kiest de taal: next-intl bewaart de keuze in de cookie NEXT_LOCALE. */
export function LanguageSwitcher({ label }: { label: string }) {
    const locale = useLocale()
    const router = useRouter()
    const pathname = usePathname()
    const [pending, startTransition] = useTransition()

    return (
        <label ${cls(tailwind, 'mt-8 flex items-center gap-3 text-sm', 'language')}>
            {label}
            <select
                ${cls(tailwind, 'rounded-lg border border-current bg-transparent px-3 py-2', 'select')}
                value={locale}
                disabled={pending}
                onChange={event => startTransition(() => router.replace(pathname, { locale: event.target.value }))}
            >
                {routing.locales.map(code => (
                    <option key={code} value={code}>
                        {NAMES[code]}
                    </option>
                ))}
            </select>
        </label>
    )
}
`

const PAGE_CSS = `.main {
    max-width: 42rem;
    margin: 0 auto;
    padding: 6rem 1.5rem;
}

.title {
    font-size: 2.25rem;
    margin: 0;
}

.intro {
    margin-top: 1rem;
    font-size: 1.125rem;
    opacity: 0.75;
}

.language {
    margin-top: 2rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.875rem;
}

.select {
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
    border: 1px solid currentColor;
    background: transparent;
    color: inherit;
    font: inherit;
}
`

/** Alle bestanden die next-intl in de frontend zet (paden vanaf ./frontend). */
export function intlFiles({ tailwind }) {
    return {
        'src/i18n/routing.ts': ROUTING,
        'src/i18n/request.ts': REQUEST,
        'src/i18n/navigation.ts': NAVIGATION,
        'src/proxy.ts': PROXY,
        'src/app/[locale]/layout.tsx': LAYOUT,
        'src/app/[locale]/page.tsx': page({ tailwind }),
        'src/app/[locale]/language-switcher.tsx': switcher({ tailwind }),
        ...(tailwind ? {} : { 'src/app/[locale]/page.module.css': PAGE_CSS }),
        ...Object.fromEntries(
            LOCALES.map(locale => [`messages/${locale}.json`, JSON.stringify(MESSAGES[locale], null, 4) + '\n'])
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

/** De stap: next-intl installeren en de app op vier talen zetten. `root` is ./frontend. */
export function intlStep({ root, tailwind, exec }) {
    return {
        title: `next-intl installeren (${LOCALES.map(locale => locale.toUpperCase()).join(', ')})`,
        run: async () => {
            await exec('npm', ['install', 'next-intl@latest'], { cwd: root })
            for (const rel of REPLACED) await fs.rm(path.join(root, rel), { force: true })
            await writeFiles(root, intlFiles({ tailwind }))
            const config = path.join(root, 'next.config.ts')
            await fs.writeFile(config, patchNextConfig(await fs.readFile(config, 'utf8')))
        }
    }
}
