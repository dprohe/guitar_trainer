import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { choose, wav } from './files'
import { launch } from './launch'
import { addSinger } from './singer'

test('a recording of a voice shows its pitch', async ({}, info) => {
  test.setTimeout(90_000)
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await addSinger(page)
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name }).click()
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Voice')
  await module('Technique')
  await button('Warm-ups').click()
  await button('One long note').click()
  await page.getByLabel('Tempo', { exact: true }).fill('160')
  await button('Record').click()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  // One choice of microphone is enough.
  await expect(page.getByRole('meter', { name: 'Input level' })).toHaveCount(1)
  const round = page.getByTestId('round')
  await page.keyboard.press('Space')
  await expect(round).toContainText('Sing!', { timeout: 15000 })
  const key = /Key: (\S+)/.exec(await round.innerText())![1]!
  const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
  await page.evaluate((m) => window.voice(m), 48 + names.indexOf(key) - 0.7)
  await expect(round).toContainText('Get ready', { timeout: 10000 })
  await page.keyboard.press('Space')
  await page.evaluate(() => window.voice(null))

  const pitch = page.getByTestId('take-pitch')
  await expect(pitch).toContainText('0 of 1 notes in tune.', { timeout: 15000 })
  await expect(pitch.locator('polyline')).not.toHaveCount(0)
  await expect(pitch.locator('.goal.wrong')).toHaveCount(1)
  await shot('round')
  await pitch.getByRole('button', { name: /^\w+[#b]?\d: (6|7)\d cents flat$/ }).click()
  await expect(button('Pause recording')).toBeVisible()
  await button('Pause recording').click()
  await button('Play repeat 1').click()
  await button('Pause recording').click()
  await expect(page.getByRole('img', { name: /^Your pitch, from / })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.setViewportSize({ width: 1100, height: 800 })

  // Nobody knows the melody of a song, so only the voice is drawn.
  const file = info.outputPath('Tune.wav')
  writeFileSync(file, wav(30, {}))
  await module('Songs')
  await choose(app, [file])
  await button('Add audio or tab files').click()
  await button('Tune').click()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  // The file takes a moment to load.
  await expect(button('Play (Space)')).toBeEnabled()
  await page.keyboard.press('Space')
  await expect(button('Pause (Space)')).toBeVisible()
  await page.evaluate(() => { window.voice(57); setTimeout(() => window.voice(64, 0.5), 2000) })
  await page.waitForTimeout(4500)
  await page.keyboard.press('Space')
  await page.evaluate(() => window.voice(null))
  const line = page.getByRole('img', { name: /^Your pitch, from / })
  await expect(button('Play recording')).toBeEnabled({ timeout: 15000 })
  await expect(line.locator('polyline')).not.toHaveCount(0, { timeout: 15000 })
  await shot('song')
  expect(errors).toEqual([])
  await app.close()
})
