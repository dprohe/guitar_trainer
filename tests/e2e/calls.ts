import type { Page } from '@playwright/test'

/** The notes of the phrase, after a wrong answer. The names on the screen do not tell the octave. */
export async function shownNotes(page: Page): Promise<number[]> {
  await page.getByRole('button', { name: 'Show the notes' }).click()
  return (await page.getByTestId('phrase-notes').getAttribute('data-midi'))!.split(' ').map(Number)
}

/** Answers with one note on every beat, from the moment the next turn begins. `play` is the name of a function of the window. */
export const answer = (page: Page, play: 'key' | 'pluck' | 'voice' | 'strike', notes: readonly number[], tempo: number) => page.evaluate(([name, all, beat]) => new Promise<void>((done) => {
  const status = () => document.querySelector('[data-testid="phrase-status"]')?.textContent
  let before = status() !== 'Your turn!'
  const watch = () => {
    if (status() !== 'Your turn!') before = true
    if (!before || status() !== 'Your turn!') { requestAnimationFrame(watch); return }
    const act = (window as unknown as Record<string, (note: number | null, force?: number) => void>)[name]!
    all.forEach((n, i) => setTimeout(() => (name === 'key' ? act(n, 80) : act(n)), i * beat))
    setTimeout(() => { if (name === 'voice') act(null); done() }, all.length * beat)
  }
  watch()
}), [play, notes, 60_000 / tempo] as const)
