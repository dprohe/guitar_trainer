import { expect, test } from '@playwright/test'
import { answer, shownNotes } from './calls'
import { launch } from './launch'

test('phrases are played back on a piano and on drums, again and again until they are right', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const status = page.getByTestId('phrase-status')
  const open = async (instrument: string) => {
    await page.locator('header button[aria-expanded]').click()
    await page.getByLabel('Instrument').selectOption(instrument)
    await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
    await button('Call and response').click()
  }
  await open('Piano')
  await page.evaluate(() => {
    const input = { name: 'Digital Piano', state: 'connected', onmidimessage: null as ((e: object) => void) | null }
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null }) })
    Object.assign(window, { key: (note: number, force: number) => {
      for (const f of [force, 0]) input.onmidimessage!({ data: new Uint8Array([0x90, note, f]), timeStamp: performance.now() })
    } })
  })
  await page.getByLabel('3 notes').uncheck()
  await page.getByLabel('Show the key and scale').uncheck()
  await shot('setup')
  await button('Start').click()
  await expect(page.getByText(/^First note: [A-G]/)).toBeVisible()
  await expect(page.getByText(/Key:/)).toHaveCount(0)
  await page.getByLabel('Listen to my keyboard').check()
  await expect(status).toHaveText('Listen…')
  // Two neighbouring notes are never both right.
  await answer(page, 'key', [60, 61, 62], 70)
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await expect(page.getByTestId('phrase-marks')).toContainText('of 2 notes')
  await shot('wrong')
  const notes = await shownNotes(page)
  expect(notes).toHaveLength(2)
  await answer(page, 'key', notes, 70)
  await expect(status).toHaveText('That was it!')
  // The second try is not counted, and the next question comes by itself.
  await expect(page.getByTestId('phrase-marks')).toHaveCount(0, { timeout: 5000 })
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await button(/^End/).click()

  await open('Drums')
  for (const name of ['Rest', 'Two eighths', 'Eighth between the beats']) await page.getByLabel(name, { exact: true }).uncheck()
  await button('Start').click()
  await page.evaluate(() => Object.assign(window, { strike: (n: number) => window.dispatchEvent(new KeyboardEvent('keydown', { key: n % 2 ? 'j' : 'f', code: n % 2 ? 'KeyJ' : 'KeyF' })) }))
  await answer(page, 'strike', [0, 1, 2, 3], 80)
  await expect(page.getByTestId('score')).toHaveText('1 of 1 correct', { timeout: 5000 })
  await shot('drums')
  await button(/^End/).click()
  await page.setViewportSize({ width: 390, height: 800 })
  await button('Start').click()
  await expect(status).toHaveText('Listen…')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await shot('phone')
  expect(errors).toEqual([])
  await app.close()
})
