import * as alphaTab from '@coderline/alphatab'
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { choose } from './files'
import { launch } from './launch'

declare global { interface Window { onsets: number[] } }

test('the count-in can be longer, also for tabs, where the clicks stay even', async ({}, info) => {
  const file = info.outputPath('tune.gp')
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(`\\title "Count" \\tempo 120 \\track "Lead" \\instrument 27 . ${Array(4).fill(':4 5.4 7.4 5.3 7.3').join(' | ')}`)
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const module = (name: string) => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name, exact: true }).click()
  // Notes when each sound begins, from everything that the app plays, in milliseconds
  await page.context().addInitScript(() => {
    window.onsets = []
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode
    const own = new AudioContext()
    const ear = own.createScriptProcessor(256, 1, 1)
    connect.call(ear, own.destination)
    let [level, last] = [0, -Infinity]
    ear.onaudioprocess = (e) => {
      const sound = e.inputBuffer.getChannelData(0)
      sound.forEach((x, i) => {
        const at = (e.playbackTime + i / own.sampleRate) * 1000
        if (Math.abs(x) > 0.003 && level < 0.0015 && at - last > 150) { window.onsets.push(at); last = at }
        level = Math.max(Math.abs(x), level * 0.998)
      })
    }
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] === this.context.destination) {
        void own.resume()
        const copy = (this.context as AudioContext).createMediaStreamDestination()
        connect.call(this, copy)
        connect.call(own.createMediaStreamSource(copy.stream), ear)
      }
      return connect.apply(this, to)
    } as typeof AudioNode.prototype.connect
  })
  await page.reload()

  await module('Technique')
  await button('Warm-ups').click()
  await page.locator('main section:not([hidden]) .row button').first().click()
  await page.getByLabel('Count-in length').selectOption('3 bars')
  await button('Play (Space)').click()
  await expect(page.locator('.info, [role=status]').filter({ hasText: 'and 2 more bars' }).first()).toBeVisible()
  await expect(page.locator('[role=status]').filter({ hasText: 'and 1 more bar' }).first()).toBeVisible({ timeout: 8000 })
  await page.screenshot({ path: info.outputPath('count.png'), fullPage: true })
  await button('Stop (Space)').click()

  await module('Songs')
  await choose(app, [file])
  await button('Add audio or tab files').click()
  await button('Count').click()
  const play = button('Play (Space)')
  await expect(play).toBeEnabled({ timeout: 20_000 })
  await expect(page.getByLabel('Count-in length')).toHaveValue('3')
  await page.getByLabel('Count-in length').selectOption('2 bars')
  // It can be stopped while it counts.
  await play.click()
  await expect(page.locator('.count')).toBeVisible()
  await button('Pause (Space)').click()
  await expect(page.locator('.count')).toHaveCount(0)
  await expect(play).toBeVisible()
  await page.waitForTimeout(500)

  const gaps: number[] = []
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => { window.onsets = [] })
    await play.click()
    await page.waitForFunction(() => window.onsets.length >= 8, undefined, { timeout: 7000 }).catch(() => undefined)
    await button('Pause (Space)').click()
    const onsets = await page.evaluate(() => window.onsets)
    const all = onsets.slice(1, 8).map((t, k) => Math.round(t - onsets[k]!))
    console.log('Clicks:', all.join(' '))
    // Four clicks of the app, and then those of the tab player
    gaps.push(all[3]!)
    await page.getByRole('button', { name: /start/i }).first().click()
    await button('Pause (Space)').click()
    await page.waitForTimeout(300)
  }
  console.log('Handover:', gaps.join(' '))
  // The first start takes longer, and a busy computer can delay one now and then.
  expect(Math.abs(gaps.toSorted((a, b) => a - b)[2]! - 500)).toBeLessThan(35)
  expect(errors).toEqual([])
  await app.close()
})
