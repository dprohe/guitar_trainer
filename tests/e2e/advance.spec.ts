import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('a correct answer lets the scale finish before moving on', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  await page.getByRole('button', { name: 'Ear training' }).click()
  await page.getByRole('button', { name: 'Scales', exact: true }).click()
  // At 40 BPM a scale takes about 6.75 seconds.
  await page.getByRole('slider', { name: /Tempo/ }).fill('40')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const status = page.getByRole('status')
  let answeredAt = 0
  for (let total = 1; answeredAt === 0; total++) {
    await expect(async () => {
      await page.keyboard.press('1')
      await expect(page.getByTestId('score')).toHaveText(new RegExp(`of ${total} correct`), { timeout: 100 })
    }).toPass({ intervals: [50] })
    if ((await status.textContent())!.includes('✓')) answeredAt = Date.now()
    else await page.keyboard.press('Enter')
  }
  await page.waitForTimeout(2000)
  await expect(status).toContainText('✓')
  // A replay must be allowed to finish too, so this restarts the wait.
  await page.keyboard.press('Space')
  await page.waitForTimeout(6000)
  await expect(status).toContainText('✓')
  await expect(status).toHaveText('', { timeout: 3000 })
  await app.close()
})
