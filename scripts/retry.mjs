import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

/** Problems on the way to a download server that usually pass. A missing file (404) is not one of them. */
const TEMPORARY = /status code (?:408|429|5\d\d)\b|connection reset|connect(?:ion)? timed out|read timed out|remote host terminated the handshake|temporary failure in name resolution/i

function attempt(file, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { ...options, stdio: ['inherit', 'pipe', 'pipe'] })
    let output = ''
    for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
      from.setEncoding('utf8')
      from.on('data', (text) => { output += text; to.write(text) })
    }
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, output }))
  })
}

/** Runs a program, and again after each wait (in seconds) if a download failed. Any other failure is final. */
export async function runWithRetry(file, args, options = {}, waits = [30, 60, 120]) {
  for (let i = 0; ; i++) {
    const { status, output } = await attempt(file, args, options)
    if (status === 0) return
    if (i === waits.length || !TEMPORARY.test(output)) {
      throw Object.assign(new Error(`${file} failed`), { status })
    }
    console.log(`\nA download failed. Trying again in ${waits[i]} seconds (${i + 1} of ${waits.length}).\n`)
    await wait(waits[i] * 1000)
  }
}
