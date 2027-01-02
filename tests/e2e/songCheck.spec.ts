import * as alphaTab from '@coderline/alphatab'
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { choose } from './files'
import { launch } from './launch'

test('a guitar is checked against a tab file, and bars that go wrong are named', async ({}, info) => {
  const file = info.outputPath('tune.gp')
  const bar = ':8 5.4 7.4 5.3 7.3 5.2 8.2 5.1 8.1'
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(`\\title "Run" \\tempo 100 \\track "Lead" \\instrument 27 . ${Array(4).fill(bar).join(' | ')}`)
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  // The app hears its own playing instead of a guitar. Real inputs are never opened.
  await page.context().addInitScript(() => {
    const own = new AudioContext()
    const ear = own.createMediaStreamDestination()
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] === this.context.destination && this instanceof AudioWorkletNode) {
        const copy = (this.context as AudioContext).createMediaStreamDestination()
        connect.call(this, copy)
        own.createMediaStreamSource(copy.stream).connect(ear)
      }
      return connect.apply(this, to)
    } as typeof AudioNode.prototype.connect
    navigator.mediaDevices.getUserMedia = async () => { await own.resume(); return ear.stream.clone() }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve([{ deviceId: 'default', label: 'Default - Amp', kind: 'audioinput', groupId: '' } as MediaDeviceInfo])
  })
  await page.reload()
  await page.getByRole('button', { name: 'Songs' }).click()
  await choose(app, [file])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const play = page.getByRole('button', { name: 'Play (Space)' })
  await expect(play).toBeEnabled({ timeout: 20_000 })
  await page.getByLabel('Listen to my guitar').check()
  await page.getByLabel('Score me automatically').check()
  await page.getByLabel('Repeat', { exact: true }).check()

  await play.click()
  const result = page.getByTestId('pad-score')
  await expect(result).toContainText('on average', { timeout: 30_000 })
  const text = await result.innerText()
  console.log('Tab |', text)
  expect(Number(/(\d+) of 32 notes/.exec(text)![1])).toBeGreaterThan(28)
  expect(Number(/average (\d+) ms/.exec(text)?.[1] ?? 0)).toBeLessThan(90)
  await expect(page.getByTestId('recent')).toHaveText(/This session: \d+/)
  await page.screenshot({ path: info.outputPath('checked.png'), fullPage: true })

  // Without sound for a while, the bars where nothing was heard are named.
  // A time through without any right note is not judged, so some have to be heard first.
  const volume = page.getByLabel('Volume')
  const loud = await volume.inputValue()
  await expect(async () => {
    await volume.fill(loud)
    await page.waitForTimeout(3000)
    await volume.fill('0')
    await expect(page.getByTestId('weak-bars')).toContainText('missed', { timeout: 12_000 })
  }).toPass({ timeout: 50_000 })
  await page.screenshot({ path: info.outputPath('weak.png'), fullPage: true })
  await page.getByTestId('weak-bars').getByRole('button').first().click()
  await expect(page.getByLabel('From bar')).not.toHaveValue('')
  expect(errors).toEqual([])
  await app.close()
})
