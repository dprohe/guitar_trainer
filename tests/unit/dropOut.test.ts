import { describe, expect, it } from 'vitest'
import { describeSilence, silence, SilentBars } from '../../src/core/technique/dropOut'
import { TimingJudge } from '../../src/core/technique/timingJudge'
import type { LoopPass } from '../../src/core/events'

const show = (bars: boolean[]) => bars.map((s) => (s ? '-' : 'x')).join('')

describe('a metronome that goes silent', () => {
  it('counts bars across repeats, and begins with bars that are heard', () => {
    const bars = new SilentBars()
    const d = { heard: 2, silent: 1, random: false }
    expect(show(bars.next(4, d, true)) + show(bars.next(4, d, false))).toBe('xx-xx-xx')
    expect(show(bars.next(3, d, true))).toBe('xx-')
  })
  it('stays within the lengths at random, and never begins silent', () => {
    let seed = 1
    const bars = new SilentBars(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
    const all = show(bars.next(500, { heard: 4, silent: 2, random: true }, true))
    expect(all.startsWith('xxxx')).toBe(true)
    const lengths = (kind: RegExp) => new Set(all.slice(0, -4).match(kind)!.map((s) => s.length))
    expect([...lengths(/x+/g)].sort()).toEqual([1, 2, 3, 4])
    expect([...lengths(/-+/g)].sort()).toEqual([1, 2])
  })
  it('leaves out clicks, notes and drums, but never the count-in, and long notes end', () => {
    const pass: LoopPass = {
      lead: 4, beats: 16, tempo: 100,
      events: [
        ...Array.from({ length: 16 }, (_, beat) => ({ beat, click: 'beat' as const })),
        { beat: 6, duration: 4, midi: 60 }, { beat: 8, duration: 1, midi: 62 }, { beat: 9, drum: 'kick', gain: 1 }, { beat: 12, duration: 1, midi: 64 },
      ],
    }
    const { events, beats } = silence(pass, 4, [false, true, false])
    expect(beats).toBe(16)
    expect(events.flatMap((e) => ('click' in e ? [e.beat] : []))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15])
    expect(events.filter((e) => !('click' in e))).toEqual([{ beat: 6, duration: 2, midi: 60 }, { beat: 12, duration: 1, midi: 64 }])
    expect(silence(pass, 4, [false, false, false])).toBe(pass)
  })
  it('tells apart the timing with and without the clicks', () => {
    const judge = new TimingJudge(Array.from({ length: 16 }, (_, beat) => ({ beat })), 16)
    // 60 BPM: each beat takes a second. The second and fourth bars drag by 40 ms.
    for (let beat = 0; beat < 16; beat++) judge.strike(1, beat + (beat % 8 >= 4 ? 0.05 : 0.01), () => true, 60)
    const [a, b, c, d] = judge.byBar(1, 4)
    expect([a!.total, b!.late]).toEqual([4, [50, 50, 50, 50]])
    expect(describeSilence([a!, c!], [b!, d!])).toBe('In the silent bars you hit 8 of 8 notes, about 40 ms later than with the clicks: you slow down.')
    expect(describeSilence([b!, d!], [a!, c!])).toContain('40 ms earlier')
    expect(describeSilence([a!, c!], [a!, c!])).toContain('as well as with the clicks')
    expect(describeSilence([a!, c!], [{ total: 8, late: [90] }])).toContain('1 of 8 notes. The beat got lost')
    expect(describeSilence([a!], [b!])).toBeNull()
  })
})
