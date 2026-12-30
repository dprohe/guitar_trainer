// Opens the packaged Windows or Mac app, or the one given as an argument, with a throwaway data folder and checks that it is complete.
import { _electron } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const { name, version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const data = mkdtempSync(path.join(tmpdir(), 'guitar-trainer-'))
const mac = process.platform === 'darwin'
const packaged = process.argv[2] ?? path.join(root, mac ? 'release/mac-universal/Guitar Trainer.app' : 'release/win-unpacked')
if (mac && !['LICENSE.electron.txt', 'LICENSES.chromium.html'].every((f) => existsSync(path.join(packaged, 'Contents/Resources', f)))) {
  throw new Error('The licenses of Electron and Chromium are missing')
}
const app = await _electron.launch({
  executablePath: path.join(packaged, mac ? 'Contents/MacOS/Guitar Trainer' : 'Guitar Trainer.exe'), args: [`--user-data-dir=${data}`, '--mute-audio'],
})
const errors = []
try {
  const page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.getByRole('button', { name: 'Technique' }).waitFor()
  const facts = await app.evaluate(({ app }) => ({ name: app.getName(), version: app.getVersion(), packaged: app.isPackaged, arch: process.arch }))
  // Saved progress is found by this name: in %APPDATA%\guitar-trainer, or ~/Library/Application Support/guitar-trainer.
  if (facts.name !== name || facts.version !== version || !facts.packaged) throw new Error(`Unexpected app: ${JSON.stringify(facts)}`)
  const sizes = await page.evaluate(() => Promise.all(['/licenses.txt', '/soundfont/sonivox.sf3', '/font/Bravura.woff2', '/drums/unruly/crash-2a.ogg', '/drums/musescore/crash.ogg']
    .map(async (url) => { const r = await fetch(url); return r.ok ? (await r.arrayBuffer()).byteLength : 0 })))
  if (sizes.some((s) => s < 5000)) throw new Error(`Files are missing: ${sizes.join(', ')}`)
  await page.getByRole('button', { name: /▾/ }).click()
  await page.getByRole('button', { name: 'About' }).click()
  await page.getByText(`Version ${version}`).waitFor()
  if (errors.length) throw new Error(errors.join('\n'))
  console.log(`The packaged app ${version} (${facts.arch}) opens and is complete`)
} finally {
  await app.close()
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
