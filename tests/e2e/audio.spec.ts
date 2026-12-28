import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { launch } from './launch'

/** A quiet tone as a WAV file, with the same kind of tags as an MP3. */
function wav(seconds: number, tags: Record<string, string>): Buffer {
  const frames = Object.entries(tags).map(([id, text]) => {
    const head = Buffer.alloc(11) // The last byte means plain Latin text
    head.write(id, 0, 'latin1')
    head.writeUInt32BE(text.length + 1, 4)
    return Buffer.concat([head, Buffer.from(text, 'latin1')])
  })
  const body = Buffer.concat(frames)
  const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, body.length >> 7, body.length & 127]), body])
  const chunk = (id: string, data: Buffer) => {
    const size = Buffer.alloc(4)
    size.writeUInt32LE(data.length)
    return Buffer.concat([Buffer.from(id, 'latin1'), size, data, Buffer.alloc(data.length % 2)])
  }
  const rate = 22050
  const format = Buffer.alloc(16)
  format.writeUInt16LE(1, 0)
  format.writeUInt16LE(1, 2)
  format.writeUInt32LE(rate, 4)
  format.writeUInt32LE(rate * 2, 8)
  format.writeUInt16LE(2, 12)
  format.writeUInt16LE(16, 14)
  const data = Buffer.alloc(seconds * rate * 2)
  for (let i = 0; i < seconds * rate; i++) data.writeInt16LE(Math.round(3000 * Math.sin(i / 10)), i * 2)
  const parts = [chunk('fmt ', format), chunk('data', data), ...(frames.length ? [chunk('id3 ', id3)] : [])]
  return chunk('RIFF', Buffer.concat([Buffer.from('WAVE'), ...parts]))
}

/** Answers the next file dialogs, which tests cannot click. */
const choose = (app: ElectronApplication, filePaths: string[]) => app.evaluate(({ dialog }, paths) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: paths.length === 0, filePaths: paths })
}, filePaths)
const audio = (page: Page) => page.locator('audio').evaluate((a: HTMLAudioElement) =>
  ({ time: a.currentTime, rate: a.playbackRate, pitch: a.preservesPitch, paused: a.paused, volume: a.volume }))

test('any position in an audio file can be reached to set the start and end', async ({}, info) => {
  const file = info.outputPath('Long.wav')
  writeFileSync(file, wav(60, {}))
  const { app, page } = await launch(info.outputPath('data'))
  const time = async () => (await audio(page)).time
  const now = page.getByTestId('now')
  const box = (name: string) => page.getByLabel(name, { exact: true })
  await page.getByRole('button', { name: 'Licks' }).click()
  await choose(app, [file])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Long' }).click()

  // While paused: drag, step and type.
  await box('Position').fill('20')
  await expect(now).toHaveValue('0:20')
  await page.getByRole('button', { name: 'Forward 1 seconds' }).click()
  await page.getByRole('button', { name: 'Rewind 0.1 seconds' }).click()
  expect(await time()).toBeCloseTo(20.9, 2)
  await page.getByRole('button', { name: 'Set to now' }).first().click()
  await expect(box('From')).toHaveValue('0:20.9')
  await now.fill('nonsense')
  await now.press('Enter')
  await expect(page.getByRole('alert')).toContainText('not a time')
  await now.fill('0:22.25')
  await now.press('Enter')
  await page.getByRole('button', { name: 'Set to now' }).last().click()
  await expect(box('to')).toHaveValue('0:22.25')
  await page.screenshot({ path: info.outputPath('position.png'), fullPage: true })

  // Playing starts where it was moved to, even outside the section, and is not pulled back.
  await box('Position').fill('40')
  await page.keyboard.press('Space')
  await expect.poll(time).toBeGreaterThan(40.3)
  expect(await time()).toBeLessThan(47)
  await box('Position').fill('50')
  await expect.poll(time).toBeGreaterThan(50.3)

  // Large and small steps in speed, which take effect while playing.
  for (const [name, speed] of [['Slower by 5%', '95%'], ['Slower by 1%', '94%'], ['Faster by 5%', '99%'], ['Faster by 1%', '100%']] as const) {
    await page.getByRole('button', { name }).click()
    await expect(page.getByTestId('tempo')).toHaveText(speed)
    expect((await audio(page)).rate).toBeCloseTo(parseInt(speed) / 100, 5)
  }

  // Back inside, the section repeats again.
  await page.getByLabel('Pause between repeats').selectOption('None')
  await box('Position').fill('21.5')
  await page.waitForTimeout(1200)
  expect(await time()).toBeGreaterThan(20.8)
  expect(await time()).toBeLessThan(22.3)

  // Moving during the pause between repeats carries on from there.
  await page.getByLabel('Pause between repeats').selectOption('8 s')
  await expect.poll(async () => (await audio(page)).paused, { timeout: 5000 }).toBe(true)
  await box('Position').fill('5')
  await expect.poll(async () => (await audio(page)).paused).toBe(false)
  expect(await time()).toBeLessThan(8)
  await app.close()
})

test('audio files are linked, loop at any speed, and are found again after moving', async ({}, info) => {
  const dataDir = info.outputPath('data')
  const music = info.outputPath('music')
  mkdirSync(music)
  const tagged = path.join(music, 'track 1 & é #50%.wav')
  const plain = path.join(music, 'Plain Jam.wav')
  writeFileSync(tagged, wav(40, { TIT2: 'Slow Blues', TPE1: 'The Testers', TCON: 'Blues', TBPM: '80' }))
  writeFileSync(plain, wav(3, {}))

  let { app, page } = await launch(dataDir)
  await page.getByRole('button', { name: 'Songs' }).click()
  await choose(app, [])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await choose(app, [tagged, plain])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await expect(page.getByText('Added 2 files.')).toBeVisible()
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await expect(page.getByText('Added 0 files. 2 already here.')).toBeVisible()
  await expect(page.getByRole('row', { name: /Slow Blues The Testers Blues 80/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath('library.png'), fullPage: true })

  await page.getByRole('button', { name: 'Slow Blues' }).click()
  await page.getByLabel('From', { exact: true }).fill('0:30')
  await page.getByLabel('to', { exact: true }).fill('0:31')
  await page.getByRole('button', { name: 'Send this part to Licks' }).click()
  await page.getByRole('button', { name: 'Open it' }).click()
  await expect(page.getByRole('heading', { name: 'Slow Blues (0:30–0:31)' })).toBeVisible()
  await page.getByLabel('Speed', { exact: true }).fill('70')
  await page.getByLabel('Volume').fill('0.5')
  await page.getByLabel('Pause between repeats').selectOption('None')
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await expect.poll(async () => (await audio(page)).time).toBeGreaterThan(30)
  await page.keyboard.press('7')
  const seen: number[] = []
  for (let i = 0; i < 30; i++) {
    seen.push((await audio(page)).time)
    await page.waitForTimeout(100)
  }
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(30)
  expect(Math.max(...seen)).toBeLessThan(31.1)
  expect(seen.filter((t, i) => i > 0 && t < seen[i - 1]!).length).toBeGreaterThanOrEqual(2)
  expect(await audio(page)).toMatchObject({ rate: 0.7, pitch: true, paused: false, volume: 0.5 })
  await expect(page.getByTestId('recent')).toHaveText('This session: 7')
  await page.screenshot({ path: info.outputPath('lick.png'), fullPage: true })
  const formats = await page.evaluate(() => ['audio/mpeg', 'audio/mp4; codecs="mp4a.40.2"', 'audio/flac', 'audio/wav', 'audio/ogg; codecs="vorbis"']
    .map((type) => new Audio().canPlayType(type)))
  expect(formats).not.toContain('')
  await app.close()

  // The whole folder moves: finding one file also finds its neighbour.
  const moved = info.outputPath('moved')
  renameSync(music, moved)
  ;({ app, page } = await launch(dataDir))
  await page.getByRole('button', { name: 'Songs' }).click()
  await page.getByRole('button', { name: 'Slow Blues' }).click()
  await expect(page.getByRole('alert')).toContainText('is not where it used to be')
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeDisabled()
  await choose(app, [path.join(moved, path.basename(tagged))])
  await page.getByRole('button', { name: 'Find the file' }).click()
  await expect(page.getByText('Also found 1 other file')).toBeVisible()
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await expect.poll(async () => (await audio(page)).time).toBeGreaterThan(0.2)

  // A file that reaches its own end stops there and can be rated.
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Plain Jam' }).click()
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeVisible({ timeout: 8000 })
  await page.keyboard.press('9')
  await expect(page.getByTestId('recent')).toContainText('This session: 9')
  await page.keyboard.press('Space')
  await expect.poll(async () => (await audio(page)).paused).toBe(false)
  expect((await audio(page)).time).toBeLessThan(2)
  await app.close()
})
