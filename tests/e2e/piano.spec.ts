import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('piano has a grand staff, keys that follow the music, and its own scales and chords', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name, exact: true }).click()
  const shot = async (name: string) => {
    await expect(page.getByText('Loading…')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  }
  /** The pickers of other sections stay in place while hidden. */
  const pick = (label: string) => page.locator('main section:not([hidden])').getByLabel(label, { exact: true })
  const clefs = (glyph: string) => page.locator('.tab svg.staff text.music', { hasText: glyph })

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Piano')
  await expect(page.getByRole('navigation', { name: 'Modules' }).getByRole('button')).toHaveText(['Sessions', 'Ear training', 'Reading', 'Theory', 'Rhythm', 'Technique', 'Songs', 'Licks', 'Improv'])

  // The guide shows keys in place of a neck.
  await button('Guide').click()
  await button('Dorian').click()
  await expect(page.getByRole('img', { name: 'C4: C, root' })).toBeVisible()
  await expect(page.getByText('Shape on the neck')).toHaveCount(0)
  await shot('guide')
  await page.locator('header button[aria-expanded="true"]').click({ timeout: 500 }).catch(() => undefined)

  await module('Technique')
  await expect(button('Tuner')).toHaveCount(0)
  await expect(button('Electronic kit')).toHaveCount(0)
  await pick('Key').selectOption('Eb')
  await pick('Scale').selectOption('Harmonic minor')
  await pick('Length').selectOption('2 octaves')
  await pick('Rhythm').selectOption('Sixteenth notes')
  await button('Practice this scale').click()
  await expect(page.getByRole('heading', { name: 'Eb harmonic minor · both hands · 2 octaves' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // Each line begins with its two clefs, and the bars after it have none.
  const lines = new Set(await page.locator('.bar-tab').evaluateAll((bars) => bars.map((b) => (b as HTMLElement).offsetTop))).size
  await expect(clefs('\uE050')).toHaveCount(lines)
  await expect(clefs('\uE062')).toHaveCount(lines)
  await expect(page.getByRole('img', { name: 'D#4: Eb, right hand, finger 3' })).toBeVisible()
  await shot('scale')
  await button('Back').click()
  await expect(pick('Scale')).toHaveValue('harmonicMinor')

  await button('Chords and arpeggios').click()
  await pick('Chord').selectOption('Major')
  await pick('Exercise').selectOption('Arpeggio over two octaves')
  await button('Practice this chord').click()
  await shot('arpeggio')
  await button('Back').click()
  await pick('Chord').selectOption('Diminished 7')
  await expect(pick('Exercise')).toHaveValue('blocked')
  await button('Practice this chord').click()
  await shot('chord')
  await button('Back').click()

  for (const [section, name] of [['Hands together', 'Three against two'], ['Hands together', 'Taking turns'], ['Hands together', 'Long and short'], ['Accompaniment', 'Waltz'], ['Accompaniment', 'Two, five, one'], ['Accompaniment', 'Blues shuffle'], ['Accompaniment', 'Chords in a pop rhythm'], ['Five fingers', 'Hanon no. 1']] as const) {
    await button(section).click()
    await button(name).click()
    await page.waitForTimeout(150)
    await shot(name.replace(/\W+/g, '-'))
    await button('Back').click()
  }

  // The keys follow the music.
  await button('Hands together').click()
  await button('Two notes against one').click()
  await page.getByLabel('Play the left hand').uncheck()
  await button('Play (Space)').click()
  await expect(page.getByRole('img', { name: /finger/ }).first()).toBeVisible()
  await expect(page.getByRole('img', { name: 'F4: F, right hand, finger 4' })).toBeVisible({ timeout: 12_000 })
  await expect(page.locator('.cursor')).toBeVisible()
  await shot('playing')
  await page.keyboard.press('8')
  await button('Stop (Space)').click()
  await expect(page.getByTestId('recent')).toHaveText('This session: 8')
  await page.setViewportSize({ width: 390, height: 800 })
  await shot('phone')
  await page.setViewportSize({ width: 1200, height: 800 })
  await button('Back').click()
  await button('Continue').click()
  await expect(button('Two notes against one')).toBeVisible()

  await module('Improv')
  await button('Make a backing track').click()
  await button('Save').click()
  await expect(page.getByLabel('Guitar', { exact: true })).toHaveValue('1')
  await expect(page.getByRole('img', { name: /in the chord/ }).first()).toBeVisible()
  await shot('backing')
  expect(errors).toEqual([])
  await app.close()
})

test('piano has quizzes about reading, and exercises in every key', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name, exact: true }).click()
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const key = page.locator('main section:not([hidden])').getByLabel('Key', { exact: true })
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Piano')
  await page.locator('header button[aria-expanded="true"]').click()

  await module('Reading')
  await button('Sevenths').click()
  await shot('setup')
  await button('Start').click()
  await expect(page.getByTestId('sheet')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (let i = 0; i < 4; i++) {
    await shot(`chord${i}`)
    await page.keyboard.press('1')
    await expect(page.getByTestId('score')).toContainText(`of ${i + 1} correct`)
    await page.keyboard.press('Enter')
  }
  await button(/^End/).click()
  await button('Name the key').click()
  await button('All').click()
  await button('Start').click()
  for (let i = 0; i < 4; i++) {
    await expect(page.getByRole('heading', { name: /Which (major|minor) key is this/ })).toBeVisible()
    await shot(`key${i}`)
    await page.keyboard.press('2')
    await expect(page.getByTestId('score')).toContainText(`of ${i + 1} correct`)
    await page.keyboard.press('Enter')
  }
  await button(/^End/).click()

  await module('Technique')
  await button('Accompaniment').click()
  await key.selectOption('Eb')
  await shot('section')
  await button('Alberti bass').click()
  await expect(page.getByRole('heading', { name: 'Alberti bass · Eb' })).toBeVisible()
  await expect(page.getByText('Loading…')).toHaveCount(0)
  await shot('eb')
  await button('Play (Space)').click()
  await page.keyboard.press('7')
  // Another key is another exercise, with its own scores.
  await key.selectOption('B')
  await expect(page.getByRole('heading', { name: 'Alberti bass · B' })).toBeVisible()
  await expect(button('Play (Space)')).toBeVisible()
  await shot('b')
  await button('Back').click()
  await expect(key).toHaveValue('B')
  await button('Continue').click()
  await expect(button('Alberti bass · Eb')).toBeVisible()
  await expect(button('Alberti bass · B')).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})
