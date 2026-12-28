// Opens the packaged Windows app with a throwaway data folder and checks that it is complete.
import { _electron } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const { name, version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const data = mkdtempSync(path.join(tmpdir(), 'guitar-trainer-'))
const app = await _electron.launch({
  executablePath: path.join(root, 'release/win-unpacked/Guitar Trainer.exe'), args: [`--user-data-dir=${data}`, '--mute-audio'],
})
const errors = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.getByRole('button', { name: 'Technique' }).waitFor()
  const facts = await app.evaluate(({ app }) => ({ name: app.getName(), version: app.getVersion(), packaged: app.isPackaged }))
  // Windows finds saved progress by this name: %APPDATA%\guitar-trainer.
  if (facts.name !== name || facts.version !== version || !facts.packaged) throw new Error(`Unexpected app: ${JSON.stringify(facts)}`)
  const sizes = await page.evaluate(() => Promise.all(['/licenses.txt', '/soundfont/sonivox.sf3', '/font/Bravura.woff2']
    .map(async (url) => { const r = await fetch(url); return r.ok ? (await r.arrayBuffer()).byteLength : 0 })))
  if (sizes.some((s) => s < 5000)) throw new Error(`Files are missing: ${sizes.join(', ')}`)
  await page.getByRole('button', { name: /▾/ }).click()
  await page.getByRole('button', { name: 'About' }).click()
  await page.getByText(`Version ${version}`).waitFor()
  if (errors.length) throw new Error(errors.join('\n'))
  console.log(`The packaged app ${version} opens and is complete`)
} finally {
  await app.close()
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
