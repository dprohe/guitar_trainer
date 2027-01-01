import * as alphaTab from '@coderline/alphatab'
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { launch } from './launch'

test('bars of a tab file are copied into a pattern and changed there', async ({}, info) => {
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(
    '\\title "Test Riff" \\track "Bass" \\instrument 33 \\tuning G2 D2 A1 E1 . 3.3.1 | 3.3.1 \\track "Lead" \\instrument 27 . 5.3.1 | 5.3.16 7.3.16 5.3.16 7.3.16 8.2.8{tu 3} 7.2.8{tu 3} 5.2.8{tu 3} x.3.4 5.1.4')
  const file = info.outputPath('riff.gp')
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
  const { app, page } = await launch(info.outputPath('data'))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.getByRole('navigation', { name: 'Modules' }).getByRole('button', { name: 'Technique', exact: true }).click()
  await button('Your patterns').click()
  await button('New pattern').click()
  await page.getByText('Copy it from a Guitar Pro or MusicXML file').click()
  await page.getByLabel('Tab file').setInputFiles({ name: 'notes.gp', mimeType: 'text/plain', buffer: Buffer.from('not a tab') })
  await expect(page.getByRole('alert')).toContainText('could not be read')
  await page.getByLabel('Tab file').setInputFiles(file)
  await expect(page.getByLabel('Track').locator('option:checked')).toHaveText('Lead')
  await page.getByLabel('First bar').fill('2')
  await button('Copy the notes').click()
  await expect(page.getByRole('status')).toContainText('Copied 8 notes. 1 note could not be copied')
  await expect(page.getByLabel('Name')).toHaveValue('Test Riff, bar 2')
  await expect(page.getByLabel('Grid of bar 1, beat 2')).toHaveValue('3')
  await expect(page.getByLabel('B string, step 5')).toHaveValue('8')
  await page.screenshot({ path: info.outputPath('import.png'), fullPage: true })
  await button('Undo the copy').click()
  await expect(page.getByLabel('Name')).toHaveValue('')
  await button('Copy the notes').click()
  await page.getByLabel('high E string, step 1', { exact: true }).fill('12')
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.setViewportSize({ width: 1100, height: 800 })
  await button('Save').click()
  await button('Test Riff, bar 2').click()
  await expect(page.locator('.tab svg')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('imported.png'), fullPage: true })
  expect(errors).toEqual([])
  await app.close()
})
