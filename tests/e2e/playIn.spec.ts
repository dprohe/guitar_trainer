import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'

/** Pretends that something is connected, which plays `plan`: for each place in the pattern, when after it which note is played, and for how long. */
type Plan = Record<string, [after: number, note: number, force: number, held?: number][]>
const connect = (page: Page, name: string) => page.evaluate((device) => {
  const input = { name: device, state: 'connected', onmidimessage: null as ((e: object) => void) | null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null }) })
  const send = (note: number, force: number) => input.onmidimessage?.({ data: new Uint8Array([0x90, note, force]), timeStamp: performance.now() })
  let last = ''
  const watch = () => {
    requestAnimationFrame(watch)
    const now = document.querySelector('[data-testid="play-in"]')?.textContent ?? ''
    if (now === last) return
    last = now
    for (const [after, note, force, held] of (window as unknown as { plan?: Plan }).plan?.[now] ?? []) setTimeout(() => {
      send(note, force)
      if (held) setTimeout(() => send(note, 0), held)
    }, after)
  }
  watch()
}, name)
const setPlan = (page: Page, plan: Plan) => page.evaluate((p) => { (window as unknown as { plan: Plan }).plan = p }, plan)

async function open(page: Page, instrument: string) {
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption(instrument)
  await page.locator('header button[aria-expanded="true"]').click()
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
  await page.getByRole('button', { name: 'Your patterns', exact: true }).click()
  await page.getByRole('button', { name: 'New pattern', exact: true }).click()
  await page.getByText('Play it instead of writing it').click()
}

test('a drum pattern is played on a kit, with triplets among sixteenth notes', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await connect(page, 'Alesis Nitro Max')
  await open(page, 'Drums')
  await page.getByLabel('Listen to my electronic kit').check()
  await expect(page.getByTestId('kit-status')).toHaveText('Connected: Alesis Nitro Max')
  await page.getByLabel('Name').fill('Triplet fill')
  await page.getByLabel('Tempo').fill('60')
  await setPlan(page, { 'Bar 1, beat 1': [[0, 36, 90], [500, 38, 90]], 'Bar 1, beat 2': [[0, 38, 90], [250, 38, 90], [750, 38, 20]], 'Bar 1, beat 4': [[0, 38, 90], [333, 38, 90], [667, 38, 90]] })
  await button('Record what I play').click()
  await expect(page.getByLabel('Name')).not.toBeFocused()
  await expect(page.getByLabel('Grid of bar 1, beat 4')).toHaveValue('3', { timeout: 15_000 })
  await expect(page.getByTestId('play-in')).toHaveText('Bar 1, beat 1')
  // The second time through, the hi-hat is added.
  await setPlan(page, { 'Bar 1, beat 3': [[0, 42, 90]] })
  await expect(button('Closed hi-hat, step 9: note')).toBeVisible({ timeout: 8000 })
  await button('Stop recording').click()
  for (const name of ['Bass drum, step 1: note', 'Snare, step 3: note', 'Snare, step 5: note', 'Snare, step 6: note', 'Snare, step 8: ghost note', 'Snare, step 13: note', 'Snare, step 14: note', 'Snare, step 15: note']) {
    await expect(button(name)).toBeVisible()
  }
  await page.screenshot({ path: info.outputPath('drums.png'), fullPage: true })

  // As sixteenth notes and back: what was played is put in its place again.
  await page.getByLabel('Grid of bar 1, beat 4').selectOption('4')
  await expect(button('Snare, step 16: note')).toBeVisible()
  await page.getByLabel('Grid of bar 1, beat 4').selectOption('3')
  await expect(button('Snare, step 15: note')).toBeVisible()
  // A coarser grid has no place for some notes, so the app asks.
  await page.getByLabel('Grid', { exact: true }).selectOption('1')
  await expect(page.getByRole('alert')).toContainText('do not fit this grid')
  await button('Keep the grid as it was').click()
  await expect(button('Snare, step 15: note')).toBeVisible()
  await button('Listen').click()
  await expect(button('Listen')).toBeVisible({ timeout: 15_000 })
  await button('Save').click()
  await button('Triplet fill').click()
  await expect(page.locator('.tab svg')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('drums-saved.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})

test('a piano pattern is played one hand at a time', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await connect(page, 'Digital Piano')
  await open(page, 'Piano')
  await page.getByLabel('Listen to my keyboard').check()
  await page.getByLabel('Name').fill('Two hands')
  await page.getByLabel('Tempo').fill('60')
  await setPlan(page, { 'Bar 1, beat 1': [[0, 60, 80, 850], [10, 64, 80, 850]], 'Bar 1, beat 2': [[0, 67, 80, 900]], 'Bar 1, beat 3': [[0, 72, 80, 1800]] })
  await button('Record what I play').click()
  await expect(button('Record what I play')).toBeVisible({ timeout: 20_000 })
  for (const name of [/^C4, step 1: right hand, quarter/, /^E4, step 1: right hand, quarter/, /^G4, step 5: right hand, quarter/, /^C5, step 9: right hand, half/]) await expect(button(name)).toBeVisible()
  await page.getByLabel('I play', { exact: true }).selectOption('L')
  await setPlan(page, { 'Bar 1, beat 1': [[0, 48, 80, 3800]] })
  await button('Record what I play').click()
  await expect(button('Record what I play')).toBeVisible({ timeout: 20_000 })
  await expect(button(/^C3, step 1: left hand, whole/)).toBeVisible()
  await expect(button(/^C4, step 1: right hand/)).toBeVisible()
  await button('Undo the recording').click()
  await expect(button('C3, step 1: nothing')).toBeVisible()
  await page.screenshot({ path: info.outputPath('piano.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('piano-phone.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})
