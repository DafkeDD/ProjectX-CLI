import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isSupported, MIN_NODE, nodeVersionError } from '../src/node-version.js'

test('Node 24.7 of nieuwer, net als de projecten die de CLI maakt', () => {
    assert.equal(MIN_NODE, '24.7.0')
    for (const version of ['24.7.0', 'v24.7.1', '24.10.0', '26.12.1']) assert.ok(isSupported(version), version)
    for (const version of ['22.20.0', '24.6.9', 'v23.11.0']) assert.ok(!isSupported(version), version)
})

test('een te oude Node: zeggen welke versie nodig is', () => {
    assert.equal(nodeVersionError('26.0.0'), null)
    assert.match(nodeVersionError('22.12.0'), /Node\.js 24\.7\.0 of nieuwer \(je hebt 22\.12\.0\)/)
})

test('package.json vraagt dezelfde versie', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    assert.equal(pkg.engines.node, '>=24.7')
})
