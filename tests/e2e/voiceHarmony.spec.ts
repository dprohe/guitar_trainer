import { expect, test } from '@playwright/test'
import { launch } from './launch'
import { addSinger, NOTE_NAMES } from './singer'

test('a harmony is sung while the melody plays', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await addSinger(page)
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const sing = (midi: number | null) => page.evaluate((m) => window.voice(m), midi)
  const status = page.getByTestId('sing-status')
  const sung = page.getByTestId('sung')
  const chart = page.getByRole('img', { name: /^Your part: / })
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Voice')
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique' }).click()
  await button('Sing the harmony').click()
  await page.getByLabel('Above, mostly 3rds').uncheck()
  await expect(page.getByLabel('Play the chords')).toBeChecked()
  await page.getByLabel(/^Tempo/).fill('140')
  await shot('setup')
  await button('Start').click()
  await page.getByLabel('Continue when correct').uncheck()
  await expect(page.getByRole('heading', { name: 'Sing the lower part, which moves little' })).toBeVisible()
  await expect(status).toHaveText('Listen…')
  await expect(button('Sing (Enter)')).toBeDisabled()
  await expect(status).toHaveText('Ready when you are.', { timeout: 12000 })
  const own = async () => [...(await chart.getAttribute('aria-label'))!.matchAll(/([A-G][#b]?)(\d)/g)].map(([, name, octave]) => NOTE_NAMES.indexOf(name!) + 12 * (Number(octave) + 1))

  await page.keyboard.press('Enter')
  await expect(status).toContainText('Get ready')
  const notes = await own()
  await sing(notes[0]! + 0.1)
  await expect(status).toHaveText('Sing!')
  // The chart tells when each note begins.
  const starts = await chart.locator('.goal').evaluateAll((all) => all.map((r) => Number(r.getAttribute('x'))))
  await page.evaluate(([midi, xs]) => new Promise<void>((done) => {
    const line = () => Number(document.querySelector('.pitch-line.part line.note')?.getAttribute('x1') ?? Infinity)
    const step = () => {
      const now = line()
      if (now === Infinity) { done(); return }
      const i = xs!.findLastIndex((x) => x <= now + 4)
      window.voice(midi![Math.max(0, i)]! + 0.1)
      setTimeout(step, 15)
    }
    step()
  }), [notes, starts])
  await expect(page.getByTestId('score')).toHaveText('1 of 1 correct', { timeout: 12000 })
  await expect(sung).toContainText(/\d+ of \d+ notes in tune\./)
  await shot('sung')

  // Again, not counted, and stopped by hearing both parts once more
  await sing(null)
  await button('Sing it again').click()
  await expect(status).toContainText('Get ready')
  await button(/^Play again/).click()
  await expect(status).toHaveText('Listen…')
  await expect(status).toContainText('Sing it again', { timeout: 12000 })

  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Ready when you are.', { timeout: 12000 })
  await expect(sung).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('score')).toHaveText('1 of 2 correct', { timeout: 14000 })
  await expect(sung).toContainText('I did not hear you on')
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await shot('phone')
  expect(errors).toEqual([])
  await app.close()
})
