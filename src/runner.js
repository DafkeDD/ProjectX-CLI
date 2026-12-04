import { spawn } from 'node:child_process'

const isWin = process.platform === 'win32'

/** Een argument veilig voor cmd.exe (op Windows draaien npm/npx via de shell, het zijn .cmd-bestanden). */
export function quote(arg) {
    return /^[\w@./:=+*-]+$/.test(arg) ? arg : `"${String(arg).replace(/"/g, '\\"')}"`
}

/** Start het proces stil (op Windows via cmd.exe: npm/npx zijn .cmd-bestanden). */
function spawnQuiet(cmd, args, { cwd, env } = {}) {
    const options = {
        cwd,
        env: { ...process.env, CI: '1', NEXT_TELEMETRY_DISABLED: '1', npm_config_update_notifier: 'false', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
    }
    return isWin
        ? spawn([cmd, ...args].map(quote).join(' '), { ...options, shell: true })
        : spawn(cmd, args, { ...options, detached: true })
}

/**
 * Start een proces dat blijft draaien (zoals `next dev`). Geeft de output tot nu toe en stop(), dat het proces met
 * alles wat het zelf startte afsluit.
 */
export function start(cmd, args, options) {
    const child = spawnQuiet(cmd, args, options)
    let out = ''
    child.stdout.on('data', d => (out += d))
    child.stderr.on('data', d => (out += d))
    const exited = new Promise(resolve => child.on('close', resolve))
    return {
        output: () => out,
        stop: async () => {
            if (child.exitCode !== null) return
            if (isWin) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
            else process.kill(-child.pid, 'SIGTERM')
            await exited
        }
    }
}

/** Voert een commando stil uit (in `cwd`) en gooit een fout met de laatste regels output als het mislukt. */
export function run(cmd, args, options = {}) {
    return new Promise((resolve, reject) => {
        const child = spawnQuiet(cmd, args, options)

        let out = ''
        child.stdout.on('data', d => (out += d))
        child.stderr.on('data', d => (out += d))
        child.on('error', reject)
        child.on('close', code => {
            if (code === 0) return resolve(out)
            const tail = out.trim().split('\n').slice(-25).join('\n')
            reject(new Error(`"${cmd} ${args.join(' ')}" faalde (exit ${code})\n\n${tail}`))
        })
    })
}
