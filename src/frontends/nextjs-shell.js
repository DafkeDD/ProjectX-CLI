import { BACKEND_KEYS, GITHUB_URL } from '../starter.js'

/**
 * De schil van elke Next.js-app (met ProjectX UI, verplicht): dezelfde als Pasport. Links een zijbalk (in te klappen tot
 * iconen met de hamburgerknop, op een gsm een menu), boven een balk met de titel, het belletje met de meldingen en
 * rechts het account (met een backend die aanmelden kent: naam, e-mail en afmelden) en Instellingen (thema, stijl en
 * taal in één venster). De layout zet elke pagina in de schil; check:design kijkt dat na.
 *
 * Alles in de componenten van ProjectX UI en de tokens, zonder Tailwind-klassen (de app kan ook zonder Tailwind).
 */

import { TOUR_MESSAGES, tourFiles } from './nextjs-tour.js'

/** De teksten van de schil (namespace "app"), in elke taal dezelfde sleutels. */
export const SHELL_MESSAGES = {
    en: {
        name: 'ProjectX',
        tour: TOUR_MESSAGES.en,
        nav: { overview: 'Overview' },
        toggleSidebar: 'Collapse or expand the sidebar',
        search: { placeholder: 'Search…', empty: 'Nothing found', pages: 'Pages' },
        notifications: {
            title: 'Notifications',
            unread: '{count} unread notifications',
            markAllRead: 'Mark all as read',
            empty: 'No notifications yet'
        },
        settings: {
            open: 'Settings',
            title: 'Settings',
            intro: 'How the app looks and in which language, in this browser.',
            appearance: 'Appearance',
            appearanceIntro: 'Light, dark or the same as your system.',
            themes: { light: 'Light', dark: 'Dark', system: 'System' },
            style: 'Style',
            styleIntro: 'The colours and the font.',
            language: 'Language',
            languageIntro: 'The language of the app.',
            cancel: 'Cancel',
            save: 'Save'
        },
        account: { menu: 'User menu', signIn: 'Sign in', signOut: 'Sign out' },
        demo: {
            left: '{days, plural, one {# day} other {# days}} of demo left for {tenant}.',
            ended: 'The demo for {tenant} has ended. You can still view everything, but no longer add or change anything. Buy a licence to keep using the app.',
            buy: 'Buy a licence'
        }
    },
    nl: {
        name: 'ProjectX',
        tour: TOUR_MESSAGES.nl,
        nav: { overview: 'Overzicht' },
        toggleSidebar: 'Zijbalk in- of uitklappen',
        search: { placeholder: 'Zoeken…', empty: 'Niets gevonden', pages: "Pagina's" },
        notifications: {
            title: 'Meldingen',
            unread: '{count} ongelezen meldingen',
            markAllRead: 'Alles gelezen',
            empty: 'Nog geen meldingen'
        },
        settings: {
            open: 'Instellingen',
            title: 'Instellingen',
            intro: 'Hoe de app eruitziet en in welke taal, in deze browser.',
            appearance: 'Weergave',
            appearanceIntro: 'Licht, donker of zoals je systeem.',
            themes: { light: 'Licht', dark: 'Donker', system: 'Systeem' },
            style: 'Stijl',
            styleIntro: 'De kleuren en het lettertype.',
            language: 'Taal',
            languageIntro: 'De taal van de app.',
            cancel: 'Annuleren',
            save: 'Opslaan'
        },
        account: { menu: 'Gebruikersmenu', signIn: 'Aanmelden', signOut: 'Afmelden' },
        demo: {
            left: 'Nog {days, plural, one {# dag} other {# dagen}} demo voor {tenant}.',
            ended: 'De demo voor {tenant} is afgelopen. Je kunt alles nog bekijken, maar niets meer toevoegen of wijzigen. Koop een licentie om de app verder te gebruiken.',
            buy: 'Licentie kopen'
        }
    },
    fr: {
        name: 'ProjectX',
        tour: TOUR_MESSAGES.fr,
        nav: { overview: 'Aperçu' },
        toggleSidebar: 'Replier ou déplier la barre latérale',
        search: { placeholder: 'Rechercher…', empty: 'Aucun résultat', pages: 'Pages' },
        notifications: {
            title: 'Notifications',
            unread: '{count} notifications non lues',
            markAllRead: 'Tout marquer comme lu',
            empty: 'Pas encore de notifications'
        },
        settings: {
            open: 'Paramètres',
            title: 'Paramètres',
            intro: "L'apparence de l'app et sa langue, dans ce navigateur.",
            appearance: 'Apparence',
            appearanceIntro: 'Clair, sombre ou comme votre système.',
            themes: { light: 'Clair', dark: 'Sombre', system: 'Système' },
            style: 'Style',
            styleIntro: 'Les couleurs et la police.',
            language: 'Langue',
            languageIntro: "La langue de l'app.",
            cancel: 'Annuler',
            save: 'Enregistrer'
        },
        account: { menu: 'Menu utilisateur', signIn: 'Se connecter', signOut: 'Se déconnecter' },
        demo: {
            left: 'Encore {days, plural, one {# jour} other {# jours}} de démo pour {tenant}.',
            ended: "La démo pour {tenant} est terminée. Vous pouvez encore tout consulter, mais plus rien ajouter ni modifier. Achetez une licence pour continuer à utiliser l'application.",
            buy: 'Acheter une licence'
        }
    },
    de: {
        name: 'ProjectX',
        tour: TOUR_MESSAGES.de,
        nav: { overview: 'Übersicht' },
        toggleSidebar: 'Seitenleiste ein- oder ausklappen',
        search: { placeholder: 'Suchen…', empty: 'Nichts gefunden', pages: 'Seiten' },
        notifications: {
            title: 'Benachrichtigungen',
            unread: '{count} ungelesene Benachrichtigungen',
            markAllRead: 'Alle als gelesen markieren',
            empty: 'Noch keine Benachrichtigungen'
        },
        settings: {
            open: 'Einstellungen',
            title: 'Einstellungen',
            intro: 'Wie die App aussieht und in welcher Sprache, in diesem Browser.',
            appearance: 'Darstellung',
            appearanceIntro: 'Hell, dunkel oder wie Ihr System.',
            themes: { light: 'Hell', dark: 'Dunkel', system: 'System' },
            style: 'Stil',
            styleIntro: 'Die Farben und die Schriftart.',
            language: 'Sprache',
            languageIntro: 'Die Sprache der App.',
            cancel: 'Abbrechen',
            save: 'Speichern'
        },
        account: { menu: 'Benutzermenü', signIn: 'Anmelden', signOut: 'Abmelden' },
        demo: {
            left: 'Noch {days, plural, one {# Tag} other {# Tage}} Demo für {tenant}.',
            ended: 'Die Demo für {tenant} ist beendet. Sie können alles noch ansehen, aber nichts mehr hinzufügen oder ändern. Kaufen Sie eine Lizenz, um die App weiter zu nutzen.',
            buy: 'Lizenz kaufen'
        }
    }
}

const NAV_TS = `import type { IconName } from '@/components/ui/icon'

/**
 * De pagina's in de zijbalk. Een nieuwe pagina: een regel hier, met in messages/*.json (in elke taal) de tekst
 * app.nav.<label> en haar stap in de rondleiding: app.tour.steps.<label> (title en body). De layout zet elke pagina in
 * de schil (AppFrame).
 */
export const APP_NAV: { href: string; icon: IconName; label: string }[] = [
    { href: '/', icon: 'dashboard', label: 'overview' }
]
`

const NOTIFICATIONS_TS = `'use client'

import { useCallback, useEffect, useState } from 'react'

const EVENT = 'app:notification'

/** Eén melding in het belletje. De tekst staat al in de juiste taal (maak hem met useTranslations). */
export interface AppNotification {
    id: string
    title: string
    body?: string
    /** ISO-datum */
    createdAt: string
    read: boolean
    /** Waar een klik naartoe gaat (een pad in de app) */
    href?: string
}

/**
 * Een melding in het belletje zetten, van overal in de app (bv. na een geslaagde actie). De tests gebruiken hetzelfde
 * event (app:notification), zodat het belletje met meldingen getest is.
 */
export function notify(notification: Pick<AppNotification, 'title'> & Partial<AppNotification>) {
    const detail: AppNotification = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        read: false,
        ...notification
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail }))
}

/**
 * De meldingen van het belletje. Nog leeg: koppel hier je eigen bron (bv. GET /api/notifications van je backend) en
 * zet ze in de state, of roep notify() op. Het belletje toont het aantal ongelezen en de lijst; markRead en markAllRead
 * zetten ze op gelezen.
 */
export function useNotifications() {
    const [items, setItems] = useState<AppNotification[]>([])
    useEffect(() => {
        const add = (event: Event) => {
            const item = (event as CustomEvent<AppNotification>).detail
            setItems(current => (current.some(other => other.id === item.id) ? current : [item, ...current]))
        }
        window.addEventListener(EVENT, add)
        return () => window.removeEventListener(EVENT, add)
    }, [])
    const markRead = useCallback(
        (id: string) => setItems(current => current.map(item => (item.id === id ? { ...item, read: true } : item))),
        []
    )
    const markAllRead = useCallback(() => setItems(current => current.map(item => ({ ...item, read: true }))), [])
    return { items, markRead, markAllRead }
}
`

const FRAME_CSS = `/* De schil van de app: alleen tokens (var(--...)), zodat licht, donker en elke stijl vanzelf werken. */
.iconButton {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex: none;
    border: 0;
    border-radius: var(--r-sm, 8px);
    background: transparent;
    color: var(--text-2);
    cursor: pointer;
}

.iconButton:hover {
    background: var(--surface-3);
    color: var(--text);
}

/* Het belletje en het account, om ze in de rondleiding uit te lichten */
.tourSlot {
    display: flex;
    align-items: center;
    flex: none;
}

/* Het zoekveld: in het midden tussen de titel en het belletje, breed op een groot scherm, een vergrootglas op een gsm */
.searchSlot {
    flex: 1;
    min-width: 0;
    display: flex;
    justify-content: center;
    padding: 0 16px;
}

.searchWide {
    width: 100%;
    max-width: 440px;
}

.searchNarrow {
    display: none;
}

@media (max-width: 640px) {
    .searchSlot {
        justify-content: flex-end;
        padding: 0;
    }

    /* !important: de knop van ProjectX UI zet zelf display */
    .searchWide {
        display: none !important;
    }

    .searchNarrow {
        display: grid;
    }
}

/* De hamburgerknop: alleen op een breed scherm (op een gsm opent de Topbar zelf het menu) */
.toggle {
    margin-left: -6px;
}

@media (max-width: 860px) {
    .toggle {
        display: none;
    }
}

.title {
    font-weight: 600;
    color: var(--text);
}


.panel {
    width: 344px;
    max-width: calc(100vw - 24px);
    overflow: hidden;
}

.panelHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border);
    font-size: 14px;
    font-weight: 600;
}

.list {
    max-height: 380px;
    overflow-y: auto;
}

.item {
    display: flex;
    gap: 12px;
    width: 100%;
    padding: 12px 16px;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.item:last-child {
    border-bottom: 0;
}

.item:hover {
    background: var(--surface-hover, var(--surface-2));
}

.item[data-unread] {
    background: var(--accent-tint);
}

.itemBody {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
}

.itemTitle {
    font-size: 13px;
    font-weight: 600;
}

.itemText {
    font-size: 12.5px;
    color: var(--text-2);
}

.itemTime {
    font-size: 11.5px;
    color: var(--text-3);
}

/* De bel van ProjectX UI zonder rand of vlak, zoals de andere knoppen in de bovenbalk */
.bell {
    border-color: transparent;
    background: transparent;
    color: var(--text-2);
}

.bell:hover {
    background: var(--surface-3);
    color: var(--text);
}

/* Het account rechtsboven: naam en e-mail, de avatar en een pijltje (op een gsm alleen de avatar) */
.user {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px 4px 8px;
    border: 0;
    border-radius: var(--r-md, 10px);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
}

.user:hover {
    background: var(--surface-3);
}

.userText {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
    min-width: 0;
}

.userName {
    font-size: 13.5px;
    font-weight: 600;
}

.userEmail {
    font-size: 12px;
    color: var(--text-3);
}

.userChevron {
    color: var(--text-3);
}

@media (max-width: 640px) {
    .userText,
    .userChevron {
        display: none;
    }
}

.who {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px 10px;
}

.whoText {
    min-width: 0;
}

.whoName {
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
}

.whoEmail {
    font-size: 13px;
    color: var(--text-2);
    overflow: hidden;
    text-overflow: ellipsis;
}

.sections {
    display: flex;
    flex-direction: column;
}

.section {
    padding: 20px 0;
    border-top: 1px solid var(--border);
}

.section:first-child {
    padding-top: 0;
    border-top: 0;
}

.section:last-child {
    padding-bottom: 0;
}

.sectionTitle {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
}

.sectionIntro {
    margin: 4px 0 16px;
    font-size: 14px;
    color: var(--text-3);
}

.choices {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
}

.choicesTwo {
    grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (max-width: 560px) {
    .choices {
        grid-template-columns: minmax(0, 1fr);
    }

    .choicesTwo {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

.choiceLabel {
    display: inline-flex;
    align-items: center;
    gap: 8px;
}
`

const FRAME_TEMPLATE = `'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AppMain, AppShell, Content, Topbar, useShell } from '@/components/ui/app-shell'
import { Icon } from '@/components/ui/icon'
import { Sidebar, SidebarBrand, SidebarItem, SidebarNav } from '@/components/ui/sidebar'
import { Link, usePathname } from '@/i18n/navigation'
import { APP_NAV } from '@/lib/nav'
import { useTour } from '@/lib/tour'
import { AccountMenu } from './account-menu'
__DEMO_IMPORT__import { NotificationBell } from './notification-bell'
import { SearchField } from './search-field'
import { FrameTour } from './tour'
import styles from './app-frame.module.css'

const COLLAPSED_KEY = 'app-sidebar-collapsed'

/**
 * De schil rond elke pagina (in src/app/[locale]/layout.tsx), dezelfde in elke app van ProjectX: de zijbalk met
 * APP_NAV (src/lib/nav.ts), de bovenbalk met de hamburgerknop, de titel, het zoekveld (Ctrl K), het belletje en het
 * account met Instellingen.
 */
export function AppFrame({ children }: { children: React.ReactNode }) {
    const t = useTranslations('app')
    const pathname = usePathname()
    // Ingeklapt (alleen de iconen) of niet: deze browser onthoudt het
    const [collapsed, setCollapsed] = useState(false)
    useEffect(() => setCollapsed(localStorage.getItem(COLLAPSED_KEY) === '1'), [])
    const collapse = (next: boolean) => {
        setCollapsed(next)
        localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0')
    }
    const current = APP_NAV.find(item => item.href === pathname) ?? APP_NAV[0]
    const tour = useTour()

    return (
        <AppShell collapsed={collapsed} onCollapsedChange={collapse}>
            <CloseMenuOnNavigate />
            <Sidebar hideCollapse tooltipTone='accent' data-testid='sidebar'>
                <SidebarBrand logo={<Icon name='layers' />} name={t('name')} />
                <SidebarNav>
                    {APP_NAV.map(item => (
                        <SidebarItem
                            key={item.href}
                            asChild
                            icon={<Icon name={item.icon} />}
                            active={item.href === current.href}
                            data-testid={'nav-' + item.label}
                        >
                            <Link href={item.href}>{t('nav.' + item.label)}</Link>
                        </SidebarItem>
                    ))}
                </SidebarNav>
            </Sidebar>
            <AppMain>
                <Topbar>
                    <SidebarToggle />
                    <span className={styles.title} data-testid='topbar-title'>
                        {t('nav.' + current.label)}
                    </span>
                    {/* Het zoekveld in het midden, tussen de titel en het belletje */}
                    <div className={styles.searchSlot} data-tour='search'>
                        <SearchField />
                    </div>
                    <div className={styles.tourSlot} data-tour='bell'>
                        <NotificationBell />
                    </div>
                    <div className={styles.tourSlot} data-tour='account'>
                        <AccountMenu onTour={tour.start} />
                    </div>
                </Topbar>
                <Content data-tour='page'>
                    __DEMO_BANNER__{children}
                </Content>
            </AppMain>
            {tour.open && <FrameTour onClose={tour.close} />}
        </AppShell>
    )
}

/** De hamburgerknop links in de bovenbalk: klapt de zijbalk in en uit. */
function SidebarToggle() {
    const t = useTranslations('app')
    const { collapsed, setCollapsed } = useShell()
    return (
        <button
            type='button'
            className={styles.iconButton + ' ' + styles.toggle}
            aria-label={t('toggleSidebar')}
            title={t('toggleSidebar')}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
            data-testid='sidebar-toggle'
        >
            <Icon name='menu' size={20} />
        </button>
    )
}

/** Op een gsm: na een klik in het menu gaat het menu weer dicht. */
function CloseMenuOnNavigate() {
    const pathname = usePathname()
    const { setMobileOpen } = useShell()
    useEffect(() => setMobileOpen(false), [pathname, setMobileOpen])
    return null
}
`

const SEARCH_TSX = `'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
    CommandDialog,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandTrigger
} from '@/components/ui/command'
import { Icon } from '@/components/ui/icon'
import { useRouter } from '@/i18n/navigation'
import { APP_NAV } from '@/lib/nav'
import styles from './app-frame.module.css'

/**
 * Het zoekveld in de bovenbalk: Ctrl K (of ⌘K) opent het overal. Je vindt de pagina's uit APP_NAV (src/lib/nav.ts);
 * Enter of een klik gaat ernaartoe. Eigen resultaten (klanten, documenten...): een extra CommandGroup hieronder.
 */
export function SearchField() {
    const t = useTranslations('app')
    const router = useRouter()
    const [open, setOpen] = useState(false)

    function go(href: string) {
        setOpen(false)
        router.push(href)
    }

    return (
        <>
            <CommandTrigger
                placeholder={t('search.placeholder')}
                onClick={() => setOpen(true)}
                className={styles.searchWide}
                data-testid='search-open'
            />
            <button
                type='button'
                className={styles.iconButton + ' ' + styles.searchNarrow}
                aria-label={t('search.placeholder')}
                title={t('search.placeholder')}
                onClick={() => setOpen(true)}
                data-testid='search-open-mobile'
            >
                <Icon name='search' size={19} />
            </button>
            <CommandDialog
                open={open}
                onOpenChange={setOpen}
                aria-label={t('search.placeholder')}
                data-testid='search-dialog'
            >
                <CommandInput placeholder={t('search.placeholder')} data-testid='search-input' />
                <CommandList>
                    <CommandEmpty data-testid='search-empty'>{t('search.empty')}</CommandEmpty>
                    <CommandGroup heading={t('search.pages')}>
                        {APP_NAV.map(item => (
                            <CommandItem
                                key={item.href}
                                icon={<Icon name={item.icon} />}
                                onSelect={() => go(item.href)}
                                data-testid='search-result'
                            >
                                {t('nav.' + item.label)}
                            </CommandItem>
                        ))}
                    </CommandGroup>
                </CommandList>
            </CommandDialog>
        </>
    )
}
`

const BELL_TSX = `'use client'

import { useState } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Icon } from '@/components/ui/icon'
import { NotificationBell as Bell } from '@/components/ui/notification-bell'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useRouter } from '@/i18n/navigation'
import { type AppNotification, useNotifications } from '@/lib/notifications'
import styles from './app-frame.module.css'

/** Het belletje in de bovenbalk: het aantal ongelezen meldingen, en de lijst (de bron: src/lib/notifications.ts). */
export function NotificationBell() {
    const t = useTranslations('app.notifications')
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const { items, markRead, markAllRead } = useNotifications()
    const unread = items.filter(item => !item.read).length

    function choose(item: AppNotification) {
        setOpen(false)
        markRead(item.id)
        if (item.href) router.push(item.href)
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            {/* De bel van ProjectX UI (maat xs, zonder rand): het rode bolletje toont het aantal, tot 9+ */}
            <PopoverTrigger asChild>
                <Bell
                    size='xs'
                    count={unread}
                    max={9}
                    className={styles.bell}
                    aria-label={unread ? t('unread', { count: unread }) : t('title')}
                    title={t('title')}
                    data-unread={unread}
                    data-testid='notifications-bell'
                />
            </PopoverTrigger>
            <PopoverContent align='end' flush className={styles.panel} data-testid='notifications-panel'>
                <div className={styles.panelHead}>
                    <span>{t('title')}</span>
                    {unread > 0 && (
                        <Button variant='link' size='sm' onClick={markAllRead} data-testid='notifications-read-all'>
                            {t('markAllRead')}
                        </Button>
                    )}
                </div>
                <div className={styles.list}>
                    {items.length === 0 ? (
                        <EmptyState
                            size='sm'
                            icon={<Icon name='bell' />}
                            title={t('empty')}
                            data-testid='notifications-empty'
                        />
                    ) : (
                        items.map(item => (
                            <button
                                type='button'
                                key={item.id}
                                className={styles.item}
                                data-unread={item.read ? undefined : ''}
                                onClick={() => choose(item)}
                                data-testid='notification'
                            >
                                <span className={styles.itemBody}>
                                    <span className={styles.itemTitle}>{item.title}</span>
                                    {item.body && <span className={styles.itemText}>{item.body}</span>}
                                    <TimeAgo date={item.createdAt} />
                                </span>
                            </button>
                        ))
                    )}
                </div>
            </PopoverContent>
        </Popover>
    )
}

/**
 * Hoe lang geleden (bv. "5 minuten geleden"), elke 30 seconden bijgewerkt. Een eigen component: de tijd van nu mag
 * alleen in de browser gelezen worden, niet bij het vooraf bouwen van de pagina (dat meldt Next.js als fout).
 */
function TimeAgo({ date }: { date: string }) {
    const format = useFormatter()
    const now = useNow({ updateInterval: 30_000 })
    return <span className={styles.itemTime}>{format.relativeTime(new Date(date), now)}</span>
}
`

/** Zonder backend is er niemand aangemeld: rechtsboven alleen Instellingen. */
const ACCOUNT_LOCAL_TSX = `'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Icon } from '@/components/ui/icon'
import { SettingsDialog } from './settings-dialog'
import styles from './app-frame.module.css'

/**
 * Rechtsboven: Instellingen (thema, stijl en taal). Zonder backend is er (nog) geen aanmelden; voeg je er een toe,
 * zet dan hier wie aangemeld is (naam en e-mail) met afmelden, zoals in Pasport.
 */
export function AccountMenu({ onTour }: { onTour: () => void }) {
    const t = useTranslations('app')
    const [settingsOpen, setSettingsOpen] = useState(false)
    return (
        <>
            <button
                type='button'
                className={styles.iconButton}
                aria-label={t('tour.open')}
                title={t('tour.open')}
                onClick={onTour}
                data-testid='tour-open'
            >
                <Icon name='info' size={19} />
            </button>
            <button
                type='button'
                className={styles.iconButton}
                aria-label={t('settings.open')}
                title={t('settings.open')}
                onClick={() => setSettingsOpen(true)}
                data-testid='settings-open'
            >
                <Icon name='settings' size={19} />
            </button>
            <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
        </>
    )
}
`

/** Met een backend: wie aangemeld is (GET /api/auth/me, aanmelden via OIDC), met Instellingen en afmelden. */
const ACCOUNT_BACKEND_TSX = `'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Icon } from '@/components/ui/icon'
import { API_URL } from '@/lib/api'
import { SettingsDialog } from './settings-dialog'
import styles from './app-frame.module.css'

interface Me {
    name?: string
    email?: string
}

const SIGN_IN = API_URL + '/api/auth/login'
const SIGN_OUT = API_URL + '/api/auth/logout'

/**
 * Rechtsboven: wie aangemeld is (naam en e-mail) met Instellingen en afmelden, zoals in Pasport. De backend weet wie
 * er aangemeld is (GET /api/auth/me): 401 = niet aangemeld (een knop Aanmelden); kent de backend geen aanmelden, dan
 * alleen Instellingen.
 */
export function AccountMenu({ onTour }: { onTour: () => void }) {
    const t = useTranslations('app')
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [me, setMe] = useState<Me | null>(null)
    const [signedOut, setSignedOut] = useState(false)

    useEffect(() => {
        let active = true
        fetch(API_URL + '/api/auth/me', { credentials: 'include' })
            .then(async response => {
                if (!active) return
                if (response.ok) setMe((await response.json()) as Me)
                else if (response.status === 401) setSignedOut(true)
            })
            .catch(() => undefined)
        return () => {
            active = false
        }
    }, [])

    const settings = <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />

    if (!me)
        return (
            <>
                {signedOut && (
                    <Button size='sm' asChild data-testid='account-sign-in'>
                        <a href={SIGN_IN}>{t('account.signIn')}</a>
                    </Button>
                )}
                {!signedOut && (
                    <button
                        type='button'
                        className={styles.iconButton}
                        aria-label={t('tour.open')}
                        title={t('tour.open')}
                        onClick={onTour}
                        data-testid='tour-open'
                    >
                        <Icon name='info' size={19} />
                    </button>
                )}
                <button
                    type='button'
                    className={styles.iconButton}
                    aria-label={t('settings.open')}
                    title={t('settings.open')}
                    onClick={() => setSettingsOpen(true)}
                    data-testid='settings-open'
                >
                    <Icon name='settings' size={19} />
                </button>
                {settings}
            </>
        )

    const name = me.name || me.email || ''
    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger className={styles.user} data-testid='account'>
                    <span className={styles.userText}>
                        <span className={styles.userName}>{name}</span>
                        {me.email && me.email !== name && <span className={styles.userEmail}>{me.email}</span>}
                    </span>
                    <span className='sr-only'>{t('account.menu')}</span>
                    <Avatar name={name} size={34} />
                    <Icon name='chevronDown' size={15} className={styles.userChevron} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' minWidth={240}>
                    <div className={styles.who}>
                        <Avatar name={name} size={36} />
                        <div className={styles.whoText}>
                            <div className={styles.whoName}>{name}</div>
                            {me.email && (
                                <div className={styles.whoEmail} data-testid='account-email'>
                                    {me.email}
                                </div>
                            )}
                        </div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        icon={<Icon name='settings' />}
                        onClick={() => setSettingsOpen(true)}
                        data-testid='account-settings'
                    >
                        {t('settings.open')}
                    </DropdownMenuItem>
                    <DropdownMenuItem icon={<Icon name='info' />} onClick={onTour} data-testid='tour-open'>
                        {t('tour.open')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem icon={<Icon name='logout' />} destructive asChild data-testid='account-sign-out'>
                        <a href={SIGN_OUT}>{t('account.signOut')}</a>
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            {settings}
        </>
    )
}
`

/** Het account rechtsboven. Met een backend vraagt het /api/auth/me (aanmelden via OIDC); anders alleen Instellingen. */
const accountTsx = ({ backend }) => (backend ? ACCOUNT_BACKEND_TSX : ACCOUNT_LOCAL_TSX)

const SETTINGS_TSX = `'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogBody,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog'
import { Icon, type IconName } from '@/components/ui/icon'
import { Radio, RadioGroup } from '@/components/ui/radio-group'
import { PALETTES, type Palette, type Theme, useTheme } from '@/components/ui/theme'
import { routing } from '@/i18n/routing'
import styles from './app-frame.module.css'

const LANGUAGES: Record<string, string> = { en: 'English', nl: 'Nederlands', fr: 'Français', de: 'Deutsch' }
const THEMES: { value: Theme; icon: IconName }[] = [
    { value: 'light', icon: 'sun' },
    { value: 'dark', icon: 'moon' },
    { value: 'system', icon: 'monitor' }
]

/** Een andere taal: in de cookie die next-intl leest, en de pagina opnieuw laden. */
function chooseLocale(locale: string) {
    document.cookie = 'NEXT_LOCALE=' + locale + '; path=/; max-age=31536000; samesite=lax'
    window.location.reload()
}

/**
 * Instellingen: Weergave (licht, donker, systeem), Stijl en Taal onder elkaar, in één venster. Thema en stijl zie je
 * meteen; Annuleren zet ze terug. Een nieuwe instelling: een sectie erbij, met haar teksten in app.settings.
 */
export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    const t = useTranslations('app.settings')
    const locale = useLocale()
    const { theme, setTheme, palette, setPalette } = useTheme()
    const [draft, setDraft] = useState({ theme, palette, locale })
    const original = useRef({ theme, palette })

    useEffect(() => {
        if (!open) return
        original.current = { theme, palette }
        setDraft({ theme, palette, locale })
        // eslint-disable-next-line react-hooks/exhaustive-deps -- alleen bij het openen
    }, [open])

    function change(next: Partial<typeof draft>) {
        if (next.theme) setTheme(next.theme)
        if (next.palette) setPalette(next.palette)
        setDraft(current => ({ ...current, ...next }))
    }

    function close(next: boolean) {
        if (!next) {
            setTheme(original.current.theme)
            setPalette(original.current.palette)
        }
        onOpenChange(next)
    }

    function save() {
        original.current = { theme: draft.theme, palette: draft.palette }
        if (draft.locale !== locale) return chooseLocale(draft.locale)
        onOpenChange(false)
    }

    const section = (id: string, icon: IconName, title: string, intro: string, body: React.ReactNode) => (
        <section className={styles.section} data-testid={'settings-' + id}>
            <h3 className={styles.sectionTitle}>
                <Icon name={icon} size={16} />
                {title}
            </h3>
            <p className={styles.sectionIntro}>{intro}</p>
            {body}
        </section>
    )

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent size='md' data-testid='settings-dialog'>
                <DialogHeader>
                    <DialogTitle>{t('title')}</DialogTitle>
                    <DialogDescription>{t('intro')}</DialogDescription>
                </DialogHeader>
                <DialogBody>
                    <div className={styles.sections}>
                        {section(
                            'appearance',
                            'monitor',
                            t('appearance'),
                            t('appearanceIntro'),
                            <RadioGroup
                                value={draft.theme}
                                onValueChange={value => change({ theme: value as Theme })}
                                name='theme'
                                className={styles.choices}
                            >
                                {THEMES.map(option => (
                                    <Radio
                                        key={option.value}
                                        card
                                        value={option.value}
                                        label={
                                            <span className={styles.choiceLabel}>
                                                <Icon name={option.icon} size={16} /> {t('themes.' + option.value)}
                                            </span>
                                        }
                                        data-testid={'settings-theme-' + option.value}
                                    />
                                ))}
                            </RadioGroup>
                        )}
                        {section(
                            'style',
                            'layers',
                            t('style'),
                            t('styleIntro'),
                            <RadioGroup
                                value={draft.palette}
                                onValueChange={value => change({ palette: value as Palette })}
                                name='palette'
                                className={styles.choices}
                            >
                                {PALETTES.map(option => (
                                    <Radio
                                        key={option.value}
                                        card
                                        value={option.value}
                                        label={option.label}
                                        data-testid={'settings-palette-' + option.value}
                                    />
                                ))}
                            </RadioGroup>
                        )}
                        {section(
                            'language',
                            'globe',
                            t('language'),
                            t('languageIntro'),
                            <RadioGroup
                                value={draft.locale}
                                onValueChange={value => change({ locale: value })}
                                name='locale'
                                className={styles.choices + ' ' + styles.choicesTwo}
                            >
                                {routing.locales.map(code => (
                                    <Radio
                                        key={code}
                                        card
                                        value={code}
                                        label={LANGUAGES[code] ?? code}
                                        data-testid={'settings-locale-' + code}
                                    />
                                ))}
                            </RadioGroup>
                        )}
                    </div>
                </DialogBody>
                <DialogFooter>
                    <Button variant='ghost' onClick={() => close(false)} data-testid='settings-cancel'>
                        {t('cancel')}
                    </Button>
                    <Button onClick={save} data-testid='settings-save'>
                        {t('save')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
`

/** De startpagina in de schil: de titel, de uitleg en de knoppen (en met een backend: of die bereikbaar is). */
const pageTsx = ({ backend }) => `import { useTranslations } from 'next-intl'
import { setRequestLocale } from 'next-intl/server'
import { use } from 'react'
import { PageHeader } from '@/components/ui/app-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
${backend ? "import { BackendStatus } from './backend-status'\n" : ''}import styles from './page.module.css'

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = use(params)
    setRequestLocale(locale)
    const t = useTranslations('home')

    return (
        <>
            <PageHeader title={t('title')} description={t('intro')} actions={<Badge tone='accent'>{t('badge')}</Badge>} />
            <Card>
                <CardContent className={styles.content}>${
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
                    />`
                        : ''
                }
                    <div className={styles.buttons}>
                        <Button asChild icon={<Icon name='externalLink' />} data-testid='home-docs'>
                            <a href='https://nextjs.org/docs' target='_blank' rel='noreferrer'>
                                {t('docs')}
                            </a>
                        </Button>
                        <Button variant='secondary' asChild data-testid='home-github'>
                            <a href='${GITHUB_URL}' target='_blank' rel='noreferrer'>
                                {t('github')}
                            </a>
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </>
    )
}
`

const PAGE_CSS = `.content {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
}
`

/** Met een backend: of hij bereikbaar is, als Badge (groen, rood of neutraal). */
const BACKEND_STATUS_TSX = `'use client'

import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { API_URL } from '@/lib/api'

type State = 'checking' | 'ok' | 'down'
type Text = State | 'databaseOk' | 'databaseDown'

/** De tekst volgt /api/health: met een database meldt die ook of de database bereikbaar is. */
const healthText = (body: { status?: string; database?: string }): Text =>
    body.database === 'down' ? 'databaseDown' : body.status !== 'ok' ? 'down' : body.database === 'ok' ? 'databaseOk' : 'ok'

const TONE = { checking: 'neutral', ok: 'green', down: 'red' } as const

export function BackendStatus({ labels }: { labels: Record<Text, string> }) {
    const [text, setText] = useState<Text>('checking')
    const state: State = text === 'databaseOk' ? 'ok' : text === 'databaseDown' ? 'down' : text

    useEffect(() => {
        let active = true
        fetch(API_URL + '/api/health')
            .then(response => response.json() as Promise<{ status?: string; database?: string }>)
            .then(body => active && setText(healthText(body)))
            .catch(() => active && setText('down'))
        return () => {
            active = false
        }
    }, [])

    return (
        <div data-testid='backend-status' data-state={state} aria-live='polite'>
            <Badge tone={TONE[state]}>{labels[text]}</Badge>
        </div>
    )
}
`

/** De schil; met een backend ook de melding van de demo bovenaan elke pagina. */
const frameTsx = ({ backend }) =>
    FRAME_TEMPLATE.replace('__DEMO_IMPORT__', backend ? "import { DemoBanner } from './demo-banner'\n" : '').replace(
        '__DEMO_BANNER__',
        backend ? '<DemoBanner />\n                    ' : ''
    )

/**
 * Een demo van de praktijk (van Pasport): hoeveel dagen nog, of dat ze afgelopen is (dan alleen nog lezen), met een
 * knop naar de winkel van Pasport om een licentie te kopen. Zonder demo (of niet aangemeld): niets.
 */
const DEMO_BANNER_TSX = `'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { API_URL } from '@/lib/api'

interface Me {
    tenant: { name: string; demoEndsAt?: string; readOnly: boolean } | null
    storeUrl: string
}

const DAY = 24 * 60 * 60 * 1000
const SPACE = { marginBottom: 20 }

export function DemoBanner() {
    const t = useTranslations('app.demo')
    const [me, setMe] = useState<Me | null>(null)
    const [now, setNow] = useState(0)

    useEffect(() => {
        fetch(API_URL + '/api/auth/me', { credentials: 'include' })
            .then(async response => {
                if (!response.ok) return
                setMe((await response.json()) as Me)
                setNow(Date.now())
            })
            .catch(() => undefined)
    }, [])

    const tenant = me?.tenant
    if (!me || !tenant || (!tenant.demoEndsAt && !tenant.readOnly)) return null
    const buy = (
        <Button size='sm' asChild data-testid='demo-buy'>
            <a href={me.storeUrl}>{t('buy')}</a>
        </Button>
    )
    if (tenant.readOnly)
        return (
            <Alert tone='amber' action={buy} style={SPACE} data-testid='demo-ended'>
                {t('ended', { tenant: tenant.name })}
            </Alert>
        )
    const days = Math.max(1, Math.ceil((Date.parse(tenant.demoEndsAt!) - now) / DAY))
    return (
        <Alert tone='blue' action={buy} style={SPACE} data-testid='demo-left'>
            {t('left', { days, tenant: tenant.name })}
        </Alert>
    )
}
`

/** Alle bestanden van de schil (paden vanaf ./frontend). */
export function shellFiles({ backend = false } = {}) {
    return {
        'src/lib/nav.ts': NAV_TS,
        'src/lib/notifications.ts': NOTIFICATIONS_TS,
        'src/components/app/app-frame.tsx': frameTsx({ backend }),
        'src/components/app/app-frame.module.css': FRAME_CSS,
        'src/components/app/notification-bell.tsx': BELL_TSX,
        'src/components/app/search-field.tsx': SEARCH_TSX,
        'src/components/app/account-menu.tsx': accountTsx({ backend }),
        'src/components/app/settings-dialog.tsx': SETTINGS_TSX,
        ...tourFiles({ backend }),
        'src/app/[locale]/page.tsx': pageTsx({ backend }),
        'src/app/[locale]/page.module.css': PAGE_CSS,
        ...(backend
            ? {
                  'src/app/[locale]/backend-status.tsx': BACKEND_STATUS_TSX,
                  'src/components/app/demo-banner.tsx': DEMO_BANNER_TSX
              }
            : {})
    }
}
