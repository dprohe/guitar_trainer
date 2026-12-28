import * as alphaTab from '@coderline/alphatab'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { launch } from './launch'

/** Eight bars of one second each, for guitar and bass, as a Guitar Pro 7 file. */
function writeTab(file: string) {
  const bars = (note: string) => Array(8).fill(`${`${note} `.repeat(4)}`).join('| ')
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(
    `\\title "Test Tune" \\artist "The Testers" \\tempo 240 \\track "Bass" \\instrument 33 \\tuning G2 D2 A1 E1 . :4 ${bars('3.3')} \\track "Lead" \\instrument 27 . :4 ${bars('5.3')}`)
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
}
const choose = (app: ElectronApplication, filePaths: string[]) => app.evaluate(({ dialog }, paths) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: paths })
}, filePaths)
const barNow = async (page: Page) => Number(/Bar (\d+)/.exec(await page.getByTestId('now').innerText())![1])
/** The bars seen while watching for a while */
async function watch(page: Page, ms: number) {
  const seen = new Set<number>()
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(60)) seen.add(await barNow(page))
  return [...seen].sort()
}

test('tabs play a chosen range of bars, with ratings, muting and licks', async ({}, info) => {
  const dataDir = info.outputPath('data')
  const file = info.outputPath('tune.gp')
  const broken = info.outputPath('broken.gp5')
  writeTab(file)
  writeFileSync(broken, 'not a tab')
  let { app, page } = await launch(dataDir)
  const box = (name: string) => page.getByLabel(name, { exact: true })
  await page.getByRole('button', { name: 'Songs' }).click()
  await choose(app, [file, broken])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await expect(page.getByText('Added 1 file. Could not read broken.gp5.')).toBeVisible()
  await expect(page.getByRole('row', { name: /Test Tune The Testers 240/ })).toBeVisible()
  await page.getByRole('button', { name: 'Test Tune' }).click()

  const play = page.getByRole('button', { name: 'Play (Space)' })
  await expect(play).toBeEnabled({ timeout: 20_000 })
  await expect(box('Show Lead')).toBeChecked()
  await expect(page.getByTestId('now')).toHaveText('Bar 1 of 8 · 240 BPM')

  await box('To bar').fill('9')
  await expect(page.getByRole('alert')).toContainText('from 1 to 8')
  await box('From bar').fill('3')
  await box('To bar').fill('4')
  await page.getByRole('button', { name: 'Send these bars to Licks' }).click()
  await page.getByRole('button', { name: 'Open it' }).click()
  await expect(page.getByRole('heading', { name: 'Test Tune (bars 3–4)' })).toBeVisible()
  await expect(play).toBeEnabled({ timeout: 20_000 })

  // Without a count-in the repeats follow on, and only the chosen bars are heard.
  await page.getByLabel('Count-in').selectOption('Never')
  await play.click()
  await page.waitForTimeout(500)
  expect(await watch(page, 5000)).toEqual([3, 4])
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible()

  // Two good scores raise the speed, after which it carries on by itself.
  await box('Speed').fill('90')
  await page.getByLabel('High scores in a row').selectOption('2')
  await page.keyboard.press('9')
  await expect(page.getByTestId('recent')).toContainText('This session: 9')
  await page.keyboard.press('9')
  await expect(page.getByTestId('tempo')).toHaveText('95%')
  await expect(page.getByTestId('now')).toContainText('228 BPM', { timeout: 8000 })
  expect(await watch(page, 3000)).toEqual([3, 4])

  // With a count-in before every repeat it also keeps going.
  await page.getByLabel('Count-in').selectOption('Before every repeat')
  expect(await watch(page, 8000)).toEqual([3, 4])
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible()
  await box('Mute Lead').check()
  await page.keyboard.press('Space')
  await expect(play).toBeVisible()

  // Dragging across the music chooses bars.
  await page.getByRole('button', { name: 'Whole song' }).click()
  await expect(box('From bar')).toHaveValue('')
  await page.locator('.score').scrollIntoViewIfNeeded()
  await page.locator('.score').evaluate((e) => e.scrollTo(0, 0))
  const score = (await page.locator('.score').boundingBox())!
  await page.mouse.move(score.x + score.width * 0.15, score.y + score.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(score.x + score.width * 0.6, score.y + score.height * 0.5, { steps: 8 })
  await page.mouse.up()
  await expect(box('From bar')).not.toHaveValue('')
  await page.screenshot({ path: info.outputPath('tab.png'), fullPage: true })
  await app.close()

  ;({ app, page } = await launch(dataDir))
  await page.getByRole('button', { name: 'Licks' }).click()
  await page.getByRole('button', { name: 'Test Tune (bars 3–4)' }).click()
  await expect(page.getByLabel('Mute Lead', { exact: true })).toBeChecked({ timeout: 20_000 })
  await expect(page.getByLabel('To bar')).toHaveValue('4')
  await expect(page.getByTestId('tempo')).toHaveText('95%')
  // A song that does not repeat stops at its end.
  await page.getByRole('button', { name: 'Songs' }).click()
  await page.getByRole('button', { name: 'Test Tune' }).click()
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeEnabled({ timeout: 20_000 })
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Pause (Space)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeVisible({ timeout: 16_000 })
  await app.close()
})
