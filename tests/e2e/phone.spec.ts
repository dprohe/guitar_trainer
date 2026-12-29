import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { choose, writeTab } from './files'
import { launch } from './launch'

const resize = (app: ElectronApplication, width: number, height: number) =>
  app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0]!.setContentSize(size[0]!, size[1]!), [width, height])
const goTo = async (page: Page, name: string) => {
  await page.getByRole('button', { name: '☰ Menu' }).click()
  await page.getByRole('button', { name, exact: true }).click()
}
/** Nothing may stick out sideways */
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('on a small touch screen, menus fold away and the controls stay in reach', async ({}, info) => {
  const file = info.outputPath('tune.gp')
  writeTab(file)
  const { app, page } = await launch(info.outputPath('data'))
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeVisible()
  await resize(app, 411, 816)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await page.reload()
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
  await expect(page.getByRole('navigation', { name: 'Modules' })).toBeHidden()
  await page.getByRole('button', { name: '☰ Menu' }).click()
  await expect(page.getByLabel('Profile')).toBeVisible()
  await page.screenshot({ path: info.outputPath('menu.png') })
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Profile')).toBeHidden()
  // That was a key press, so start again without a keyboard.
  await page.reload()

  await goTo(page, 'Fretboard')
  await expect(page.getByRole('heading', { name: 'Fretboard', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Start/ }).click()
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible()
  await expect(page.locator('kbd')).toHaveCount(0)
  expect(await fits(page)).toBe(true)
  await page.screenshot({ path: info.outputPath('fretboard.png') })

  await goTo(page, 'Technique')
  await page.getByLabel('Exercise').selectOption('Diagonal spider')
  await page.getByRole('button', { name: 'Up a string, up a fret, and back' }).last().click()
  const play = page.getByRole('button', { name: 'Play', exact: true })
  await expect(play).toBeInViewport()
  await expect(page.getByLabel('Metronome')).toBeHidden()
  await expect(page.getByText('Rating keys')).toHaveCount(0)
  await play.click()
  await page.getByRole('button', { name: 'Score 8' }).click()
  await page.getByRole('button', { name: 'Faster by 5 BPM' }).click()
  await page.screenshot({ path: info.outputPath('technique.png') })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  expect(await fits(page)).toBe(true)

  // A folded section stays the way it was left.
  await page.getByText('Sound and metronome').click()
  await expect(page.getByLabel('Metronome')).toBeVisible()
  await page.reload()
  await goTo(page, 'Technique')
  await page.getByLabel('Exercise').selectOption('Diagonal spider')
  await page.getByRole('button', { name: 'Up a string, up a fret, and back' }).last().click()
  await expect(page.getByLabel('Metronome')).toBeVisible()

  await goTo(page, 'Songs')
  await choose(app, [file])
  await page.getByRole('button', { name: 'Add audio or tab files' }).click()
  await page.getByRole('button', { name: 'Test Tune' }).click()
  await expect(play).toBeEnabled({ timeout: 20_000 })
  await page.screenshot({ path: info.outputPath('tab.png') })
  await page.getByText('Bars and playback').click()
  await page.getByRole('button', { name: 'Start at bar 1' }).click()
  await expect(page.getByLabel('From bar')).toHaveValue('1')
  expect(await fits(page)).toBe(true)

  await resize(app, 860, 380)
  await expect(play).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Score 10' })).toBeInViewport()
  await page.screenshot({ path: info.outputPath('sideways.png') })

  // Plugging in a keyboard, such as one on the floor, brings the shortcuts back.
  await page.locator('h2').first().click()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: 'Play (Space)' })).toBeVisible()
  await app.close()
})
