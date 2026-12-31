import type { Page } from '@playwright/test'

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
/** The notes that the app shows after a wrong answer, from the octave of middle C on */
export async function shownNotes(page: Page): Promise<number[]> {
  await page.getByRole('button', { name: 'Show the notes' }).click()
  const text = await page.getByTestId('phrase-notes').innerText()
  return text.split(',')[0]!.split(' ').map((n) => 60 + NAMES[n[0]!]! + (n.slice(1).match(/#/g) ?? []).length - (n.slice(1).match(/b/g) ?? []).length)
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
