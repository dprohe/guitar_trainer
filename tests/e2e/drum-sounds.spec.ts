import { expect, test } from '@playwright/test'
import { launch } from './launch'
import files from '../../src/audio/drumFiles.json' with { type: 'json' }

test('recorded drums are in time, and another kit can be chosen', async ({}, info) => {
  const dataDir = info.outputPath('data')
  let { app, page } = await launch(dataDir)
  const errors: string[] = []
  const asked = new Set<string>()
  const watch = () => {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('request', (r) => { const m = /drums\/(\w+)\//.exec(r.url()); if (m) asked.add(m[1]!) })
  }
  watch()
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  const all = Object.entries(files).flatMap(([kit, drums]) => Object.values(drums).flatMap((layers) => layers.flatMap((l) => l.takes.map((t) => `/drums/${kit}/${t.file}.ogg`))))
  const bad = await page.evaluate(async (urls) => {
    const context = new OfflineAudioContext(1, 1, 48000)
    const found = await Promise.all(urls.map(async (url) => {
      const sound = (await context.decodeAudioData(await (await fetch(url)).arrayBuffer())).getChannelData(0)
      const peak = sound.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
      const onset = (sound.findIndex((v) => Math.abs(v) > peak * 0.1) / 48000) * 1000
      return { url, peak, onset, end: Math.abs(sound.at(-1)!) }
    }))
    // Each one begins with the stroke, is neither silent nor distorted, and has died away at the end.
    return found.filter((f) => !(f.onset < 5 && f.peak > 0.5 && f.peak < 1.1 && f.end < 0.01))
  }, all)
  expect(bad).toEqual([])

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  await button('Technique').click()
  await button('Rock and pop').click()
  await button('Basic rock beat').click()
  asked.clear()
  await button('Play (Space)').click()
  await expect.poll(() => [...asked]).toEqual(['unruly'])
  // While it plays
  await page.getByLabel('Drum sounds').selectOption('MuseScore')
  await expect.poll(() => asked.has('musescore')).toBe(true)
  await expect(button('Stop (Space)')).toBeVisible()
  await button('Stop (Space)').click()
  expect(errors).toEqual([])
  await app.close()

  ;({ app, page } = await launch(dataDir))
  asked.clear()
  watch()
  await button('Technique').click()
  await button('Rock and pop').click()
  await button('Basic rock beat').click()
  await expect(page.getByLabel('Drum sounds')).toHaveValue('musescore')
  await button('Play (Space)').click()
  await expect.poll(() => asked.has('musescore')).toBe(true)
  await button('Stop (Space)').click()

  await page.locator('header button[aria-expanded]').click()
  await button('About').click()
  await expect(page.getByText(/by Karoryfer Samples/)).toBeVisible()
  await expect(page.getByText(/Frank Wen/)).toBeVisible()
  await button('Show licenses').click()
  await expect(page.locator('pre.licenses')).toContainText('MS Basic drum sounds from MuseScore')
  await page.screenshot({ path: info.outputPath('about.png') })
  expect(errors).toEqual([])
  await app.close()
})
