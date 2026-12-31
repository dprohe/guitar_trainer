import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'

declare global { interface Window { hit: (note: number, force: number) => void } }

/** Pretends that a kit is connected. */
const connectKit = (page: Page) => page.evaluate(() => {
  const input = { name: 'Alesis Nitro Max', state: 'connected', onmidimessage: null as ((e: object) => void) | null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.resolve({ inputs: new Map([['1', input]]), onstatechange: null }) })
  window.hit = (note, force) => input.onmidimessage!({ data: new Uint8Array([0x99, note, force]), timeStamp: performance.now() })
})

test('an electronic kit can be set up, measured and scored', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const hit = (note: number, force = 90) => page.evaluate(([n, f]) => window.hit(n!, f!), [note, force])
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const status = page.getByTestId('kit-status')

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  await button('Technique').click()
  await button('Electronic kit').click()
  // Without the pretending: the app is allowed to use MIDI, whether or not something is connected.
  await page.getByLabel('Listen to my electronic kit').check()
  await expect(status).toContainText(/No kit found yet|Connected/)

  await page.reload()
  await connectKit(page)
  await button('Technique').click()
  await button('Electronic kit').click()
  await expect(status).toHaveText('Connected: Alesis Nitro Max')
  await button('Choose the drums of a Nitro Max in the drum key').click()
  await expect(button('Choose the drums of a Nitro Max in the drum key')).toHaveCount(0)
  await hit(48)
  await expect(page.getByLabel('Drum for signal 48')).toHaveValue('tom1')

  // One pad after another. This snare sends a number of its own, and makes the tom tremble.
  await button('Set up the pads one by one').click()
  const setup = page.getByTestId('pad-setup')
  await expect(setup).toContainText('1 of 11')
  await hit(36)
  await expect(setup).toContainText('✓ Bass drum')
  await expect(setup).toContainText('Hit your snare now')
  await hit(36)
  await expect(setup.getByRole('alert')).toContainText('same signal as bass drum')
  await page.evaluate(() => { window.hit(48, 12); window.hit(60, 90) })
  await expect(setup).toContainText('✓ Snare')
  await shot('setup')
  await button('Save and stop').click()
  await hit(60)
  await expect(page.getByLabel('Drum for signal 60')).toHaveValue('snare')

  const timing = page.getByRole('group', { name: 'Timing of the kit' })
  await timing.getByRole('button', { name: 'Measure the delay' }).click()
  await page.evaluate(() => {
    const from = performance.now()
    let n = 0
    const next = () => { window.hit(60, 90); if (++n < 24) setTimeout(next, from + n * (60_000 / 90) - performance.now()) }
    next()
  })
  await expect(timing).toContainText('The app allows for this from now on', { timeout: 25_000 })
  await expect(timing.getByLabel('Delay')).not.toHaveValue('0')
  await shot('timing')
  await timing.getByLabel('Delay').fill('0')

  // The left hand is late and soft.
  await button('Rudiments').click()
  await button('Single stroke roll').click()
  await page.getByLabel('Score me automatically').check()
  await page.evaluate(() => {
    let last = -1
    const watch = () => {
      requestAnimationFrame(watch)
      const line = document.querySelector<HTMLElement>('.tab .cursor')
      const bar = document.querySelector<HTMLElement>('.bar-tab')
      if (!line || !bar || line.hidden) return
      const x = new DOMMatrix(getComputedStyle(line).transform).m41 - bar.offsetLeft - 76
      const step = Math.floor((x / (bar.offsetWidth - 76)) * 16)
      if (step === last || step < 0) return
      last = step
      if (step % 2) setTimeout(() => window.hit(60, 60), 30)
      else window.hit(60, 90)
    }
    watch()
  })
  await button('Play (Space)').click()
  const habits = page.getByTestId('habits')
  await expect(habits).toContainText(/Your left hand comes about \d+ ms later than your right/, { timeout: 20_000 })
  await expect(habits).toContainText(/Your left hand plays about \d+% softer/)
  await expect(page.getByTestId('recent')).toHaveText(/This session: \d+/)
  // A score of the user's own counts instead of the automatic one, not as well.
  await page.waitForTimeout(700)
  const count = async () => (await page.getByTestId('recent').innerText()).split(/[:,·]/).length
  const before = await count()
  await page.keyboard.press('2')
  await page.waitForTimeout(4300)
  expect(await count()).toBeLessThanOrEqual(before + 2)
  await expect(page.getByTestId('recent')).toContainText('2')
  // Less than 20 seconds would not be saved as practice.
  await page.waitForTimeout(8000)
  await button('Stop (Space)').click()
  await shot('habits')
  console.log(await page.getByTestId('recent').innerText(), '|', await page.getByTestId('pad-score').innerText(), '|', await habits.innerText())
  // It is there to look back on after leaving the exercise.
  await button('Back').click()
  await button('Timing over time').click()
  const history = page.getByTestId('timing-history')
  await history.getByRole('combobox').selectOption('Left hand compared with right')
  await expect(history).toContainText(/Your left hand comes about \d+ ms later than your right hand/)
  await shot('history')
  expect(errors).toEqual([])
  await app.close()
})
