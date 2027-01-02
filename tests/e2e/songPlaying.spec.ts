import * as alphaTab from '@coderline/alphatab'
import { expect, test, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { choose } from './files'
import { launch } from './launch'

/** Milliseconds. Shared machines cannot keep time as well. */
const LATEST = process.env.CI ? 60 : 35

declare global { interface Window { plays: number[]; send: (note: number, at?: number) => void } }

/** Pretends that something is connected that plays the notes in `window.plays` at each beat of the song, at the moment it is heard. */
const connect = (page: Page) => page.context().addInitScript(() => {
  const input = { name: 'Test device', state: 'connected', onmidimessage: null as ((e: object) => void) | null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null }) })
  window.plays = []
  window.send = (note, at = performance.now()) => input.onmidimessage?.({ data: new Uint8Array([0x90, note, 90]), timeStamp: at })
  /** Tells at which moment of the audio clock a note begins, by comparing each block of samples with those just before. */
  const ear = `registerProcessor('ear', class extends AudioWorkletProcessor {
    levels = Array(16).fill(0)
    last = 0
    peak = 0.01
    process([[samples]]) {
      const now = samples ? samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0) : 0
      this.peak = Math.max(this.peak * 0.9995, now)
      if (now > this.peak * 0.1 && now > Math.max(...this.levels.slice(0, 12)) * 1.5 && currentTime - this.last > 0.4) this.port.postMessage(this.last = currentTime)
      this.levels.push(now)
      this.levels.shift()
      return true
    }
  })`
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode
  AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
    if (to[0] === this.context.destination && this instanceof AudioWorkletNode) {
      const context = this.context as AudioContext
      void context.audioWorklet.addModule(URL.createObjectURL(new Blob([ear], { type: 'text/javascript' }))).then(() => {
        const node = new AudioWorkletNode(context, 'ear')
        node.port.onmessage = (e: MessageEvent<number>) => {
          const heard = context.getOutputTimestamp()
          const at = heard.performanceTime! + (e.data - heard.contextTime!) * 1000
          for (const note of window.plays) window.send(note, at)
        }
        connect.call(this, node)
      }, (e: unknown) => console.log('EAR', String(e)))
    }
    return connect.apply(this, to)
  } as typeof AudioNode.prototype.connect
})

test('drums and piano are checked against a tab file', async ({}, info) => {
  test.setTimeout(150_000)
  const file = info.outputPath('band.gp')
  const four = (bar: string) => Array(4).fill(bar).join(' | ')
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(`\\title "Band" \\tempo 100
    \\track "Kit" \\instrument percussion . ${four(':4 42 42 42 42')}
    \\track "Keys" \\staff {score} \\instrument 0 . ${four(`:8 ${'(C4 E4 G4) r '.repeat(4)}`)} \\staff {score} ${four(`:8 ${'C3 r '.repeat(4)}`)}`)
  const kit = score.tracks[0]!
  const hat = Object.assign(new alphaTab.model.InstrumentArticulation(), { id: 42, elementType: 'Charley', staffLine: 4, outputMidiNumber: 42 })
  hat.noteHeadDefault = hat.noteHeadHalf = hat.noteHeadWhole = alphaTab.model.MusicFontSymbol.NoteheadXBlack
  kit.percussionArticulations = [hat]
  for (const bar of kit.staves[0]!.bars) for (const beat of bar.voices[0]!.beats) for (const note of beat.notes) note.percussionArticulation = 0
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const result = page.getByTestId('pad-score')
  const instrument = async (name: string) => {
    await page.locator('header button[aria-expanded]').click()
    await page.getByLabel('Instrument').selectOption(name)
  }
  const open = async () => {
    await button('Songs').click()
    const all = button('Show all instruments')
    if (await all.isVisible().catch(() => false)) await all.click()
    await button('Band').click()
    await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeEnabled({ timeout: 20_000 })
  }
  const checked = async (total: number) => {
    await expect(result).toContainText('on average', { timeout: 30_000 })
    const text = await result.innerText()
    console.log(text)
    expect(Number(new RegExp(`(\\d+) of ${total} notes`).exec(text)![1])).toBeGreaterThanOrEqual(total - total / 16)
    expect(Number(/average (\d+) ms/.exec(text)?.[1] ?? 0)).toBeLessThan(LATEST)
  }
  await connect(page)
  await page.reload()

  await instrument('Drums')
  await button('Songs').click()
  await choose(app, [file])
  await button('Add audio or tab files').click()
  await open()
  // The notes are there to see, although the file gives drums strings as well.
  // As in the drum key, or as in the file, which has the hi-hat somewhere else
  const crosses = () => page.locator('.score svg text').evaluateAll((all) => all.filter((t) => t.isConnected && t.textContent === String.fromCharCode(0xe0a9)).map((t) => Math.round(t.getBoundingClientRect().y - document.querySelector('.score')!.getBoundingClientRect().y)))
  await page.locator('.score').first().scrollIntoViewIfNeeded()
  await expect.poll(crosses).toHaveLength(16)
  const [mine] = await crosses()
  await page.screenshot({ path: info.outputPath('mine.png') })
  await page.getByLabel(/^Drums written/).selectOption('As in the file')
  await expect.poll(async () => (await crosses())[0] ?? mine).not.toBe(mine)
  await page.screenshot({ path: info.outputPath('file.png') })
  await page.getByLabel(/^Drums written/).selectOption('As in my drum key')
  await expect.poll(async () => (await crosses())[0]).toBe(mine)
  await page.getByLabel('Listen to my electronic kit').check()
  await expect(page.getByTestId('kit-status')).toHaveText('Connected: Test device')
  await page.getByLabel('Score me automatically').check()
  await page.getByLabel('Repeat', { exact: true }).check()
  // Only one track at a time, so that it is clear where each note begins.
  await page.getByLabel('Mute Keys').check()
  await page.evaluate(() => { window.plays = [42] })
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await checked(16)
  // Also the very first note, right after pressing Play
  await expect(result).toContainText('16 of 16 notes')
  await expect(page.getByTestId('recent')).toHaveText(/This session: \d+/)
  // Now and then a kick where a hi-hat is written. Not always: a time through without any right note is not judged.
  const mistakes = await page.evaluate(() => window.setInterval(() => { window.plays = window.plays[0] === 42 ? [36] : [42] }, 1500))
  await expect(page.getByTestId('weak-bars')).toContainText('missed', { timeout: 35_000 })
  await page.evaluate((id) => window.clearInterval(id), mistakes)
  await page.screenshot({ path: info.outputPath('drums.png'), fullPage: true })
  await page.getByRole('button', { name: /^Pause/ }).click()
  // Without a kit: the letter D is the hi-hat.
  await page.getByLabel(/Play the drums with keys/).check()
  await expect(page.getByRole('button', { name: /^Closed hi-hat/ })).toBeVisible()
  await page.keyboard.press('d')
  await expect(page.getByRole('button', { name: /^Closed hi-hat/ })).toHaveClass(/struck/)
  await page.getByLabel(/Play the drums with keys/).uncheck()

  await instrument('Piano')
  await open()
  await page.getByLabel('Listen to my keyboard').check()
  await expect(page.getByLabel('I play')).toBeVisible()
  await page.getByLabel('Repeat', { exact: true }).check()
  await page.getByLabel('Mute Keys').uncheck()
  await page.getByLabel('Mute Kit').check()
  await page.evaluate(() => { window.plays = [48, 60, 64, 67] })
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await checked(64)
  await page.screenshot({ path: info.outputPath('piano.png'), fullPage: true })
  await page.getByLabel('I play').selectOption('The left hand')
  await expect(result).toHaveCount(0)
  await checked(16)
  // The other hand is neither wrong nor counted.
  await expect(result).not.toContainText('extra')
  await page.getByRole('row', { name: /Kit/ }).getByRole('radio').check()
  await expect(page.getByText('There is nothing for piano in this part.')).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})
