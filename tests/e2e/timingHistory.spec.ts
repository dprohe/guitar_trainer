import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('timing that was saved is shown over the days', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const open = async () => {
    await button('Technique').click()
    await button('Timing over time').click()
  }
  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Drums')
  await open()
  await expect(page.getByText('Nothing yet.')).toBeVisible()

  // Three weeks in which the left hand catches up
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open('guitar-trainer')
      request.onsuccess = () => done(request.result)
      request.onerror = () => fail(request.error as Error)
    })
    const profileId = await new Promise<string>((done) => {
      const request = db.transaction('profiles').objectStore('profiles').getAll()
      request.onsuccess = () => done((request.result as { id: string }[])[0]!.id)
    })
    const change = db.transaction('plays', 'readwrite')
    ;[36, 33, 35, 28, 24, 25, 17, 14, 11, 12].forEach((left, i) => {
      const sums = (late: number) => [40, 40 * late, 40 * (late ** 2 + 64)]
      change.objectStore('plays').add({
        id: `t${i}`, profileId, deviceId: 'd', module: 'technique', itemId: 'x', seconds: 60, at: Date.now() - (20 - 2 * i) * 86_400_000,
        timing: { instrument: 'drums', rows: [{ tempo: 90, groups: { all: [80, 40 * left, 40 * (left ** 2 + 128)], 'hand:R': sums(0), 'hand:L': sums(left) } }] },
      })
    })
    await new Promise((done) => { change.oncomplete = done })
    db.close()
  })
  await button('Metronome').click()
  await button('Timing over time').click()
  const history = page.getByTestId('timing-history')
  await expect(history).toContainText('Your notes lie about')
  await history.getByRole('combobox').selectOption('Left hand compared with right')
  await expect(history).toContainText('Your left hand comes about 12 ms later than your right hand. At first it was 35 ms later, so it is getting better.')
  await page.screenshot({ path: info.outputPath('history.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('phone.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})
