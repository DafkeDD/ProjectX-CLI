/**
 * De CLI en de projecten die hij maakt vragen dezelfde Node-versie: 24.7 of nieuwer (argon2id zit dan in Node zelf,
 * en ProjectX-Pasport heeft dat nodig).
 */
export const MIN_NODE = '24.7.0'

/** Is `version` (bv. '24.7.1' of 'v26.12.1') minstens `minimum`? */
export function isSupported(version, minimum = MIN_NODE) {
    const parts = value => value.replace(/^v/, '').split('.').map(Number)
    const [a, b] = [parts(version), parts(minimum)]
    for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
    return true
}

/** De melding als je Node te oud is, of null als alles goed is. */
export const nodeVersionError = (version = process.versions.node) =>
    isSupported(version)
        ? null
        : `ProjectX CLI vraagt Node.js ${MIN_NODE} of nieuwer (je hebt ${version}). Installeer de laatste versie via https://nodejs.org`
