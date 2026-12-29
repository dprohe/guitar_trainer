import { expect, test } from '@playwright/test'
import { launch } from './launch'

// Runs the built app: `npm run build` must come first.
test('quiz results survive a restart and stay with their profile', async ({}, info) => {
  const dataDir = info.outputPath('data')
  let { app, page } = await launch(dataDir)
  await page.getByRole('button', { name: 'Ear training' }).click()
  await expect(page.getByRole('checkbox', { name: 'Perfect 4th' })).toBeChecked()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Continue when correct').uncheck()
  await page.getByLabel('Sound').selectOption('Piano')
  for (let i = 1; i <= 4; i++) {
    // Alternate between clicking and the keyboard.
    await expect(async () => {
      if (i % 2) await page.getByRole('button', { name: /Perfect 4th/ }).click({ timeout: 500 })
      else await page.keyboard.press('1')
      await expect(page.getByTestId('score')).toHaveText(new RegExp(`of ${i} correct`), { timeout: 500 })
    }).toPass()
    await expect(page.getByRole('status')).toHaveText(/Correct|That was Perfect 5th/)
    await page.keyboard.press('Space')
    await page.keyboard.press('Enter')
  }
  const right = (await page.getByTestId('score').textContent())!.split(' ')[0]!
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  const expected = `4 answers, ${Number(right) * 25}% correct`
  await expect(page.getByTestId('overall')).toContainText(expected)
  await page.screenshot({ path: info.outputPath('progress.png'), fullPage: true })
  await app.close()

  ;({ app, page } = await launch(dataDir))
  await page.getByRole('button', { name: 'Ear training' }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByLabel('Sound')).toHaveValue('piano')
  await page.screenshot({ path: info.outputPath('sound.png') })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await expect(page.getByTestId('overall')).toContainText(expected)
  await page.getByRole('button', { name: 'Player 1' }).click()
  await page.getByRole('button', { name: 'Add profile' }).click()
  await page.getByLabel('Profile name').fill('Sam')
  await page.getByRole('button', { name: 'Save' }).click()
  // The screen starts afresh for the new profile.
  await expect(page.getByRole('button', { name: 'Sam' })).toBeVisible()
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await expect(page.getByText('No answers yet')).toBeVisible()
  await app.close()
})

test('every exercise starts and accepts an answer', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await page.getByRole('button', { name: 'Ear training' }).click()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  for (const name of ['Intervals', 'Chords', 'Scales', 'Progressions', 'Single notes']) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('button', { name: 'All', exact: true }).click()
    if (name === 'Progressions') {
      await page.getByLabel('Add your own').fill('I iii IV')
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      await expect(page.getByLabel('I → iii → IV', { exact: true })).toBeChecked()
    }
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await expect(async () => {
      await page.keyboard.press('1')
      await expect(page.getByTestId('score')).toHaveText(/of 1 correct/, { timeout: 300 })
    }).toPass()
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
    await page.keyboard.press('Escape')
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(380, 760))
  await page.getByLabel('Exercise', { exact: true }).selectOption('Chords')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.screenshot({ path: info.outputPath('phone.png') })
  expect(errors).toEqual([])
  await app.close()
})
