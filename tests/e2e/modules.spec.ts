import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('fretboard answers work by clicking and show up on the miss map', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await page.getByRole('button', { name: 'Fretboard' }).click()
  await page.getByLabel('6 (low E)').uncheck()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('img', { name: /^Marked: / })).toHaveCount(1)
  await page.keyboard.press('1')
  await expect(page.getByTestId('score')).toHaveText(/of 1 correct/)
  await page.screenshot({ path: info.outputPath('name-note.png'), fullPage: true })
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Find the note' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Continue when correct').uncheck()
  for (let i = 1; i <= 6; i++) {
    const spot = page.getByRole('button', { name: /string, fret \d+$/ })
    await expect(spot).toHaveCount(12)
    await spot.nth(i).click()
    await expect(page.getByTestId('score')).toHaveText(new RegExp(`of ${i} correct`))
    if (i === 6) await page.screenshot({ path: info.outputPath('find-note.png'), fullPage: true })
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await expect(page.getByTestId('overall')).toContainText('6 answers')
  await expect(page.getByRole('group', { name: 'Misses by position' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('miss-map.png'), fullPage: true })

  await page.getByRole('button', { name: 'Name the triad' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByRole('img', { name: /^Marked: / })).toHaveCount(3)
  await page.screenshot({ path: info.outputPath('triad.png'), fullPage: true })
  await app.close()
})

test('every theory exercise accepts an answer', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.getByRole('button', { name: 'Theory' }).click()
  for (const name of ['Name the chord', 'Name the scale', 'Missing note', 'Write a scale', 'Write a chord', 'Chords in a key']) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('button', { name: 'All', exact: true }).click()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await page.keyboard.press('1')
    if (name.startsWith('Write')) {
      await page.keyboard.press('5')
      await expect(page.getByTestId('score')).toHaveText('0 of 0 correct')
      await page.keyboard.press('Enter')
    }
    await expect(page.getByTestId('score')).toHaveText(/of 1 correct/)
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
    await page.keyboard.press('Escape')
  }
  await page.getByRole('checkbox', { checked: true }).first().waitFor()
  for (const box of await page.getByRole('checkbox', { checked: true }).all().then((b) => b.reverse())) await box.uncheck()
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveText('Choose at least one item.')
  expect(errors).toEqual([])
  await app.close()
})
