import { expect, test } from '@playwright/test'
import { launch } from './launch'
import { addSinger, NOTE_NAMES } from './singer'

test('two notes in a row are checked for sliding', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await addSinger(page)
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const sing = (midi: number | null, seconds = 0) => page.evaluate(([m, s]) => window.voice(m!, s!), [midi, seconds])
  const status = page.getByTestId('sing-status')
  const sung = page.getByTestId('sung')

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Voice')
  // Reading needs no voice.
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Reading' }).click()
  await expect(page.getByRole('navigation', { name: 'Exercises' }).getByRole('button')).toHaveText(['Name the interval', 'Name the key', 'Name the chord', 'Name the chord note'])
  await button('Start').click()
  await expect(page.getByRole('img', { name: /^Two notes in the (treble|bass) clef$/ })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (let i = 0; i < 4; i++) {
    await page.screenshot({ path: info.outputPath(`interval${i}.png`) })
    await page.keyboard.press('1')
    await expect(page.getByTestId('score')).toContainText(`of ${i + 1} correct`)
    await page.keyboard.press('Enter')
  }
  await button(/^End/).click()
  await button('Name the chord note').click()
  await button('Sevenths').click()
  await button('Start').click()
  await expect(page.getByRole('heading', { name: /^What is this note in / })).toBeVisible()
  await expect(page.getByRole('img', { name: /^A note in the (treble|bass) clef$/ })).toBeVisible()
  await page.getByLabel('Continue when correct').uncheck()
  await page.getByRole('button', { name: 'Not in the chord' }).click()
  await expect(page.getByRole('status').filter({ hasText: / of | not in / })).toBeVisible()
  await page.screenshot({ path: info.outputPath('chord-note.png') })
  await button(/^End/).click()

  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique' }).click()
  await button('Move between notes').click()
  await button('Major and perfect').click()
  await page.getByLabel('Move to the second note in').selectOption('200 ms or less')
  await page.screenshot({ path: info.outputPath('setup.png'), fullPage: true })
  await button('Start').click()
  await page.getByLabel('Continue when correct').uncheck()
  await expect(page.getByRole('heading', { name: /^Sing both notes: an? .* (up|down)$/ })).toBeVisible()
  await expect(status).toHaveText('Now sing the first note.', { timeout: 8000 })

  // Which notes they were is only told after an answer, so the first one is wrong.
  await sing(40)
  await expect(status).toHaveText('Now go to the second note.')
  await sing(43)
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await expect(button('Hear yourself')).toBeVisible()
  await sing(null)
  await button('Hear yourself').click()
  await expect(button('Stop')).toBeVisible()
  await expect(button('Hear yourself')).toBeVisible({ timeout: 8000 })
  const [, a, x, b, y] = /From ([A-G][#b]?)(\d) (?:up|down) to ([A-G][#b]?)(\d)\./.exec(await page.getByRole('status').filter({ hasText: 'From' }).innerText())!
  const [from, to] = [NOTE_NAMES.indexOf(a!) + 12 * (Number(x) + 1), NOTE_NAMES.indexOf(b!) + 12 * (Number(y) + 1)]
  await sing(null)
  await button(/^Play again/).click()
  await expect(status).toHaveText('Listen…')
  await expect(status).toHaveText('Sing them again if you like; it is not counted.', { timeout: 8000 })

  const both = async (seconds: number) => {
    await sing(from)
    await expect(status).toContainText('Now go to the second note.')
    await sing(to, seconds)
  }
  await both(0)
  await expect(sung).toContainText('A clean move, without sliding.')
  await expect(sung).toContainText(/First note: (exactly|[1-5] cents)/)
  await expect(sung).toContainText(/Second note: (exactly|[1-5] cents)/)
  await page.screenshot({ path: info.outputPath('clean.png'), fullPage: true })
  await sing(null)
  await page.waitForTimeout(500)
  await both(0.6)
  await expect(sung).toContainText('You slid into the second note.')
  await expect(sung).toContainText(/First note: (exactly|[1-5] cents)/)
  await expect(status).toContainText('Sing them again')
  await page.screenshot({ path: info.outputPath('slid.png'), fullPage: true })
  await sing(null)
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})
