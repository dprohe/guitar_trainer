import { expect, test } from '@playwright/test'
import { choose, writeTab } from './files'
import { launch } from './launch'

test('a song is marked for several instruments in the player, and each opens on its own track', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const file = info.outputPath('tune.gp')
  writeTab(file)
  const songs = () => page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Songs', exact: true }).click()
  const shown = (name: string) => page.getByLabel(`Show ${name}`, { exact: true })
  await songs()
  await choose(app, [file])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Test Tune' }).click()
  await expect(shown('Lead')).toBeChecked({ timeout: 20_000 })
  await expect(page.getByLabel('Track for guitar')).toHaveCount(0)
  await page.getByLabel('Played on bass').check()
  await page.getByLabel('Played on piano').check()
  // The likely track is filled in, and another can be chosen without switching.
  await expect(page.getByLabel('Track for bass').locator('option:checked')).toHaveText('Bass')
  await expect(page.getByLabel('Track for guitar').locator('option:checked')).toHaveText('Lead')
  await page.getByLabel('Track for piano').selectOption('Bass')
  await expect(shown('Lead')).toBeChecked()
  await page.screenshot({ path: info.outputPath('tracks.png'), fullPage: true })
  for (const [instrument, track] of [['Bass', 'Bass'], ['Piano', 'Bass'], ['Guitar', 'Lead']] as const) {
    await page.locator('header button[aria-expanded]').click()
    await page.getByLabel('Instrument').selectOption(instrument)
    await page.locator('header button[aria-expanded="true"]').click()
    await songs()
    await page.getByRole('button', { name: 'Test Tune' }).click()
    await expect(shown(track)).toBeChecked({ timeout: 20_000 })
  }
  await app.close()
})
