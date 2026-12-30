import { expect, test } from '@playwright/test'
import { launch } from './launch'

test('keys work from the moment a player appears', async ({}, info) => {
  const { app, page } = await launch(info.outputPath('data'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  /** Presses Space as soon as the Play button is drawn, sooner than any hand could */
  await button('Technique').click()
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('[data-testid="tempo"]')) return
      observer.disconnect()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }))
    }).observe(document.body, { childList: true, subtree: true })
  })
  await button('Practice this scale').click()
  await expect(button('Stop (Space)')).toBeVisible()
  await app.close()
})
