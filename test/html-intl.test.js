import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { HTML_MESSAGES, I18N_JS, LOCALES } from '../src/frontends/html-intl.js'
import { files } from '../src/frontends/html.js'

const keys = (object, prefix = '') =>
    Object.entries(object).flatMap(([key, value]) =>
        typeof value === 'object' ? keys(value, `${prefix}${key}.`) : [`${prefix}${key}`]
    )

/** Draait js/i18n.js tegen een kleine nep-pagina en geeft de toestand terug. */
function runPage({ languages = ['en-US'], saved = null, html = files({ styling: 'css' })['index.html'] } = {}) {
    const store = new Map(saved ? [['locale', saved]] : [])
    const elements = [...html.matchAll(/data-i18n="([^"]+)"/g)].map(match => ({
        dataset: { i18n: match[1] },
        textContent: ''
    }))
    const select = {
        options: [],
        value: '',
        listeners: {},
        add(option) {
            this.options.push(option)
        },
        addEventListener(type, listener) {
            this.listeners[type] = listener
        }
    }
    const document = {
        documentElement: { lang: '' },
        title: '',
        querySelectorAll: selector => (selector === '[data-i18n]' ? elements : []),
        getElementById: id => (id === 'language' ? select : null)
    }
    const window = {}
    vm.runInNewContext(I18N_JS, {
        document,
        window,
        navigator: { languages },
        localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
        Option: function (text, value) {
            this.text = text
            this.value = value
        }
    })
    const text = key => elements.find(element => element.dataset.i18n === key)?.textContent
    return { document, select, window, store, text }
}

test('elke taal heeft dezelfde sleutels, en elke data-i18n van de pagina bestaat', () => {
    const reference = keys(HTML_MESSAGES.en).sort()
    for (const locale of LOCALES) assert.deepEqual(keys(HTML_MESSAGES[locale]).sort(), reference, locale)
    for (const styling of ['css', 'tailwind'])
        for (const [, key] of files({ styling })['index.html'].matchAll(/data-i18n="([^"]+)"/g))
            assert.ok(reference.includes(key), `${styling}: ${key}`)
})

test('de taal van de browser wordt gebruikt (fr-BE wordt fr)', () => {
    const page = runPage({ languages: ['fr-BE', 'nl'] })
    assert.equal(page.document.documentElement.lang, 'fr')
    assert.equal(page.text('home.title'), HTML_MESSAGES.fr.home.title)
    assert.equal(page.select.value, 'fr')
})

test('een onbekende browsertaal geeft Nederlands', () => {
    const page = runPage({ languages: ['es-ES', 'it'] })
    assert.equal(page.document.documentElement.lang, 'nl')
    assert.equal(page.text('home.button'), HTML_MESSAGES.nl.home.button)
})

test('de taalkeuze toont de vier talen, wisselt de teksten en wordt bewaard', () => {
    const page = runPage({ languages: ['nl'] })
    assert.deepEqual(
        page.select.options.map(option => option.value),
        ['en', 'nl', 'fr', 'de']
    )
    page.select.listeners.change({ target: { value: 'de' } })
    assert.equal(page.text('home.title'), HTML_MESSAGES.de.home.title)
    assert.equal(page.store.get('locale'), 'de')
    assert.equal(page.window.i18n.t('home.hello'), HTML_MESSAGES.de.home.hello)
    // bij een volgend bezoek blijft het Duits, ook met een Engelse browser
    assert.equal(runPage({ languages: ['en'], saved: 'de' }).document.documentElement.lang, 'de')
})
