import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('drums have a staff, a key that can be changed, pads and rhythm quizzes', async ({}, info) => {
  const dataDir = info.outputPath('data')
  let { app, page } = await launch(dataDir)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name, exact: true }).click()
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })

  await module('Theory')
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  // Theory is not there for drums.
  await expect(page.getByRole('navigation', { name: 'Modules' }).getByRole('button')).toHaveText(['Sessions', 'Rhythm', 'Technique', 'Songs', 'Licks', 'Improv'])
  await expect(button('Guide')).toHaveCount(0)
  await page.locator('header button[aria-expanded="true"]').click()

  await module('Technique')
  await expect(button('Tuner')).toHaveCount(0)
  await button('Fills').click()
  await button('Around the kit').click()
  await expect(page.locator('.tab svg.staff')).toHaveCount(2)
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => document.fonts.check('40px Bravura'))).toBe(true)
  await shot('fill')
  await button('Back').click()

  await button('Rudiments').click()
  await button('Flam accent').click()
  await expect(page.locator('.tab svg.staff')).toHaveCount(1)
  await shot('flam')
  await button('Back').click()
  await button('Funk and ghost notes').click()
  await button('Linear groove').click()
  await shot('linear')
  await button('Back').click()

  // The place of the snare changes at once, without leaving the music.
  await button('Rock and pop').click()
  await button('Four bars with a crash').click()
  const crash = page.locator('.tab svg.staff').first().locator('text.music').nth(3)
  // Three bars fit on the first line. Only the two lines begin with a clef.
  await expect(page.locator('.tab svg.staff text.music', { hasText: '\uE069' })).toHaveCount(2)
  const tops = await page.locator('.bar-tab').evaluateAll((bars) => bars.map((b) => (b as HTMLElement).offsetTop))
  expect(new Set(tops).size).toBe(2)
  const before = Number(await crash.getAttribute('y'))
  await page.getByText('Change where drums are written').click()
  await page.getByLabel('Place of Crash cymbal').selectOption('Line 5')
  await expect(page.getByRole('alert')).toContainText('Crash cymbal and Ride cymbal look the same')
  await expect(page.getByLabel('Notehead of Open hi-hat').locator('option')).toHaveText(['Round, circle above', 'Cross, circle above', 'Cross in a circle', 'Diamond, circle above', 'Triangle, circle above'])
  await expect(page.getByLabel('Notehead of Closed hi-hat').locator('option:checked')).toHaveText('Cross')
  await page.getByLabel('Notehead of Crash cymbal').selectOption('Triangle')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(Number(await crash.getAttribute('y'))).not.toBe(before)
  await page.getByLabel('Middle tom', { exact: true }).uncheck()
  await expect(page.getByLabel('Place of Middle tom')).toHaveCount(0)
  await shot('key')
  await page.getByText('Change where drums are written').click()

  // Without a kit
  await page.getByLabel(/Play the drums with keys/).check()
  await page.getByRole('button', { name: /Bass drum/ }).click()
  await expect(page.getByTestId('stroke')).toContainText('Press Play')
  await button('Play (Space)').click()
  // Nothing is judged during the count-in, a bar of 70 BPM.
  await page.waitForTimeout(3800)
  for (let i = 0; i < 12; i++) { await page.keyboard.press(i % 2 ? 'k' : 'f'); await page.waitForTimeout(140) }
  await expect(page.getByTestId('stroke')).toContainText(/on time|early|late|not written here/)
  await page.keyboard.press('7')
  await button('Stop (Space)').click()
  await expect(page.getByTestId('recent')).toHaveText('This session: 7')
  await shot('pads')
  await button('Back').click()

  // A pattern of the user's own, with only the drums in the kit
  await button('Your patterns').click()
  await button('New pattern').click()
  await expect(button('Middle tom, step 1: nothing')).toHaveCount(0)
  await page.getByLabel('Name').fill('My groove')
  await button('Snare, step 3: nothing').click()
  await button('Snare, step 3: note').click()
  await expect(button('Snare, step 3: accent')).toBeVisible()
  await button('Bass drum, step 1: nothing').click()
  await shot('editor')
  await button('Save').click()
  await button('My groove').click()
  await expect(page.locator('.tab svg.staff')).toHaveCount(1)

  // On a phone every bar is a line of its own, and nothing sticks out.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(411, 816))
  await expect(page.getByRole('button', { name: '☰ Menu' })).toBeVisible()
  await shot('phone')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1100, 800))
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible()

  await module('Rhythm')
  await button('Start').click()
  await expect(page.locator('.answers button svg.staff')).toHaveCount(4)
  await page.waitForTimeout(6300)
  await page.keyboard.press('1')
  await expect(page.getByTestId('score')).toContainText('of 1 correct')
  await shot('hear')
  await page.keyboard.press('Escape')
  await button('Count what you read').click()
  await button('Start').click()
  await expect(page.getByTestId('rhythm').locator('svg.staff')).toHaveCount(1)
  await shot('count')
  await page.keyboard.press('Escape')

  await module('Improv')
  await button('Make a backing track').click()
  await button('Save').click()
  await expect(page.getByLabel('Drums', { exact: true })).toHaveValue('0')
  await expect(page.getByText('Notes to improvise with')).toHaveCount(0)

  // Everything is still there after a restart.
  await app.close()
  ;({ app, page } = await launch(dataDir))
  await expect(page.locator('header')).toContainText('Drums')
  await expect(page.getByText(/Rhythm: 10 min/).first()).toBeVisible()
  await module('Technique')
  await expect(page.getByRole('row', { name: /Four bars with a crash/ })).toContainText('7.0')
  await button('Drum key').click()
  await expect(page.getByLabel('Place of Crash cymbal')).toHaveValue('0')
  await expect(page.getByLabel('Middle tom', { exact: true })).not.toBeChecked()
  expect(errors).toEqual([])
  await app.close()
})

test('strokes on the beat are heard as on time', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  await button('Technique').click()
  await button('Rock and pop').click()
  await button('Basic rock beat').click()
  await page.getByLabel(/Play the drums with keys/).check()
  // Strikes the hi-hat whenever the line on the staff reaches an eighth note.
  await page.evaluate(() => {
    let last = -1
    const watch = () => {
      requestAnimationFrame(watch)
      const line = document.querySelector<HTMLElement>('.tab .cursor')!
      const bar = document.querySelector<HTMLElement>('.bar-tab')!
      if (line.hidden) return
      const x = new DOMMatrix(getComputedStyle(line).transform).m41 - bar.offsetLeft - 76
      const eighth = Math.floor((x / (bar.offsetWidth - 76)) * 8)
      if (eighth !== last) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd' }))
      last = eighth
    }
    watch()
  })
  await button('Play (Space)').click()
  const score = page.getByTestId('pad-score')
  await expect(score).toContainText('8 of 12 notes', { timeout: 15_000 })
  const text = await score.innerText()
  console.log(text)
  expect(text).not.toContain('extra')
  expect(Number(/average (\d+)/.exec(text)?.[1] ?? 0)).toBeLessThan(45)
  await app.close()
})
