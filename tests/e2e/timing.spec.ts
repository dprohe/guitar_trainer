import { expect, test } from '@playwright/test'
import { launch } from './launch'

const DEV = 'http://localhost:5199/'

test('5 minutes at 120 BPM render within 1 ms, with none dropped', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'), DEV)
  const result = await page.evaluate(async () => {
    const { Scheduler } = await import(/* @vite-ignore */ '/src/audio/scheduler.ts' as string)
    const rate = 48000
    const context = new OfflineAudioContext(1, rate * 301, rate)
    const click = context.createBuffer(1, 48, rate)
    click.getChannelData(0).fill(1)
    const events = Array.from({ length: 600 }, (_, beat) => ({ beat }))
    // Offline time does not advance during setup, so look ahead over everything.
    new Scheduler(() => 0, (_: unknown, when: number) => {
      const source = context.createBufferSource()
      source.buffer = click
      source.connect(context.destination)
      source.start(when)
    }, Infinity).start(events, 120, 0.1)
    const data = (await context.startRendering()).getChannelData(0)
    const onsets: number[] = []
    for (let i = 1; i < data.length; i++) if (data[i]! > 0.5 && data[i - 1]! <= 0.5) onsets.push(i / rate)
    return { count: onsets.length, worst: Math.max(...onsets.map((t, i) => Math.abs(t - (0.1 + i * 0.5)))) }
  })
  console.log(`offline: ${result.count} clicks, worst error ${(result.worst * 1000).toFixed(4)} ms`)
  expect(result.count).toBe(600)
  expect(result.worst).toBeLessThan(0.001)
  await app.close()
})

test('live playback has no late notes while the UI thread is overloaded', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'), DEV)
  const result = await page.evaluate(async () => {
    const { AudioEngine } = await import(/* @vite-ignore */ '/src/audio/engine.ts' as string)
    const context = new AudioContext()
    let started = 0
    const original = context.createBufferSource.bind(context)
    context.createBufferSource = () => { started++; return original() }
    const engine = new AudioEngine(context)
    const events = Array.from({ length: 80 }, (_, i) => ({ beat: i / 2, duration: 0.5, midi: 45 + (i % 12) }))
    await engine.play(events, 120)
    // A repeating pattern runs alongside, changing tempo every pass.
    const looping = new AudioEngine(new AudioContext())
    let passes = 0
    await looping.loop(() => ({
      events: Array.from({ length: 16 }, (_, i) => ({ beat: i / 4, click: 'beat' })),
      beats: 4, lead: 0, tempo: 120 + 10 * (passes++ % 5),
    }), [])
    const begin = performance.now()
    let stalls = 0
    while (performance.now() - begin < 20_500) {
      const until = performance.now() + 600
      while (performance.now() < until) { /* block the UI thread */ }
      stalls++
      await new Promise((r) => setTimeout(r, 20))
    }
    return { late: engine.lateEvents, loopLate: looping.lateEvents, passes, started, stalls, clock: context.currentTime }
  })
  console.log('live:', JSON.stringify(result))
  expect(result.clock).toBeGreaterThan(18)
  expect(result.started).toBe(80)
  expect(result.late).toBe(0)
  expect(result.loopLate).toBe(0)
  expect(result.passes).toBeGreaterThan(10)
  await app.close()
})
