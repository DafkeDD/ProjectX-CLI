import pc from 'picocolors'

/**
 * Eén voortgangsbalk voor de hele installatie (niet één per stap):
 *
 *   ⠹ ███████████░░░░░░░░░░░░░░░░░░░  37%  Prettier installeren en instellen  1m 12s
 *
 * Elke stap mag `seconds` opgeven: hoe lang hij ongeveer duurt. Daarmee weegt hij mee in de balk, en tijdens een lange
 * stap schuift de balk rustig verder (tot net voor het einde van die stap, nooit erover). Zonder terminal (logbestand,
 * CI, tests) komt er gewoon één regel per stap.
 */
const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const DEFAULT_SECONDS = 5
export const HIDE_CURSOR = '\x1b[?25l'
export const SHOW_CURSOR = '\x1b[?25h'
/** Autowrap uit/aan (DECAWM): een te brede regel wordt afgeknipt in plaats van op een nieuwe regel verder te gaan. */
export const NO_WRAP = '\x1b[?7l'
export const WRAP = '\x1b[?7h'

/** Een stap met zijn verwachte duur (in seconden), voor de balk. */
export const timed = (step, seconds) => ({ ...step, seconds })

/** 75 → "1m 15s". */
export const formatTime = seconds => {
    const s = Math.floor(seconds)
    return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

/** De balk als tekst. fraction tussen 0 en 1. */
export function renderBar({ fraction, title, seconds, width = 30, spinner = '' }) {
    const part = Math.min(1, Math.max(0, fraction))
    const filled = Math.round(part * width)
    const bar = pc.cyan('█'.repeat(filled)) + pc.dim('░'.repeat(width - filled))
    const percent = `${Math.floor(part * 100)}%`.padStart(4)
    return `${spinner ? pc.cyan(spinner) + ' ' : ''}${bar} ${percent}  ${title}  ${pc.dim(formatTime(seconds))}`
}

/** Hoe ver we zijn: de afgewerkte stappen plus een deel van de huidige (volgens de verstreken tijd, max 95%). */
export function progressOf(weights, index, elapsedInStep) {
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
    const done = weights.slice(0, index).reduce((sum, weight) => sum + weight, 0)
    const current = weights[index] ?? 0
    return (done + current * Math.min(0.95, elapsedInStep / (current || 1))) / total
}

/** Voert de stappen na elkaar uit, met één balk voor alles. */
export async function runSteps(
    steps,
    { stream = process.stdout, log = console.log, now = () => Date.now(), interval = 100 } = {}
) {
    if (!stream.isTTY) {
        for (const [index, step] of steps.entries()) {
            log(pc.dim(`[${index + 1}/${steps.length}] `) + step.title + pc.dim(' ...'))
            await step.run()
        }
        return
    }

    const weights = steps.map(step => step.seconds ?? DEFAULT_SECONDS)
    const width = () => Math.max(10, Math.min(30, (stream.columns ?? 80) - 60))
    const start = now()
    let index = 0
    let stepStart = start
    let frame = 0

    const draw = (fraction, title) => {
        // de titel inkorten zodat alles op één regel past (anders tekent de terminal elke keer een nieuwe regel). Sommige
        // terminals tekenen █ en ░ twee cellen breed: daarom telt de balk dubbel.
        const room = Math.max(10, (stream.columns ?? 80) - 2 * width() - 22)
        const short = title.length > room ? title.slice(0, room - 1) + '…' : title
        const line = renderBar({
            fraction,
            title: short,
            seconds: (now() - start) / 1000,
            width: width(),
            spinner: SPINNER[frame++ % SPINNER.length]
        })
        stream.write(`\r\x1b[2K${line}`)
    }
    const tick = () => {
        if (index < steps.length) draw(progressOf(weights, index, (now() - stepStart) / 1000), steps[index].title)
    }

    // cursor verbergen, en niet naar een volgende regel springen als de regel toch te breed is (dan wordt hij afgeknipt)
    stream.write(`${HIDE_CURSOR}${NO_WRAP}`)
    const timer = setInterval(tick, interval)
    try {
        for (index = 0; index < steps.length; index++) {
            stepStart = now()
            tick()
            await steps[index].run()
        }
        const seconds = (now() - start) / 1000
        stream.write(`\r\x1b[2K${renderBar({ fraction: 1, title: 'Klaar', seconds, width: width() })}\n`)
    } catch (error) {
        stream.write(`\r\x1b[2K${pc.red('✖')} ${steps[index]?.title ?? ''}\n`)
        throw error
    } finally {
        clearInterval(timer)
        stream.write(`${WRAP}${SHOW_CURSOR}`) // terug zoals het was
    }
}
