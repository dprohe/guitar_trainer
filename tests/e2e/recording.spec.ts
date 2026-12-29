import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { choose, wav, writeTab } from './files'
import { launch } from './launch'

/**
 * Stands in for a microphone next to the speakers: it hears what the app plays through Web Audio,
 * plus a click at the very moment a Play button is pressed. Real microphones are never opened.
 */
async function pretendMicrophone(page: Page) {
  await page.context().addInitScript(() => {
    const hub = new AudioContext()
    const out = hub.createMediaStreamDestination()
    const heard = new WeakSet<BaseAudioContext>()
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => AudioNode
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode && this.context !== hub) {
        const tap = (this.context as AudioContext).createMediaStreamDestination()
        connect.call(this, tap)
        const arrives = hub.createMediaStreamSource(tap.stream)
        connect.call(arrives, out)
        heard.add(this.context)
        Object.assign(window, { path: { hub, tap, arrives } })
      }
      return connect.apply(this, args)
    } as typeof AudioNode.prototype.connect
    const hum = hub.createConstantSource()
    hum.offset.value = 1e-5
    connect.call(hum, out)
    hum.start()
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      Object.assign(window, { wanted: JSON.stringify(wanted) })
      await hub.resume()
      return out.stream.clone()
    }
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve(
      [['default', 'Default - Mic'], ['communications', 'x'], ['k1', 'PRIMARY (KATANA)'], ['k2', 'SECONDARY (KATANA)'],
        ['k3', 'Microphone Array (Some Smart Sound Technology for Digital Microphones)']]
        .map(([deviceId, label]) => ({ deviceId, label, kind: 'audioinput', groupId: '' }) as MediaDeviceInfo))
    window.addEventListener('pointerdown', (e) => {
      if (!/^Play/.test((e.target as HTMLElement).closest('button')?.textContent ?? '') || !('clicks' in window)) return
      const sound = hub.createBuffer(1, 480, hub.sampleRate)
      sound.getChannelData(0).fill(0.8)
      const source = hub.createBufferSource()
      source.buffer = sound
      connect.call(source, out)
      source.start()
    }, true)
  })
  await page.reload()
}

/**
 * How long the pretend microphone itself takes to hear the app, which no real one does, and the delay to the speakers,
 * which it skips. A click is sent through it and, at the same moment, straight to where it arrives. In seconds.
 */
const pretendDelays = (page: Page) => page.evaluate(async () => {
  const { hub, tap, arrives } = (window as unknown as {
    path: { hub: AudioContext; tap: MediaStreamAudioDestinationNode; arrives: MediaStreamAudioSourceNode }
  }).path
  const player = tap.context as AudioContext
  const both = hub.createChannelMerger(2)
  const straight = hub.createGain()
  straight.connect(both, 0, 0)
  arrives.connect(both, 0, 1)
  const listener = hub.createScriptProcessor(1024, 2, 1)
  both.connect(listener)
  listener.connect(hub.destination)
  let frame = 0
  let first: (number | undefined)[] = []
  listener.onaudioprocess = ({ inputBuffer }) => {
    for (const side of [0, 1]) {
      const at = inputBuffer.getChannelData(side).findIndex((x) => Math.abs(x) > 0.3)
      if (at >= 0) first[side] ??= frame + at
    }
    frame += inputBuffer.length
  }
  const click = (context: AudioContext, to: AudioNode) => {
    const source = context.createBufferSource()
    source.buffer = context.createBuffer(1, 480, context.sampleRate)
    source.buffer.getChannelData(0).fill(0.8)
    source.connect(to)
    source.start()
  }
  await new Promise((done) => setTimeout(done, 300))
  const path: number[] = []
  for (let i = 0; i < 9; i++) {
    first = []
    click(player, tap)
    click(hub, straight)
    await new Promise((done) => setTimeout(done, 310 + i * 7))
    path.push((first[1]! - first[0]!) / hub.sampleRate)
  }
  listener.disconnect()
  return { path: path.sort((a, b) => a - b), speakers: player.outputLatency, state: player.state }
})

/** How much later than it should a click appears in a recording, for each format, without any of the app's code. In ms. */
const formatDelays = (page: Page) => page.evaluate(async () => {
  const context = new AudioContext({ latencyHint: 'interactive' })
  await context.resume()
  const out = context.createMediaStreamDestination()
  const hum = context.createConstantSource()
  hum.offset.value = 1e-5
  hum.connect(out)
  hum.start()
  await new Promise((done) => setTimeout(done, 300))
  const found: Record<string, number[]> = {}
  for (let i = 0; i < 4; i++) {
    const running = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm;codecs=pcm']
      .filter((t) => MediaRecorder.isTypeSupported(t)).map((type) => {
        const recorder = new MediaRecorder(out.stream, { mimeType: type })
        const parts: Blob[] = []
        recorder.ondataavailable = (e) => parts.push(e.data)
        const done = new Promise<Blob>((resolve) => { recorder.onstop = () => resolve(new Blob(parts, { type })) })
        recorder.start()
        return { type, recorder, done, started: performance.now() }
      })
    const source = context.createBufferSource()
    source.buffer = context.createBuffer(1, 480, context.sampleRate)
    source.buffer.getChannelData(0).fill(0.8)
    source.connect(out)
    const clicked = performance.now() + 500
    source.start(context.currentTime + 0.5)
    await new Promise((done) => setTimeout(done, 900 + i * 13))
    for (const { type, recorder, done, started } of running) {
      recorder.stop()
      const pcm = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await done).arrayBuffer())
      const at = pcm.getChannelData(0).findIndex((x) => Math.abs(x) > 0.3) / 48
      ;(found[type] ??= []).push(Math.round((at - (clicked - started)) * 10) / 10)
    }
  }
  await context.close()
  return found
})

/** Saved recordings, oldest first, with the times at which something begins to sound in them */
const recordings = (page: Page, threshold = 0.05) => page.evaluate(async (threshold) => {
  const db = await new Promise<IDBDatabase>((done) => { const r = indexedDB.open('guitar-trainer'); r.onsuccess = () => done(r.result) })
  const all = <T>(name: string) => new Promise<T[]>((done) => { const r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = () => done(r.result as T[]) })
  const takes = await all<{ id: string; at: number; seconds: number; marks: { at: number; tempo: number }[]; peaks: number[] }>('takes')
  const sounds = await all<{ id: string; blob: Blob }>('sounds')
  db.close()
  return Promise.all(takes.sort((a, b) => a.at - b.at).map(async (take) => {
    const { blob } = sounds.find((s) => s.id === take.id)!
    const pcm = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer())
    const samples = pcm.getChannelData(0)
    const onsets: number[] = []
    let quiet = pcm.sampleRate
    samples.forEach((s, i) => {
      if (Math.abs(s) < threshold) quiet++
      else {
        if (quiet > pcm.sampleRate * 0.1) onsets.push(i / pcm.sampleRate)
        quiet = 0
      }
    })
    return { seconds: take.seconds, length: pcm.duration, marks: take.marks, onsets, type: blob.type, peaks: take.peaks.length }
  }))
}, threshold)

test('technique: every repeat is found in the recording, and can be heard, moved and scored', async ({}, info) => {
  const dataDir = info.outputPath('data')
  let { app, page } = await launch(dataDir)
  await pretendMicrophone(page)
  await page.getByRole('button', { name: 'Technique' }).click()
  await page.getByRole('button', { name: 'Your patterns' }).click()
  await page.getByRole('button', { name: 'New pattern' }).click()
  await page.getByLabel('Name').fill('My riff')
  await page.getByLabel('low E string, step 1', { exact: true }).fill('3')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'My riff', exact: true }).click()
  await page.getByLabel('Tempo', { exact: true }).fill('120')
  await page.getByLabel('Play the notes').uncheck()

  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  await expect(page.getByLabel('Record from').locator('option')).toHaveText(['System default', 'PRIMARY (KATANA)', 'SECONDARY (KATANA)', /^Microphone Array/])
  await page.getByLabel('Record from').selectOption('SECONDARY (KATANA)')
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { wanted: string }).wanted)).toContain('"deviceId":{"exact":"k2"}')

  // A bar of count-in and three bars.
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.waitForTimeout(7500)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play recording' })).toBeEnabled()
  const [take] = await recordings(page)
  expect(take!.type).toContain('mp4')
  expect(Math.abs(take!.length - take!.seconds)).toBeLessThan(0.3)
  expect(take!.marks.length).toBeGreaterThanOrEqual(3)
  // The first four clicks are the count-in, and none of them is missing.
  const beats = take!.onsets
  expect(beats[0]).toBeGreaterThan(0.95)
  const errors = take!.marks.map((mark, i) => beats[4 + i * 4]! - mark.at)
  console.log(`repeat points off by ${errors.map((e) => `${(e * 1000).toFixed(0)} ms`).join(', ')}`)
  const delays = await pretendDelays(page)
  console.log(`::notice title=recording ${process.platform}::${JSON.stringify({ errors, delays, formats: await formatDelays(page) })}`)
  for (const error of errors) expect(Math.abs(error)).toBeLessThan(0.08)
  await page.screenshot({ path: info.outputPath('take.png'), fullPage: true })

  // Listening back.
  const time = async () => Number(/:(\d+\.?\d*) of/.exec(await page.getByTestId('take-time').innerText())![1])
  const sounding = page.getByRole('button', { name: 'Pause recording' })
  await page.getByRole('button', { name: 'Play repeat 2' }).click()
  await expect(sounding).toBeVisible()
  expect(await time()).toBeGreaterThanOrEqual(take!.marks[1]!.at - 0.1)
  await page.getByLabel('Over and over').check()
  await page.waitForTimeout(2600)
  expect(await time()).toBeLessThan(take!.marks[2]!.at + 0.1)
  await sounding.click()
  await page.getByRole('button', { name: 'Later by 0.25 seconds' }).click()
  await page.getByRole('button', { name: 'Earlier by 0.05 seconds' }).click()
  await expect(page.getByTestId('shift')).toHaveText('+0.20 s')
  await page.getByRole('button', { name: 'Play repeat 1' }).click()
  await sounding.click()
  await page.getByLabel('Score for repeat 1').selectOption('8')
  await page.getByRole('button', { name: 'Save score' }).click()
  await expect(page.getByText('Repeat 1: score 8')).toBeVisible()
  await page.getByLabel('Keep').check()

  // Playing the exercise again interrupts the recording; a slip of the finger is not kept.
  await page.getByRole('button', { name: 'Play recording' }).click()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play recording' })).toBeDisabled()
  await page.waitForTimeout(500)
  await page.keyboard.press('Space')
  await expect(page.getByText('too short to keep')).toBeVisible()

  const file = info.outputPath('take.m4a')
  await app.evaluate(({ session }, to) => { session.defaultSession.on('will-download', (_e, item) => item.setSavePath(to)) }, file)
  await page.getByRole('button', { name: 'Save as a file' }).click()
  await expect.poll(() => { try { return readFileSync(file).subarray(4, 8).toString() } catch { return '' } }).toBe('ftyp')
  await page.getByRole('button', { name: 'Progress' }).click()
  await expect(page.getByRole('cell', { name: '120 BPM' })).toBeVisible()
  await app.close()

  ;({ app, page } = await launch(dataDir))
  await pretendMicrophone(page)
  await page.getByRole('button', { name: 'Technique' }).click()
  await page.getByRole('cell', { name: 'My riff' }).getByRole('button').click()
  await expect(page.getByText(/120 BPM, score 8 ★/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Record', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Really delete' }).click()
  await expect(page.getByRole('button', { name: 'Play recording' })).toHaveCount(0)
  expect(await recordings(page)).toEqual([])

  // Long names of inputs fit on a phone.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(411, 816))
  const panel = page.getByText('Your recordings')
  await expect(page.getByRole('button', { name: '☰ Menu' })).toBeVisible()
  if (!(await page.getByLabel('Record from').isVisible())) await panel.click()
  await expect(page.getByLabel('Record from')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  await app.close()
})

test('songs and tabs: the very start is recorded, also when the screen is left at once', async ({}, info) => {
  const [song, tab] = [info.outputPath('Song.wav'), info.outputPath('tune.gp')]
  writeFileSync(song, wav(3, {}))
  writeTab(tab)
  const { app, page } = await launch(info.outputPath('data'))
  await pretendMicrophone(page)
  await page.evaluate(() => { Object.assign(window, { clicks: true }) })
  await page.getByRole('button', { name: 'Licks' }).click()
  await choose(app, [song, tab])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Song', exact: true }).click()
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await expect(page.getByText('recording starts with Play')).toBeVisible()
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.waitForTimeout(5500)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect.poll(async () => (await recordings(page)).length).toBe(1)
  const [take] = await recordings(page)
  console.log('click at', take!.onsets, 'marks', take!.marks.map((m) => m.at.toFixed(2)))
  expect(take!.onsets).toHaveLength(1)
  expect(take!.onsets[0]).toBeGreaterThan(0.5)
  expect(take!.onsets[0]).toBeLessThan(1.1)
  // Three seconds of song and one of rest.
  expect(take!.marks).toHaveLength(2)
  expect(take!.marks[1]!.at - take!.marks[0]!.at).toBeGreaterThan(3.8)
  expect(take!.marks[1]!.at - take!.marks[0]!.at).toBeLessThan(4.5)

  // A tab of eight bars of a second each, straight round.
  await page.evaluate(() => { delete (window as { clicks?: boolean }).clicks })
  await page.getByRole('button', { name: 'Test Tune' }).click()
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeEnabled({ timeout: 20_000 })
  await page.getByLabel('Count-in').selectOption('Never')
  await page.getByLabel('To bar').fill('2')
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.waitForTimeout(8000)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play recording' })).toBeEnabled()
  const second = (await recordings(page))[1]!
  console.log('tab marks', second.marks.map((m) => m.at.toFixed(2)), 'sounds from', second.onsets[0])
  expect(second.marks.length).toBeGreaterThanOrEqual(3)
  second.marks.slice(1).forEach((m, i) => expect(Math.abs(m.at - second.marks[i]!.at - 2)).toBeLessThan(0.3))
  await app.close()
})

test('a video inside the app may not use the microphone', async ({}, info) => {
  const { app } = await launch(info.outputPath('data'))
  const allowed = (origin: string) => app.evaluate(async ({ session, BrowserWindow }, origin) => {
    // Asks the same question a page from this address would.
    const other = new BrowserWindow({ show: false, webPreferences: { session: session.defaultSession } })
    await other.loadURL(origin)
    const answer: unknown = await other.webContents.executeJavaScript(
      "navigator.permissions.query({ name: 'microphone' }).then((p) => p.state)")
    other.destroy()
    return answer
  }, origin)
  expect(await allowed('app://guitar-trainer/index.html')).toBe('granted')
  expect(await allowed('http://localhost:5199/')).toBe('denied')
  await app.close()
})
