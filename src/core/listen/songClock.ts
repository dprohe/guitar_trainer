/** Milliseconds. A position that is further off than this means that the player has jumped or paused. */
const JUMP = 150
/** Seconds into the section that still count as its beginning */
const BEGINNING = 0.5

interface Stretch {
  /** The performance.now() at which the section would have begun, at this speed */
  base: number
  from: number
  to: number
  speed: number
  pass: number
}

/**
 * Tells where in a section of a song the player was at any moment. The player only reports its position now and then, and
 * sometimes too late. Positions are in seconds at the original speed.
 */
export class SongClock {
  private stretches: Stretch[] = []
  private last: number | undefined
  private pass = 0
  /** Times through that were heard from the beginning */
  private readonly whole = new Set<number>()

  /** `speed` is 1 at the original speed. */
  update(now: number, position: number, speed: number): void {
    const before = this.last
    this.last = position
    // It stands still during a count-in, and goes back for a repeat.
    if (before === undefined || position <= before) return
    const base = now - (position / speed) * 1000
    const current = this.stretches.at(-1)
    if (current && current.to === Infinity && current.speed === speed && Math.abs(base - current.base) < JUMP) {
      // It is never reported too early, so the earliest tells the time best.
      current.base = Math.min(current.base, base)
      return
    }
    const place = current ? ((Math.min(now, current.to) - current.base) / 1000) * current.speed : Infinity
    const jumped = position < place - JUMP / 1000 || position > place + 2 * (JUMP / 1000) * speed
    if (!current || jumped) {
      this.pass++
      if (position < BEGINNING) this.whole.add(this.pass)
    }
    if (current) current.to = Math.min(current.to, now)
    this.stretches = [...this.stretches.slice(-20), { base, from: now, to: Infinity, speed, pass: this.pass }]
  }

  /** The player has paused or come to the end. */
  stop(now: number): void {
    const current = this.stretches.at(-1)
    if (current) current.to = Math.min(current.to, now)
    this.last = undefined
  }

  /** Null if nothing was playing then. A note can be played a little before the beginning, or after the end. */
  at(when: number): { pass: number; position: number; speed: number } | null {
    const found = this.stretches.findLast((s) => when >= s.from - JUMP)
    if (!found || when > found.to + JUMP) return null
    return { pass: found.pass, position: ((when - found.base) / 1000) * found.speed, speed: found.speed }
  }

  /** The number of the latest time through, or null if it was not played from the beginning */
  get wholePass(): number | null {
    return this.whole.has(this.pass) ? this.pass : null
  }
}
