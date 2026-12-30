import { expect, test } from '@playwright/test'
import { launch } from './launch'

declare global { interface Window { voice: (midi: number | null) => void } }

test('a voice has a range, and is compared with the note that was heard', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Stands in for the singer. Real microphones are never opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const [voice, volume, out] = [context.createOscillator(), context.createGain(), context.createMediaStreamDestination()]
    voice.type = 'sawtooth'
    volume.gain.value = 0
    voice.connect(volume).connect(out)
    voice.start()
    window.voice = (midi) => {
      if (midi !== null) voice.frequency.value = 440 * 2 ** ((midi - 69) / 12)
      volume.gain.value = midi === null ? 0 : 0.2
    }
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([{ deviceId: 'default', label: 'Default - Mic', kind: 'audioinput', groupId: '' } as MediaDeviceInfo])
  })
  await page.reload()
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const sing = (midi: number | null) => page.evaluate((m) => window.voice(m), midi)
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  const nav = page.getByRole('navigation', { name: 'Modules' })

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Voice')
  await expect(nav.getByRole('button')).toHaveText(['Sessions', 'Ear training', 'Singing', 'Theory', 'Songs', 'Licks', 'Improv'])
  await nav.getByRole('button', { name: 'Singing' }).click()

  await button('Your range').click()
  await button('Find it by singing').click()
  await sing(50.1)
  await expect(page.getByTestId('found')).toHaveText('D3')
  await sing(null)
  await page.waitForTimeout(400)
  await sing(48)
  await expect(page.getByTestId('found')).toHaveText('C3')
  await shot('range')
  await button('Next').click()
  await sing(null)
  await page.waitForTimeout(400)
  await sing(52)
  await expect(page.getByRole('alert')).toContainText('at least a fifth')
  await expect(button('Save')).toBeDisabled()
  await sing(67)
  await expect(page.getByTestId('found')).toHaveText('G4')
  await sing(null)
  await button('Save').click()
  await expect(page.getByLabel('Lowest note')).toHaveValue('48')
  await expect(page.getByLabel('Highest note')).toHaveValue('67')

  await button('Practice').click()
  await expect(page.getByText('Your range is C3 to G4.')).toBeVisible()
  await page.getByLabel('At most').selectOption('50 cents off')
  await page.getByLabel('In any octave').uncheck()
  await shot('setup')
  await button('Start').click()
  await page.getByLabel('Continue when correct').uncheck()
  const status = page.getByTestId('sing-status')
  await expect(status).toHaveText('Listen…')
  // What is heard while the app plays its note does not count.
  await sing(30)
  await expect(page.getByTestId('score')).toHaveText('0 of 0 correct')
  await sing(null)
  await expect(status).toHaveText('Now sing.')
  // Too low for any note in the range
  await sing(47)
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await expect(page.getByTestId('sung')).toContainText(/too low|flat/)
  const reveal = await page.getByRole('status').filter({ hasText: 'The note was' }).innerText()
  const [, name, octave] = /The note was ([A-G][#b]?)(\d)\./.exec(reveal)!
  const target = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].indexOf(name!) + 12 * (Number(octave) + 1)
  expect(target).toBeGreaterThanOrEqual(48)
  expect(target).toBeLessThanOrEqual(67)
  // Again, without counting
  await sing(null)
  await page.waitForTimeout(400)
  await sing(target - 0.2)
  await expect(page.getByTestId('sung')).toContainText(/(19|20|21) cents flat/)
  await shot('sung')
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await sing(null)

  await page.getByLabel('Show my pitch before I have answered').uncheck()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Now sing.', { timeout: 8000 })
  await expect(page.getByRole('img', { name: 'Your pitch around the note' })).toHaveCount(0)
  await sing(57)
  await expect(page.getByTestId('score')).toContainText('of 2 correct')
  await sing(null)
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await shot('phone')
  await page.setViewportSize({ width: 1200, height: 800 })
  await button(/^End/).click()
  await button('Progress').click()
  await expect(page.getByTestId('overall')).toContainText('2 answers')
  await expect(page.getByTestId('voice-habits')).toContainText('Nothing yet')
  await shot('progress')

  // From the note that is played to another one. The line would show where that is.
  await button('Sing the interval').click()
  await expect(page.getByLabel('In any octave')).toHaveCount(0)
  await button('Start').click()
  await expect(page.getByRole('heading', { name: /^Sing a perfect (4th|5th) above this note$/ })).toBeVisible()
  await expect(status).toHaveText('Now sing.', { timeout: 8000 })
  await expect(page.getByRole('img', { name: 'Your pitch around the note' })).toHaveCount(0)
  await sing(47)
  await expect(page.getByTestId('score')).toHaveText('0 of 1 correct')
  await sing(null)
  // Then the right one is heard, and can be tried.
  await expect(status).toHaveText('Listen…')
  const [, to, at] = /up to ([A-G][#b]?)(\d)\./.exec(await page.getByRole('status').filter({ hasText: 'From' }).innerText())!
  await expect(status).toContainText('Sing it again', { timeout: 8000 })
  await sing(['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].indexOf(to!) + 12 * (Number(at) + 1))
  await expect(page.getByTestId('sung')).toContainText(/Exactly on the note|[1-3] cents/)
  await shot('interval')
  await sing(null)
  expect(errors).toEqual([])
  await app.close()
})
