import * as alphaTab from '@coderline/alphatab'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { choose, wav } from '../tests/e2e/files'
import { launch } from '../tests/e2e/launch'

const picture = (name: string) => path.join(import.meta.dirname, 'images', `${name}.png`)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const resize = (app: ElectronApplication, width: number, height: number) =>
  app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]!.setContentSize(s[0]!, s[1]!), [width, height])

/** From the top of the window to the end of `last`, or as much as fits in the window */
async function shoot(page: Page, name: string, height = 720) {
  await page.mouse.move(0, 0)
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); scrollTo(0, 0) })
  const { width, full } = await page.evaluate(() => ({ width: innerWidth, full: document.documentElement.scrollHeight }))
  await page.screenshot({ path: picture(name), fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(full, height) } })
}

function tab(file: string) {
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(`\\title "Slow Blues Study" \\artist "Example" \\tempo 90
    \\track "Lead guitar" \\instrument 27 . :8 5.3 7.3 5.2 7.2 5.1 8.1 5.1 7.2 | 5.2 7.2 5.2 7.3 5.3 7.4 5.4 7.4 |
    :4 7.3 5.2 7.2 5.1 | :8 8.1 5.1 7.2 5.2 7.3 5.3 7.4 5.4 | :4 5.3 7.3 5.2 7.2 | :2 5.1 7.3 | :8 5.4 7.4 5.3 7.3 5.2 7.2 5.1 8.1 | :1 7.3
    \\track "Bass" \\instrument 33 \\tuning G2 D2 A1 E1 . :4 ${Array(8).fill('5.4 5.4 7.3 5.3').join(' | ')}`)
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
}

test('sessions', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await expect(button(page, 'New session')).toBeVisible()
  await shoot(page, 'sessions')
  await button(page, /^Plan 30 min/).click()
  for (const include = button(page, 'Include new things').first(); await include.count();) await include.click()
  await shoot(page, 'session-plan')
  await app.close()
})

test('quizzes', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await button(page, 'Ear training').click()
  await shoot(page, 'ear-setup', 900)
  await button(page, 'Chords').click()
  await button(page, 'Sevenths').click()
  await button(page, 'Explain Major 7').click()
  await expect(page.getByTestId('parts')).toBeVisible()
  await page.getByRole('dialog').screenshot({ path: picture('explanation') })
  await page.keyboard.press('Escape')
  await button(page, 'Fretboard').click()
  await button(page, 'Find the note').click()
  await page.getByRole('button', { name: /^Start/ }).click()
  await expect(button(page, /^Next/)).toBeVisible()
  await shoot(page, 'fretboard')
  await button(page, /^End/).click()
  await button(page, 'Theory').click()
  await button(page, 'Draw a chord').click()
  await button(page, 'None: Root notes').click()
  await button(page, 'C').click()
  await page.getByLabel('Minor', { exact: true }).uncheck()
  for (const shape of ['E shape', 'A shape']) await page.getByRole('checkbox', { name: shape }).uncheck()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Continue when correct').uncheck()
  for (const [string, fret] of [['A', 3], ['D', 3], ['G', 0], ['B', 1]] as const) {
    await button(page, `${string} string, fret ${fret}`).click()
  }
  await page.getByRole('button', { name: /^Check/ }).click()
  await shoot(page, 'theory-chord')
  await app.close()
})

test('progress', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await button(page, 'Ear training').click()
  await button(page, 'Major and perfect').click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Continue when correct').uncheck()
  for (let i = 1; i <= 12; i++) {
    await expect(async () => {
      await page.keyboard.press(String((i % 2) + 1))
      await expect(page.getByTestId('score')).toHaveText(new RegExp(`of ${i} correct`), { timeout: 300 })
    }).toPass()
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  // Turns these answers into some weeks of made-up practice that slowly gets better.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('guitar-trainer'); r.onsuccess = () => done(r.result) })
    type Row = { id: string; at: number; itemId: string; answerId: string; correct: boolean; responseMs: number }
    const store = () => db.transaction('attempts', 'readwrite').objectStore('attempts')
    const rows = await new Promise<Row[]>((done) => { const r = store().getAll(); r.onsuccess = () => done(r.result as Row[]) })
    const all = store()
    all.clear()
    for (let day = 0; day < 14; day++) {
      rows.forEach((row, i) => {
        const right = (i * 5 + day * 3) % 12 < 5 + day / 2.5
        const other = rows.map((r) => r.itemId).find((id) => id !== row.itemId) ?? row.answerId
        all.put({ ...row, id: crypto.randomUUID(), at: Date.now() - (14 - day) * 2 * 86_400_000, correct: right,
          responseMs: 2200 + ((i * 7 + day) % 9) * 260 - day * 60, answerId: right ? row.itemId : other })
      })
    }
    await new Promise((done) => { all.transaction.oncomplete = done })
    db.close()
  })
  await page.keyboard.press('Escape')
  await button(page, 'Progress').click()
  await expect(page.getByTestId('overall')).toBeVisible()
  await shoot(page, 'progress', 800)
  await app.close()
})

test('technique', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await button(page, 'Technique').click()
  await shoot(page, 'technique', 1000)
  await button(page, 'Practice this scale').click()
  await page.getByLabel('Tempo', { exact: true }).fill('140')
  await page.keyboard.press('Space')
  await page.waitForTimeout(6000)
  await expect(page.locator('.cursor')).toBeVisible()
  await shoot(page, 'player', 1000)
  await app.close()
})

test('songs, tabs and recording', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  // Hums up and down in place of a guitar; no microphone is opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const out = context.createMediaStreamDestination()
    const [tone, slow, depth, level] = [context.createOscillator(), context.createOscillator(), context.createGain(), context.createGain()]
    slow.frequency.value = 1.5
    slow.type = 'sawtooth'
    depth.gain.value = -0.12
    level.gain.value = 0.13
    slow.connect(depth).connect(level.gain)
    tone.connect(level).connect(out)
    tone.start()
    slow.start()
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([['default', 'Default'], ['a', 'Microphone (USB Audio)']]
      .map(([deviceId, label]) => ({ deviceId, label, kind: 'audioinput', groupId: '' }) as MediaDeviceInfo))
  })
  await page.reload()
  const songs = [['Morning Shuffle', 'Example Trio', 'Blues', '96'], ['Harbor Lights', 'Sample Band', 'Rock', '122'], ['Quiet Street', 'Demo Quartet', 'Jazz', '140']]
  const files = songs.map(([TIT2, TPE1, TCON, TBPM]) => {
    const file = info.outputPath(`${TIT2}.wav`)
    writeFileSync(file, wav(200, { TIT2: TIT2!, TPE1: TPE1!, TCON: TCON!, TBPM: TBPM! }))
    return file
  })
  const study = info.outputPath('study.gp')
  tab(study)
  await button(page, 'Songs').click()
  await choose(app, [...files, study])
  await button(page, 'Add audio or tab files').click()
  await expect(page.getByText('Added 4 files.')).toBeVisible()
  await shoot(page, 'songs')
  await button(page, 'Harbor Lights').click()
  await page.getByLabel('Position', { exact: true }).fill('62')
  await button(page, 'Set to now').first().click()
  await page.getByLabel('Position', { exact: true }).fill('80')
  await button(page, 'Set to now').last().click()
  await shoot(page, 'song', 900)
  await button(page, 'Back').click()

  await button(page, 'Slow Blues Study').click()
  await expect(button(page, 'Play (Space)')).toBeEnabled({ timeout: 20_000 })
  await page.getByLabel('Count-in').selectOption('Never')
  await button(page, 'Play (Space)').click()
  await page.waitForTimeout(4500)
  await shoot(page, 'tab', 1000)
  await page.keyboard.press('Space')
  await button(page, 'Record').click()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  await page.getByLabel('From bar', { exact: true }).fill('1')
  await page.getByLabel('To bar', { exact: true }).fill('2')
  await page.getByLabel('Repeat', { exact: true }).check()
  await button(page, 'Play (Space)').click()
  await page.waitForTimeout(16_500)
  await page.keyboard.press('Space')
  await expect(button(page, 'Play recording')).toBeEnabled()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  await page.mouse.move(0, 0)
  await page.locator('details').filter({ hasText: 'Your recordings' }).screenshot({ path: picture('recording') })
  await app.close()
})

test('phone', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await resize(app, 411, 816)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await page.reload()
  await button(page, '☰ Menu').click()
  await page.screenshot({ path: picture('phone-menu') })
  await button(page, 'Technique').click()
  await button(page, 'Spider 1-2-3-4').click()
  await button(page, 'Play').click()
  await page.waitForTimeout(6000)
  await page.screenshot({ path: picture('phone-player') })
  await app.close()
})

test('sync', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await button(page, /▾/).click()
  await button(page, 'Sync or back up').click()
  await button(page, 'Show a code').click()
  await expect(page.getByTestId('code')).toBeVisible()
  await shoot(page, 'sync')
  await app.close()
})

test('tuner', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  // An A string that is a little flat; no microphone is opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const [string, volume, out] = [context.createOscillator(), context.createGain(), context.createMediaStreamDestination()]
    string.type = 'sawtooth'
    string.frequency.value = 109.1
    volume.gain.value = 0.2
    string.connect(volume).connect(out)
    string.start()
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([])
  })
  await page.reload()
  await button(page, 'Technique').click()
  const picker = page.getByRole('group', { name: 'Strum steps' })
  await page.getByLabel('Strum', { exact: true }).selectOption('Muted on 2 and 4')
  await picker.scrollIntoViewIfNeeded()
  await page.mouse.move(0, 0)
  const [heading, end] = [await page.getByRole('heading', { name: 'Strumming' }).boundingBox(), await button(page, 'Practice this strum').boundingBox()]
  const top = await page.evaluate(() => scrollY)
  await page.screenshot({ path: picture('strumming'), fullPage: true,
    clip: { x: 0, y: heading!.y + top - 12, width: await page.evaluate(() => innerWidth), height: end!.y + end!.height - heading!.y + 28 } })
  await button(page, 'Tuner').click()
  await expect(page.getByTestId('tuner-advice')).toContainText('Too low')
  await page.waitForTimeout(500)
  await shoot(page, 'tuner')
  await app.close()
})

test('backing track', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await button(page, 'Improv').click()
  await button(page, 'Make a backing track').click()
  await page.getByLabel('Style').selectOption('Blues shuffle')
  await page.getByLabel('Ready-made chords').selectOption('12-bar blues')
  await page.getByLabel('Key').selectOption('A')
  await page.getByLabel('Tempo at full speed (BPM)').fill('240')
  await button(page, 'Save').click()
  await page.getByText('Key and sound').click()
  await button(page, 'Play (Space)').click()
  await expect(page.getByTestId('chord-tones')).toHaveText('D F# A C', { timeout: 10_000 })
  await shoot(page, 'backing', 1100)
  await app.close()
})
