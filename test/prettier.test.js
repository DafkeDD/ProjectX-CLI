import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prettierPackages, prettierrc } from '../src/prettier.js'

// De vaste instellingen van ProjectX (de .prettierrc van Davey)
const PROJECTX = {
    arrowParens: 'avoid',
    singleQuote: true,
    jsxSingleQuote: true,
    tabWidth: 4,
    trailingComma: 'none',
    semi: false,
    proseWrap: 'always',
    printWidth: 120,
    plugins: ['prettier-plugin-tailwindcss'],
    overrides: [{ files: ['*.json', '*.jsonc'], options: { tabWidth: 4, printWidth: 120, trailingComma: 'none' } }]
}

test('met Tailwind: exact de ProjectX-instellingen', () => {
    assert.deepEqual(prettierrc({ tailwind: true }), PROJECTX)
})

test('zonder Tailwind: dezelfde instellingen, zonder de Tailwind-plugin', () => {
    const { plugins, ...rest } = PROJECTX
    void plugins
    assert.deepEqual(prettierrc({ tailwind: false }), rest)
})

test('altijd de laatste versie van Prettier (en de plugin alleen met Tailwind)', () => {
    assert.deepEqual(prettierPackages({ tailwind: false }), ['prettier@latest'])
    assert.deepEqual(prettierPackages({ tailwind: true }), ['prettier@latest', 'prettier-plugin-tailwindcss@latest'])
})
