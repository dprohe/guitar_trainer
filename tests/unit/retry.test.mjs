import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { runWithRetry } from '../../scripts/retry.mjs'

let folder
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'retry-')) })
afterEach(() => rmSync(folder, { recursive: true }))

/** A program that fails with `message` a number of times and then succeeds. */
const run = (message, failures) => runWithRetry(process.execPath, ['-e', `
  const fs = require('node:fs')
  fs.appendFileSync('runs', 'x')
  if (fs.readFileSync('runs', 'utf8').length <= ${failures}) { console.error(${JSON.stringify(message)}); process.exitCode = 3 }
`], { cwd: folder }, [0, 0])
const runs = () => readFileSync(path.join(folder, 'runs'), 'utf8').length

it('tries again when a server is busy', async () => {
  await run('Received status code 429 from server: Too Many Requests', 2)
  expect(runs()).toBe(3)
})
it('gives up in the end, with the status of the program', async () => {
  await expect(run('Received status code 503 from server', 9)).rejects.toMatchObject({ status: 3 })
  expect(runs()).toBe(3)
})
it.each(['Compilation failed', 'Received status code 404 from server: Not Found'])('does not repeat: %s', async (message) => {
  await expect(run(message, 1)).rejects.toMatchObject({ status: 3 })
  expect(runs()).toBe(1)
})
