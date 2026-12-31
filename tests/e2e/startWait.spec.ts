import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { FAKE_YOUTUBE } from './fakeYouTube'
import { choose, wav } from './files'
import { launch } from './launch'

test('audio files and videos can wait some seconds before they start', async ({}, info) => {
  const file = info.outputPath('Long.wav')
  writeFileSync(file, wav(60, {}))
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }))
  const count = page.locator('.count')
  const play = page.getByRole('button', { name: 'Play (Space)' })
  const pause = page.getByRole('button', { name: 'Pause (Space)' })
  const paused = () => page.locator('audio').evaluate((a: HTMLAudioElement) => a.paused)
  await page.getByRole('button', { name: 'Songs' }).click()
  await choose(app, [file])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Long' }).click()
  await page.getByLabel('Wait before starting').selectOption('3 s')

  // It can be stopped while it waits.
  await play.click()
  await expect(count).toHaveText('3')
  await page.keyboard.press('Space')
  await expect(count).toHaveCount(0)
  await expect(play).toBeVisible()
  await page.waitForTimeout(3300)
  expect(await paused()).toBe(true)

  // The wait takes as long as it says, and a position chosen meanwhile is kept.
  const pressed = Date.now()
  await page.keyboard.press('Space')
  await expect(count).toHaveText('2')
  await page.screenshot({ path: info.outputPath('wait.png'), fullPage: true })
  await page.getByLabel('Position', { exact: true }).fill('20')
  expect(await paused()).toBe(true)
  await expect.poll(paused, { intervals: [30] }).toBe(false)
  expect(Date.now() - pressed).toBeGreaterThan(2900)
  expect(Date.now() - pressed).toBeLessThan(4200)
  expect(await page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(19.9)
  await expect(count).toHaveCount(0)
  await pause.click()

  // Videos use the same setting, and one started inside the video itself does not wait.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Add a song from YouTube' }).click()
  await page.getByLabel('YouTube link').fill(`https://youtu.be/${'A'.repeat(11)}`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByLabel('Wait before starting')).toHaveValue('3')
  const running = () => page.evaluate(() => (window as unknown as { fakePlayer: { since: number | null } }).fakePlayer.since !== null)
  await play.click()
  await expect(count).toHaveText('2')
  expect(await running()).toBe(false)
  await expect.poll(running).toBe(true)
  await pause.click()
  await play.click()
  await expect(count).toBeVisible()
  await page.evaluate(() => (window as unknown as { fakePlayer: { playVideo: () => void } }).fakePlayer.playVideo())
  await expect(count).toHaveCount(0)
  await expect(pause).toBeVisible()
  expect(errors).toEqual([])
  await app.close()
})
