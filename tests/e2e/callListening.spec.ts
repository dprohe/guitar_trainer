import { expect, test } from '@playwright/test'
import { answer, shownNotes } from './calls'
import { launch } from './launch'
import { addSinger } from './singer'

test('phrases are played back on a guitar and sung back, and heard by the app', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const status = page.getByTestId('phrase-status')
  const score = page.getByTestId('score')
  await addSinger(page)
  // The same voice stands in for a guitar, with a short gap before each note.
  await page.evaluate(() => {
    const voice = (window as unknown as { voice: (n: number | null) => void }).voice
    Object.assign(window, { pluck: (n: number) => { voice(n - 12); setTimeout(() => voice(null), 450) } })
  })
  const open = async () => {
    await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
    await button('Call and response').click()
    await page.getByLabel('3 notes').uncheck()
    await button('Start').click()
  }
  await open()
  // Without listening, the player says how it went.
  await expect(page.getByText(/First note: .* Key: /)).toBeVisible()
  await expect(status).toHaveText('Your turn!', { timeout: 15_000 })
  await page.keyboard.press('2')
  await expect(score).toHaveText('0 of 1 correct')
  await button(/^I got it/).click()
  await expect(button(/^Not yet/)).toBeEnabled({ timeout: 5000 })

  await page.getByLabel('Listen to my guitar').check()
  await answer(page, 'pluck', [60, 61], 70)
  await expect(score).toHaveText('0 of 2 correct')
  await answer(page, 'pluck', await shownNotes(page), 70)
  await expect(status).toHaveText('That was it!')
  await page.screenshot({ path: info.outputPath('guitar.png'), fullPage: true })
  await button(/^End/).click()

  await page.locator('header button[aria-expanded]').click()
  await page.getByLabel('Instrument').selectOption('Voice')
  await open()
  await answer(page, 'voice', [60, 61], 70)
  await expect(score).toHaveText('0 of 1 correct')
  const notes = await shownNotes(page)
  // A busy computer can miss part of a note; the phrase then comes again, as it does for a singer.
  for (let i = 0; i < 3 && (await status.innerText()) !== 'That was it!'; i++) {
    await answer(page, 'voice', notes, 70)
    await expect(status).toHaveText(/That was it!|Once more/)
  }
  await expect(status).toHaveText('That was it!')
  await page.screenshot({ path: info.outputPath('voice.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})
