import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('the tuner names the string, says which way to turn, and survives a missing input', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Stands in for the guitar. Real microphones are never opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const [string, volume, out] = [context.createOscillator(), context.createGain(), context.createMediaStreamDestination()]
    string.type = 'sawtooth'
    volume.gain.value = 0
    string.connect(volume).connect(out)
    string.start()
    const state = { broken: true, opened: '' }
    Object.assign(window, { guitar: state, pluck: (hz: number) => { string.frequency.value = hz; volume.gain.value = hz ? 0.2 : 0 } })
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      if (state.broken) throw new DOMException('', 'NotReadableError')
      state.opened = JSON.stringify(wanted)
      await context.resume()
      return out.stream.clone()
    }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([['default', 'Default - Mic'], ['k1', 'PRIMARY (KATANA)']]
      .map(([deviceId, label]) => ({ deviceId, label, kind: 'audioinput', groupId: '' }) as MediaDeviceInfo))
  })
  await page.reload()
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const pluck = (hz: number) => page.evaluate((hz) => (window as unknown as { pluck: (hz: number) => void }).pluck(hz), hz)
  const [note, advice] = [page.getByTestId('tuner-note'), page.getByTestId('tuner-advice')]

  await button('Technique').click()
  await button('Tuner').click()
  await expect(page.getByRole('alert')).toContainText('Another program may be using it')
  await page.evaluate(() => { (window as unknown as { guitar: { broken: boolean } }).guitar.broken = false })
  await button('Try again').click()
  await expect(advice).toHaveText('Play one string.')

  await pluck(108.6)
  await expect(note).toHaveText('A')
  await expect(advice).toHaveText('Too low: tighten the string -22 cents')
  await page.screenshot({ path: info.outputPath('low.png'), fullPage: true })
  await pluck(110)
  await expect(advice).toHaveText(/^In tune/)
  await page.screenshot({ path: info.outputPath('good.png'), fullPage: true })
  await button('String 6, E').click()
  await expect(advice).toHaveText(/^Too high: loosen the string \+500 cents/)
  await pluck(0)
  await expect(advice).toHaveText('Play one string.')
  // The app's own note is not taken for the guitar.
  await button('Hear it').click()
  await expect(advice).toHaveText('Listen…')
  await pluck(82.41)
  await page.waitForTimeout(500)
  await expect(advice).toHaveText('Listen…')
  await expect(advice).toHaveText(/^In tune/)

  await page.getByLabel('Listen to').selectOption('PRIMARY (KATANA)')
  await expect.poll(() => page.evaluate(() => (window as unknown as { guitar: { opened: string } }).guitar.opened)).toContain('k1')
  await page.getByLabel('Tuning', { exact: true }).selectOption('Drop D')
  await pluck(73.42)
  await expect(note).toHaveText('D')
  await expect(advice).toHaveText(/^In tune/)
  await page.getByLabel('Tuning', { exact: true }).selectOption('Any note')
  await pluck(233.08)
  await expect(note).toHaveText('A# / Bb')

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(411, 816))
  await page.getByLabel('Tuning', { exact: true }).selectOption('7 strings')
  await expect(note).toHaveText('B')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })

  // Remembered, and the input is also used for recording, which stays off.
  await page.getByLabel('Exercise').selectOption('Spider')
  await button('Spider 1-2-3-4').click()
  await expect(button('Record')).toHaveAttribute('aria-pressed', 'false')
  await button('Back').click()
  await page.getByLabel('Exercise').selectOption('Tuner')
  await expect(page.getByLabel('Tuning', { exact: true })).toHaveValue('seven')
  await expect(page.getByLabel('Listen to')).toHaveValue('k1')
  expect(errors).toEqual([])
  await app.close()
})
