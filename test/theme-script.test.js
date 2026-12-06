import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { PALETTE_DEFAULT_KEY, PALETTE_STORAGE_KEY, THEME_SCRIPT } from '../src/palettes.js'

/** Draait THEME_SCRIPT in een nagebootste browser: <html data-palette="standaard"> en een localStorage. */
function runScript(standaard, storage) {
    const attributes = { 'data-palette': standaard }
    const documentElement = {
        style: {},
        getAttribute: name => attributes[name] ?? null,
        setAttribute: (name, value) => (attributes[name] = String(value))
    }
    const localStorage = {
        getItem: key => storage[key] ?? null,
        setItem: (key, value) => (storage[key] = String(value)),
        removeItem: key => delete storage[key]
    }
    vm.runInNewContext(THEME_SCRIPT, { document: { documentElement }, localStorage, matchMedia: () => ({ matches: false }) })
    return attributes['data-palette']
}

test('de stijl uit de CLI gaat voor op een keuze uit een ander project (zelfde localhost-poort)', () => {
    // een vorig project bewaarde "oceaan" (zonder te weten welke standaard er gold)
    const storage = { [PALETTE_STORAGE_KEY]: 'oceaan' }
    assert.equal(runScript('dafkedd', storage), 'dafkedd')
    assert.equal(storage[PALETTE_DEFAULT_KEY], 'dafkedd')
    assert.ok(!(PALETTE_STORAGE_KEY in storage))
})

test('een keuze op de pagina blijft, zolang de standaard dezelfde is', () => {
    const storage = { [PALETTE_DEFAULT_KEY]: 'dafkedd', [PALETTE_STORAGE_KEY]: 'roos' }
    assert.equal(runScript('dafkedd', storage), 'roos')
    assert.equal(storage[PALETTE_STORAGE_KEY], 'roos')
})

test('projectx stijl (of een nieuw project met een andere stijl): de nieuwe standaard gaat voor', () => {
    const storage = { [PALETTE_DEFAULT_KEY]: 'dafkedd', [PALETTE_STORAGE_KEY]: 'roos' }
    assert.equal(runScript('bos', storage), 'bos')
    assert.equal(storage[PALETTE_DEFAULT_KEY], 'bos')
})
