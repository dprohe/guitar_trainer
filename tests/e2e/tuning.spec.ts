import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { testPhrase, wantedOf } from '../../src/core/listen/testTake'
import { launch } from './launch'

test('a test recording shows what was heard, and the settings are tuned to it', async ({}, info) => {
  test.setTimeout(120_000)
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  // Stands in for a guitar that plays some notes very softly. Real inputs are never opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const out = context.createMediaStreamDestination()
    window.pluck = (midi, after = 0, loud = 0.4) => {
      const [string, volume] = [context.createOscillator(), context.createGain()]
      const at = context.currentTime + after
      string.type = 'sawtooth'
      string.frequency.value = 440 * 2 ** ((midi - 69) / 12)
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(loud, at + 0.002)
      volume.gain.exponentialRampToValueAtTime(loud / 20, at + 0.2)
      volume.gain.linearRampToValueAtTime(0, at + 0.21)
      string.connect(volume).connect(out)
      string.start(at)
      string.stop(at + 0.22)
    }
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([{ deviceId: 'default', label: 'Default - Amp', kind: 'audioinput', groupId: '' } as MediaDeviceInfo])
  })
  await page.reload()
  const open = async () => {
    await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
    await button('Listening').click()
  }
  await open()
  await page.getByLabel('Listen to my guitar').check()
  await page.getByText('Advanced: tune the listening').click()

  const phrase = testPhrase('guitar')
  const beat = 60 / phrase.defaultTempo
  // Plays along from the first click of the count-in on
  await button('Record the phrase').click()
  await page.waitForFunction(() => document.querySelector('[role=status]')?.textContent?.includes('Play the phrase'))
  await page.evaluate((notes) => { notes.forEach((n, i) => window.pluck(n.midi, n.at, i % 7 === 5 ? 0.035 : 0.4)) }, wantedOf(phrase, 4 * beat))
  const result = page.getByTestId('tune-result')
  await expect(result).toBeVisible({ timeout: 45_000 })
  console.log('before:', await result.innerText())
  await expect(result).toContainText(/^\d+ of 32 notes were heard/)
  await page.screenshot({ path: info.outputPath('tune-before.png'), fullPage: true })

  const start = Date.now()
  await button('Find the best settings').click()
  await expect(page.getByText(/mistakes? before, \d+ now/)).toBeVisible({ timeout: 40_000 })
  console.log('after:', await result.innerText(), '|', await page.getByText(/mistakes? before/).innerText(), `| ${Date.now() - start} ms`)
  await page.screenshot({ path: info.outputPath('tune-after.png'), fullPage: true })

  // A slider changes what is heard in the same recording.
  await button('Back to the usual settings').click()
  await expect(page.getByLabel('Ignore faint sounds')).toHaveValue('0')
  const usual = await result.innerText()
  await page.getByLabel('Ignore faint sounds').fill('-5')
  await expect(result).not.toHaveText(usual)
  const file = info.outputPath('saved.wav')
  await app.evaluate(({ session }, to) => { session.defaultSession.on('will-download', (_e, item) => item.setSavePath(to)) }, file)
  await button('Save the recording').click()
  await expect.poll(() => { try { return readFileSync(file).subarray(0, 4).toString() } catch { return '' } }).toBe('RIFF')

  // Anything can be recorded.
  await button('Record anything').click()
  await page.evaluate(() => { window.pluck(50, 0.3); window.pluck(57, 1.2) })
  await page.waitForTimeout(2200)
  await button('Stop recording').click()
  await expect(result).toContainText('2 notes were heard.')

  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByText('Advanced: tune the listening').click()
  await expect(page.getByTestId('take-chart')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('tune-phone.png'), fullPage: true })
  await page.setViewportSize({ width: 1100, height: 800 })
  await page.reload()
  await open()
  await expect(page.getByLabel('Ignore faint sounds')).toHaveValue('-5')
  expect(errors).toEqual([])
  await app.close()
})
