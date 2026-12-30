import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'

declare global { interface Window { key: (note: number, force: number) => void } }

/** Pretends that a keyboard is connected. */
const connect = (page: Page) => page.evaluate(() => {
  const input = { name: 'Digital Piano', state: 'connected', onmidimessage: null as ((e: object) => void) | null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null }) })
  window.key = (note, force) => input.onmidimessage!({ data: new Uint8Array([0x90, note, force]), timeStamp: performance.now() })
})

test('a piano keyboard is checked, scored and used to answer, and progressions can be played in every key', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name, exact: true }).click()
  const press = (...notes: number[]) => page.evaluate((all) => { for (const n of all) window.key(n, 80) }, notes)
  const release = (...notes: number[]) => page.evaluate((all) => { for (const n of all) window.key(n, 0) }, notes)
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const pick = (label: string) => page.locator('main section:not([hidden])').getByLabel(label, { exact: true })

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Piano')
  await module('Technique')
  await button('Keyboard').click()
  await page.getByLabel('Listen to my keyboard').check()
  await expect(page.getByTestId('kit-status')).toContainText(/No keyboard found yet|Connected/)
  await page.reload()
  await connect(page)
  await module('Technique')
  await button('Keyboard').click()
  await expect(page.getByTestId('kit-status')).toHaveText('Connected: Digital Piano')
  await page.getByLabel('Let the app make its sounds').check()
  await press(60, 64)
  await expect(page.getByTestId('last-key')).toHaveText('E4, force 80 of 127')
  await expect(page.getByRole('img', { name: 'C4: pressed' })).toBeVisible()
  await shot('keyboard')
  await release(60, 64)
  await expect(page.getByRole('img', { name: 'C4: pressed' })).toHaveCount(0)
  await page.getByLabel('Let the app make its sounds').uncheck()

  // Plays what the keys on the screen show for the right hand.
  await button('Scales').click()
  await pick('Rhythm').selectOption('Quarter notes')
  await button('Practice this scale').click()
  await page.getByLabel('I play').selectOption('The right hand')
  await page.getByLabel('Score me automatically').check()
  await page.evaluate(() => {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    let last = ''
    const watch = () => {
      requestAnimationFrame(watch)
      const line = document.querySelector<HTMLElement>('.tab .cursor')
      const now = line && !line.hidden ? document.querySelector('.keyboard .right')?.getAttribute('aria-label')?.split(':')[0] ?? '' : ''
      if (now === last) return
      const midi = (name: string) => names.indexOf(name.slice(0, -1)) + 12 * (Number(name.at(-1)) + 1)
      if (last) window.key(midi(last), 0)
      last = now
      if (now) window.key(midi(now), 80)
    }
    watch()
  })
  await button('Play (Space)').click()
  await expect(page.getByTestId('pad-score')).toContainText(/1[345] of 15 notes · on average/, { timeout: 40_000 })
  await expect(page.getByTestId('recent')).toHaveText(/This session: \d+/)
  await press(61)
  await expect(page.getByTestId('stroke')).toHaveText('C#4: not written here')
  await expect(page.getByRole('img', { name: 'C#4: pressed, but not written here' })).toBeVisible()
  await shot('checked')
  console.log(await page.getByTestId('pad-score').innerText(), '|', await page.getByTestId('recent').innerText())
  await release(61)
  await button('Stop (Space)').click()
  await button('Back').click()

  await button('Chord progressions').click()
  await pick('Progression').selectOption('Jazz two-five-one')
  await pick('Key').selectOption('Eb')
  await shot('progressions')
  await button('Practice this progression').click()
  await expect(page.getByRole('heading', { name: 'Jazz two-five-one in Eb · nearest inversion' })).toBeVisible()
  await expect(page.getByText('Fm7', { exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await shot('two-five-one')
  await page.getByLabel('Key', { exact: true }).selectOption('A')
  await expect(page.getByRole('heading', { name: 'Jazz two-five-one in A · nearest inversion' })).toBeVisible()
  await button('Back').click()
  await expect(pick('Key')).toHaveValue('A')
  await page.getByLabel('Chords in roman numerals').fill('i -> bVI -> ')
  await expect(button('Practice this progression')).toBeEnabled()
  await page.getByLabel('Chords in roman numerals').fill('i -> X')
  await expect(page.getByRole('alert')).toContainText('not a roman numeral chord')
  await expect(button('Practice this progression')).toBeDisabled()
  await page.getByLabel('Chords in roman numerals').fill('i -> bVI -> bVII -> i')
  await pick('Key').selectOption('C#')
  await pick('How to play').selectOption('Broken, in eighth notes')
  await button('Practice this progression').click()
  await expect(page.getByText('Loading…')).toHaveCount(0)
  await shot('broken')
  await button('Back').click()

  // A chord on the keyboard is an answer.
  await module('Reading')
  await button('Play the chord').click()
  await button('Start').click()
  await expect(page.getByRole('heading', { name: /^Play / })).toBeVisible()
  await shot('play-chord')
  await press(60, 61)
  await page.waitForTimeout(250)
  await expect(page.getByTestId('score')).toContainText('0 of 0')
  await press(62)
  await expect(page.getByTestId('score')).toContainText('of 1 correct')
  await shot('play-wrong')
  await release(60, 61, 62)
  await press(72)
  await expect(page.getByTestId('score')).toContainText('0 of 1 correct')
  await release(72)
  // Or on the screen
  const keys = page.locator('.keyboard [role=button]')
  for (const i of [0, 1, 2]) await keys.nth(i).click()
  await expect(page.locator('.keyboard [aria-pressed=true]')).toHaveCount(3)
  await button(/^Check/).click()
  await expect(page.getByTestId('score')).toContainText('0 of 2 correct')
  expect(errors).toEqual([])
  await app.close()
})
