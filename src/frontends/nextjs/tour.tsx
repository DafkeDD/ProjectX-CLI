'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Tour } from '@/components/ui/tour'
import { usePathname, useRouter } from '@/i18n/navigation'
import { APP_NAV } from '@/lib/nav'

/** Eén stap van de rondleiding. */
export interface TourStop {
    id: string
    title: string
    content: string
    /** CSS-selector van wat uitgelicht wordt; leeg: een kaartje in het midden. */
    target?: string
    /** De plaats van de stap (een pagina of een tabblad): de rondleiding gaat er zelf naartoe. Leeg: waar je bent. */
    at?: string
}

/** Zo lang wacht een stap op zijn element (een pagina laadt eerst haar gegevens); daarna staat het kaartje in het midden. */
const WAIT_MS = 4000
const MARK = 'data-tour-now'

/** Het element dat echt in beeld is: Next houdt een vorige pagina soms verborgen in het document. */
const visible = (selector: string) =>
    [...document.querySelectorAll(selector)].find(element => element.getClientRects().length > 0)

const unmark = () => document.querySelectorAll(`[${MARK}]`).forEach(element => element.removeAttribute(MARK))

/**
 * De rondleiding, verplicht in elke app van ProjectX (DESIGN.md): vanzelf bij het eerste bezoek (met aanmelden: bij de eerste
 * aanmelding), altijd over te slaan
 * (knop, kruisje, Escape) en opnieuw te starten via het accountmenu. Ze loopt zelf door de plaatsen van de app en licht
 * telkens uit waarover het gaat. Tonen = ze start; `onClose` komt na afronden én na overslaan.
 */
export function AppTour({
    stops,
    place,
    onGo,
    onClose
}: {
    /** De stappen; een vaste lijst (useMemo), anders meet de rondleiding telkens opnieuw */
    stops: TourStop[]
    /** Waar de gebruiker nu is (vergelijkbaar met `at`) */
    place: string
    onGo: (at: string) => void
    onClose: () => void
}) {
    const t = useTranslations('app.tour')
    // De gevraagde stap, en de stap die in beeld is: die volgt pas als de plaats en het element er zijn
    const [index, setIndex] = useState(0)
    const [shown, setShown] = useState<number | null>(null)
    const cards = useMemo(
        () => stops.map(({ title, content, target }) => ({ title, content, target: target && `[${MARK}]` })),
        [stops]
    )

    const { at, target } = stops[Math.min(index, stops.length - 1)]
    const away = !!at && at !== place
    useEffect(() => {
        if (away) return onGo(at)
        const began = Date.now()
        let frame = 0
        const find = () => {
            const element = target ? visible(target) : undefined
            if (target && !element && Date.now() - began < WAIT_MS) {
                frame = requestAnimationFrame(find)
                return
            }
            unmark()
            element?.setAttribute(MARK, '')
            setShown(index)
        }
        frame = requestAnimationFrame(find)
        return () => cancelAnimationFrame(frame)
    }, [away, at, target, index, onGo])
    useEffect(() => unmark, [])

    return (
        <Tour
            steps={cards}
            open={shown !== null}
            onOpenChange={onClose}
            step={shown ?? 0}
            onStepChange={setIndex}
            showProgress={false}
            nextLabel={t('next')}
            prevLabel={t('previous')}
            finishLabel={t('finish')}
            skipLabel={t('skip')}
            data-testid='tour'
        />
    )
}

/** De rondleiding van deze app: elke pagina in de zijbalk (APP_NAV), en dan de bovenbalk. De teksten: app.tour.steps. */
export function FrameTour({ onClose }: { onClose: () => void }) {
    const t = useTranslations('app.tour')
    const router = useRouter()
    const pathname = usePathname()
    const stops = useMemo(() => {
        const stop = (id: string, more: Partial<TourStop> = {}): TourStop => ({
            id,
            title: t(`steps.${id}.title`),
            content: t(`steps.${id}.body`),
            ...more
        })
        return [
            stop('welcome'),
            ...APP_NAV.map(item => stop(item.label, { at: item.href, target: '[data-tour="page"] h1' })),
            ...['search', 'bell', 'account'].map(id => stop(id, { target: `[data-tour="${id}"]` })),
            stop('done', { at: APP_NAV[0].href })
        ]
    }, [t])
    const go = useCallback((href: string) => router.push(href), [router])
    return <AppTour stops={stops} place={pathname} onGo={go} onClose={onClose} />
}
