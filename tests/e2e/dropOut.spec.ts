import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('the metronome goes silent for some bars, and the playing in them is compared', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const silent = page.getByTestId('silent')
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  await button('Technique').click()

  // On its own. The lights stop too, or they would give the beat away.
  await button('Metronome').click()
  await page.getByLabel('Go silent for some bars').check()
  await page.getByLabel('Heard', { exact: false }).selectOption('1 bar')
  await page.getByRole('button', { name: /^Start/ }).click()
  await expect(page.locator('.beats .on')).toHaveCount(1)
  await expect(silent).toBeVisible({ timeout: 6000 })
  await expect(page.locator('.beats .on')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('metronome.png'), fullPage: true })
  await expect(silent).toHaveCount(0, { timeout: 4000 })
  await expect(page.locator('.beats .on')).toHaveCount(1)
  await page.getByRole('button', { name: /^Stop/ }).click()

  // In an exercise, with a drummer who slows down as soon as it is silent
  await button('Rock and pop').click()
  await button('Basic rock beat').click()
  await page.getByLabel(/Play the drums with keys/).check()
  await page.getByLabel('Score me automatically').check()
  await page.getByLabel('Go silent for some bars').check()
  await expect(page.getByLabel('Heard', { exact: false })).toHaveValue('1')
  await page.evaluate(() => {
    const beat = 60_000 / parseInt(document.querySelector('[data-testid="tempo"]')!.textContent!)
    const watch = () => {
      if (document.querySelector<HTMLElement>('.tab .cursor')!.hidden) { requestAnimationFrame(watch); return }
      const start = performance.now()
      for (let i = 1; i < 72; i++) {
        const late = Math.floor(i / 8) % 2 === 1 ? 55 : 0
        setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd' })), start + (i * beat) / 2 + late - performance.now())
      }
    }
    watch()
  })
  await button('Play (Space)').click()
  await expect(silent).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.tab .cursor')).toBeHidden()
  const result = page.getByTestId('silence-result')
  await expect(result).toContainText('you slow down', { timeout: 25_000 })
  console.log(await result.innerText())
  // Every other bar is silent, and those are not scored.
  await expect(page.getByTestId('recent')).toHaveText(/^This session: \d+( ·|$)/)
  await page.screenshot({ path: info.outputPath('exercise.png'), fullPage: true })
  await button('Stop (Space)').click()
  expect(errors).toEqual([])
  await app.close()
})
