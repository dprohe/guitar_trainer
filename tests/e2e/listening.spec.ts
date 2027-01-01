import { expect, test } from '@playwright/test'
import { canListen } from '../../src/core/listen/stringJudge'
import { plainExercisesFor } from '../../src/core/technique/library'
import { pitchAt } from '../../src/core/theory/fretboard'
import { neckOf } from '../../src/core/technique/patterns'
import { launch } from './launch'

declare global { interface Window { pluck: (midi: number, after?: number, loud?: number) => void } }

test('a guitar is heard, checked and scored', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
  // Stands in for a guitar. Real inputs are never opened.
  await page.context().addInitScript(() => {
    const context = new AudioContext()
    const out = context.createMediaStreamDestination()
    window.pluck = (midi, after = 0) => {
      const [string, volume] = [context.createOscillator(), context.createGain()]
      const at = context.currentTime + after
      string.type = 'sawtooth'
      string.frequency.value = 440 * 2 ** ((midi - 69) / 12)
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(0.4, at + 0.002)
      volume.gain.exponentialRampToValueAtTime(0.02, at + 0.45)
      volume.gain.linearRampToValueAtTime(0, at + 0.46)
      string.connect(volume).connect(out)
      string.start(at)
      string.stop(at + 0.47)
    }
    navigator.mediaDevices.getUserMedia = async () => { await context.resume(); return out.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([{ deviceId: 'default', label: 'Default - Amp', kind: 'audioinput', groupId: '' } as MediaDeviceInfo])
  })
  await page.reload()

  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
  await button('Listening').click()
  await expect(page.getByTestId('heard-note')).toHaveCount(0)
  await page.getByLabel('Listen to my guitar').check()
  await expect(page.getByTestId('heard-note')).toHaveText('Play a few single notes.')
  await page.waitForTimeout(500)
  await page.evaluate(() => { window.pluck(45); window.pluck(52, 0.6) })
  await expect(page.getByTestId('heard-note')).toContainText('E3')
  await expect(page.getByTestId('heard-notes')).toHaveText('Heard so far: A2, E3')
  await shot('listening')

  const group = plainExercisesFor('guitar').find((g) => g.patterns.some(canListen))!
  const pattern = group.patterns.find(canListen)!
  await button(group.title).click()
  await button(pattern.name).click()
  await page.getByLabel('Score me automatically').check()
  // Plays along from the first click of the count-in on, as soon as it shows.
  await page.evaluate(({ notes, lead, beat, length }) => {
    const watch = () => {
      if (document.querySelector('.count')?.textContent !== '1') { requestAnimationFrame(watch); return }
      for (const pass of [0, 1]) for (const n of notes) window.pluck(n.midi, (lead + n.beat + pass * length) * beat)
    }
    watch()
  }, {
    notes: pattern.notes.filter((n) => !n.muted).map((n) => ({ beat: n.beat, midi: pitchAt(n, neckOf(pattern)) })),
    lead: pattern.beatsPerBar, beat: 60 / pattern.defaultTempo, length: pattern.bars * pattern.beatsPerBar,
  })
  await button('Play (Space)').click()
  await expect(page.getByTestId('pad-score')).toContainText('on average', { timeout: 45_000 })
  const text = await page.getByTestId('pad-score').innerText()
  console.log(pattern.name, '|', text)
  const [, hit, total] = /(\d+) of (\d+) notes/.exec(text)!.map(Number)
  expect(hit! / total!).toBeGreaterThan(0.85)
  await expect(page.getByTestId('recent')).toHaveText(/This session: \d+/)
  await shot('checked')
  await button('Stop (Space)').click()
  expect(errors).toEqual([])
  await app.close()
})
