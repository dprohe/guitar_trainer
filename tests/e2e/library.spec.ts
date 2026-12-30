import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch'

/** Stands in for YouTube, so the tests need no internet: a 6 second video. */
const FAKE_YOUTUBE = `
window.YT = { Player: class {
  constructor(element, { videoId, events }) {
    this.events = events; this.base = 0; this.since = null; this.rate = 1; this.log = (window.fakeLog ??= [])
    this.title = 'Video ' + videoId[0]
    window.fakePlayer = this
    setTimeout(() => events.onReady({}), 20)
    this.timer = setInterval(() => { if (this.since !== null && this.getCurrentTime() >= 6) this.stop(0, 6) }, 10)
  }
  getCurrentTime() { return this.since === null ? this.base : Math.min(6, this.base + (performance.now() - this.since) / 1000 * this.rate) }
  stop(state, at) { this.base = at ?? this.getCurrentTime(); this.since = null; this.events.onStateChange({ data: state }) }
  playVideo() { if (this.since !== null) return; if (this.base >= 6) this.base = 0; this.since = performance.now(); this.events.onStateChange({ data: 1 }) }
  pauseVideo() { if (this.since !== null) this.stop(2) }
  // Like the real one, a jump takes a moment, during which the old time is reported.
  seekTo(t) { this.log.push('seek ' + t); setTimeout(() => { this.base = t; if (this.since !== null) this.since = performance.now() }, 60) }
  setPlaybackRate(r) { this.base = this.getCurrentTime(); if (this.since !== null) this.since = performance.now(); this.rate = r; this.events.onPlaybackRateChange({ data: r }) }
  getDuration() { return 6 }
  getVideoData() { return { title: this.title } }
  destroy() { clearInterval(this.timer) }
} }
window.onYouTubeIframeAPIReady()`

async function open(dataDir: string) {
  const started = await launch(dataDir)
  await started.page.route('https://www.youtube.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_YOUTUBE }))
  return started
}
async function add(page: Page, button: string, letter: string, folder = '') {
  await page.getByRole('button', { name: button }).click()
  await page.getByLabel('YouTube link').fill(`https://youtu.be/${letter.repeat(11)}`)
  await page.getByLabel('Folder').fill(folder)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('heading', { name: `Video ${letter}` })).toBeVisible()
}
const seeks = (page: Page) => page.evaluate(() => (window as unknown as { fakeLog?: string[] }).fakeLog ?? [])

test('part of a song can be sent to Licks, looped, rated and sped up', async ({}, info) => {
  const dataDir = info.outputPath('data')
  let { app, page } = await open(dataDir)
  await page.getByRole('button', { name: 'Songs' }).click()
  await page.getByRole('button', { name: 'Add a song from YouTube' }).click()
  await page.getByLabel('YouTube link').fill('https://example.com')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('not a YouTube link')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await add(page, 'Add a song', 'A', 'Rock/Live')

  await page.getByLabel('From', { exact: true }).fill('0:02')
  await page.getByLabel('to', { exact: true }).fill('0:01')
  await expect(page.getByRole('alert')).toContainText('after the start')
  await page.getByLabel('to', { exact: true }).fill('0:03')
  await page.screenshot({ path: info.outputPath('song.png'), fullPage: true })
  await page.getByRole('button', { name: 'Send this part to Licks' }).click()
  await page.getByRole('button', { name: 'Open it' }).click()
  await expect(page.getByRole('heading', { name: 'Video A (0:02–0:03)' })).toBeVisible()

  await page.getByLabel('Speed', { exact: true }).fill('90')
  await page.getByLabel('High scores in a row').selectOption('2')
  await page.getByLabel('Pause between repeats').selectOption('None')
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.keyboard.press('0')
  await expect(page.getByTestId('recent')).toContainText('This session: 10 ·')
  await page.keyboard.press('0')
  await expect(page.getByTestId('tempo')).toHaveText('95%')
  expect(await page.evaluate(() => (window as unknown as { fakePlayer: { rate: number } }).fakePlayer.rate)).toBe(0.95)
  const count = (await seeks(page)).length
  expect(new Set(await seeks(page))).toEqual(new Set(['seek 2']))
  // Each repeat jumps back once, not over and over while the jump is under way.
  await page.waitForTimeout(2500)
  expect((await seeks(page)).length - count).toBeLessThanOrEqual(3)
  expect((await seeks(page)).length - count).toBeGreaterThanOrEqual(1)
  await page.keyboard.press('Space')
  await app.close()

  ;({ app, page } = await open(dataDir))
  await page.getByRole('button', { name: 'Licks' }).click()
  await page.getByRole('button', { name: '📁 Rock' }).click()
  await page.getByRole('button', { name: '📁 Live' }).click()
  await expect(page.getByRole('row', { name: /Video A \(0:02–0:03\)/ })).toContainText('95%')
  await page.getByRole('button', { name: 'Rename folder' }).click()
  await page.getByLabel('Folder name').fill('Studio')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Studio' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('library.png'), fullPage: true })
  await page.getByRole('button', { name: 'Video A (0:02–0:03)' }).click()
  await page.getByRole('button', { name: 'Progress' }).click()
  await expect(page.getByRole('cell', { name: '90%', exact: true })).toBeVisible()
  await app.close()
})

test('a link to lyrics opens in the browser, by itself if asked, once for each song', async ({}, info) => {
  const { app, page } = await open(info.outputPath('data'))
  // Instead of the real browser
  await app.evaluate(({ shell }) => {
    const links: string[] = []
    Object.assign(globalThis, { links })
    shell.openExternal = async (url) => { links.push(url) }
  })
  const links = () => app.evaluate(() => (globalThis as unknown as { links: string[] }).links)
  await page.getByRole('button', { name: 'Songs' }).click()
  const addLinked = async (letter: string, link: string, byItself: boolean) => {
    await page.getByRole('button', { name: 'Add a song' }).click()
    await page.getByLabel('YouTube link').fill(`https://youtu.be/${letter.repeat(11)}`)
    await page.getByLabel('Link to lyrics or chords').fill('javascript:alert(1)')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('not a link to a web page')
    await page.getByLabel('Link to lyrics or chords').fill(link)
    if (byItself) await page.getByLabel(/Open this link/).check()
    await page.screenshot({ path: info.outputPath('form.png'), fullPage: true })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('heading', { name: `Video ${letter}` })).toBeVisible()
  }
  await addLinked('A', 'www.example.com/a', false)
  await page.screenshot({ path: info.outputPath('linked.png'), fullPage: true })
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.getByRole('button', { name: 'Pause (Space)' }).click()
  expect(await links()).toEqual([])
  await page.getByRole('link', { name: 'Lyrics or chords on example.com' }).click()
  await expect.poll(links).toEqual(['https://www.example.com/a'])
  await page.getByRole('button', { name: 'Back' }).click()

  await addLinked('B', 'https://example.org/b?x=1', true)
  expect(await links()).toHaveLength(1)
  for (const name of ['Play (Space)', 'Pause (Space)', 'Play (Space)', 'Pause (Space)', 'Progress', 'Practice', 'Play (Space)', 'Pause (Space)']) {
    await page.getByRole('button', { name, exact: true }).click()
  }
  await expect.poll(links).toEqual(['https://www.example.com/a', 'https://example.org/b?x=1'])
  await page.getByRole('button', { name: 'Back' }).click()

  await page.getByRole('button', { name: 'Setlists' }).click()
  await page.getByRole('button', { name: 'New setlist' }).click()
  await page.getByLabel('Name').fill('Linked')
  await page.getByLabel('Add a song').selectOption('Video B')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Play Linked' }).click()
  await expect.poll(links).toHaveLength(3)
  await app.close()
})

test('a setlist moves on by itself, and improv never changes speed', async ({}, info) => {
  const { app, page } = await open(info.outputPath('data'))
  await page.getByRole('button', { name: 'Songs' }).click()
  await add(page, 'Add a song', 'A')
  await page.getByRole('button', { name: 'Back' }).click()
  await add(page, 'Add a song', 'B')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Setlists' }).click()
  await page.getByRole('button', { name: 'New setlist' }).click()
  await page.getByLabel('Name').fill('Friday')
  await page.getByLabel('Add a song').selectOption('Video B')
  await page.getByLabel('Add a song').selectOption('Video A')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByRole('button', { name: 'Play Friday' }).click()
  await expect(page.getByText('Friday: song 1 of 2')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Video B' })).toBeVisible()
  await expect(page.getByText(/Next song in \d s/)).toBeVisible({ timeout: 9000 })
  await page.keyboard.press('8')
  await expect(page.getByTestId('recent')).toHaveText('This session: 8')
  await expect(page.getByText('Friday: song 2 of 2')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('heading', { name: 'Video A' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible()

  await page.getByRole('button', { name: 'Improv' }).click()
  await add(page, 'Add a backing track', 'C')
  await expect(page.getByText('Change the tempo automatically')).toHaveCount(0)
  await page.getByRole('button', { name: 'Play (Space)' }).click()
  await page.getByRole('button', { name: 'Pause (Space)' }).click()
  for (let i = 0; i < 6; i++) await page.keyboard.press('1')
  for (let i = 0; i < 6; i++) await page.keyboard.press('0')
  await expect(page.getByTestId('recent')).toContainText('10, 10, 10, 10, 10, 10')
  await expect(page.getByTestId('tempo')).toHaveText('100%')
  await app.close()
})
