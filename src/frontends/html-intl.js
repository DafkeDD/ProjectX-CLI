/**
 * Vier talen voor de HTML-frontend (EN, NL, FR, DE), zoals next-intl bij Next.js: standaard Nederlands, anders de
 * taal van de browser, en een keuze die bewaard blijft (localStorage). Zonder pakketten en zonder server: de teksten
 * staan in js/i18n.js zelf, zodat index.html ook rechtstreeks uit de map (file://) werkt.
 *
 * In de HTML: data-i18n="home.title" zet de tekst van dat element, data-i18n-label="home.theme" zijn aria-label.
 * In JavaScript: window.i18n.t('home.hello').
 */
import { STARTER_MESSAGES } from '../starter.js'
import { DEFAULT_LOCALE, LANGUAGE_NAMES, LOCALES } from './nextjs-intl.js'

export { DEFAULT_LOCALE, LOCALES }

export const HTML_MESSAGES = {
    en: {
        metadata: { title: 'ProjectX' },
        home: {
            title: 'Welcome to ProjectX',
            intro: 'Your HTML frontend is ready, in four languages. Edit index.html and js/i18n.js to get started.',
            button: 'Click me',
            hello: 'Hello from ProjectX!',
            language: 'Language',
            docs: 'MDN web docs',
            ...STARTER_MESSAGES.en
        }
    },
    nl: {
        metadata: { title: 'ProjectX' },
        home: {
            title: 'Welkom bij ProjectX',
            intro: 'Je HTML-frontend staat klaar, in vier talen. Pas index.html en js/i18n.js aan om te beginnen.',
            button: 'Klik mij',
            hello: 'Hallo vanuit ProjectX!',
            language: 'Taal',
            docs: 'MDN-documentatie',
            ...STARTER_MESSAGES.nl
        }
    },
    fr: {
        metadata: { title: 'ProjectX' },
        home: {
            title: 'Bienvenue sur ProjectX',
            intro: 'Votre frontend HTML est prêt, en quatre langues. Modifiez index.html et js/i18n.js pour commencer.',
            button: 'Cliquez-moi',
            hello: 'Bonjour de ProjectX !',
            language: 'Langue',
            docs: 'Documentation MDN',
            ...STARTER_MESSAGES.fr
        }
    },
    de: {
        metadata: { title: 'ProjectX' },
        home: {
            title: 'Willkommen bei ProjectX',
            intro: 'Dein HTML-Frontend ist bereit, in vier Sprachen. Bearbeite index.html und js/i18n.js, um loszulegen.',
            button: 'Klick mich',
            hello: 'Hallo von ProjectX!',
            language: 'Sprache',
            docs: 'MDN-Dokumentation',
            ...STARTER_MESSAGES.de
        }
    }
}

/** js/i18n.js: de teksten, de taalkeuze en het invullen van de pagina. */
export const I18N_JS = `// Vier talen (EN, NL, FR, DE). Voeg teksten toe in elke taal met dezelfde sleutel, en zet
// data-i18n="sleutel" op het element in index.html.
const MESSAGES = ${JSON.stringify(HTML_MESSAGES, null, 4)}

const LOCALES = ${JSON.stringify(LOCALES)}
const DEFAULT_LOCALE = '${DEFAULT_LOCALE}'
const NAMES = ${JSON.stringify(LANGUAGE_NAMES)}
const STORAGE_KEY = 'locale'

/** De bewaarde keuze, anders de eerste taal van de browser die we hebben, anders Nederlands. */
function detectLocale() {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (LOCALES.includes(saved)) return saved
    for (const language of navigator.languages ?? [navigator.language]) {
        const code = String(language).slice(0, 2).toLowerCase()
        if (LOCALES.includes(code)) return code
    }
    return DEFAULT_LOCALE
}

let locale = detectLocale()

/** De tekst van een sleutel ('home.title') in de huidige taal; de sleutel zelf als hij ontbreekt. */
function t(key) {
    return key.split('.').reduce((node, part) => node?.[part], MESSAGES[locale]) ?? key
}

/** Vult alle teksten van de pagina in de huidige taal in. */
function apply() {
    document.documentElement.lang = locale
    document.title = t('metadata.title')
    for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n)
    // data-i18n-label: voor knoppen en keuzelijsten zonder zichtbare tekst (schermlezer en tooltip)
    for (const element of document.querySelectorAll('[data-i18n-label]')) {
        const text = t(element.dataset.i18nLabel)
        element.setAttribute('aria-label', text)
        element.title = text
    }
    const select = document.getElementById('language')
    if (select) select.value = locale
}

/** Kiest een taal en onthoudt die. */
function setLocale(next) {
    if (!LOCALES.includes(next)) return
    locale = next
    localStorage.setItem(STORAGE_KEY, next)
    apply()
}

// De taalkeuze vullen
const select = document.getElementById('language')
if (select) {
    for (const code of LOCALES) select.add(new Option(NAMES[code], code))
    select.addEventListener('change', event => setLocale(event.target.value))
}

apply()

window.i18n = {
    t,
    setLocale,
    get locale() {
        return locale
    },
    locales: LOCALES
}
`
