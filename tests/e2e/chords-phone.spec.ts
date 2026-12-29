import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('chord drawing and chord changes fit a phone screen', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(411, 816))
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  const goTo = async (name: string) => {
    await page.getByRole('button', { name: '☰ Menu' }).click()
    await page.getByRole('button', { name, exact: true }).click()
  }
  await goTo('Theory')
  await page.getByLabel('Exercise').selectOption('Draw a chord')
  await page.screenshot({ path: info.outputPath('setup.png') })
  expect(await fits()).toBe(true)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'A string, fret 3', exact: true }).click()
  await page.screenshot({ path: info.outputPath('draw.png') })
  expect(await fits()).toBe(true)
  await page.getByRole('button', { name: 'End' }).click()
  await goTo('Technique')
  await page.getByLabel('Exercise').selectOption('Chord changes')
  await page.getByText('Chords to choose from').click()
  await page.getByRole('button', { name: 'Practice these changes' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('picker.png'), fullPage: true })
  expect(await fits()).toBe(true)
  await page.getByRole('button', { name: 'Practice these changes' }).click()
  await expect(page.locator('.chord-name')).toHaveText(['G', 'D', 'Em', 'C'])
  await page.screenshot({ path: info.outputPath('player.png') })
  expect(await fits()).toBe(true)
  await app.close()
})
