import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { DrumKind } from '../../core/events'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { DrumJudge, type PassScore } from '../../core/technique/drumJudge'
import type { Pattern } from '../../core/technique/patterns'
import { useKeyboard } from '../../ui/device'
import { useDrumKey } from '../../ui/drumKey'
import { Panel } from '../../ui/Panel'
import { audio, repository } from '../../ui/services'

/** Two keys where both hands play the same drum. By their place on the keyboard, so letters differ on some keyboards. */
const KEYS: Partial<Record<DrumKind, readonly string[]>> = {
  kick: ['V', 'B'], snare: ['F', 'J'], hat: ['D', 'K'], open: ['L'], pedal: ['X'], rim: ['G'], tom1: ['E'], tom2: ['R'], tom3: ['T'], tom4: ['Y'],
  ride: ['U'], bell: ['I'], crash: ['Q'], crash2: ['W'], splash: ['O'], china: ['P'],
}
const DRUM_OF = new Map<string, DrumKind>(Object.entries(KEYS).flatMap(([drum, keys]) => keys.map((k) => [`Key${k}`, drum as DrumKind] as const)))
/** Within this many milliseconds a stroke counts as on time */
const ON_TIME = 20

const inWords = (ms: number) => (Math.abs(ms) <= ON_TIME ? 'on time' : `${Math.abs(Math.round(ms))} ms ${ms < 0 ? 'early' : 'late'}`)
const summary = ({ hit, total, extra, average, spread }: PassScore) => [
  `${hit} of ${total} notes`, ...(extra > 0 ? [`${extra} extra`] : []),
  ...(average !== null ? [`on average ${Math.abs(average) < 1 ? 'exactly on time' : `${Math.abs(Math.round(average))} ms ${average < 0 ? 'early' : 'late'}`}`, `steady to ±${Math.round(spread!)} ms`] : []),
].join(' · ')

/** Lets a drum pattern be played with keys or by tapping, and tells how close that was. */
export function useDrumPads(pattern: Pattern, playing: boolean, position: () => PassInfo | null) {
  const { key } = useDrumKey()
  const keyboard = useKeyboard()
  const { drums } = pattern
  const [on, setOn] = useState(false)
  const [last, setLast] = useState<{ drum: DrumKind; text: string; count: number }>()
  const [score, setScore] = useState<PassScore>()
  const judge = useMemo(() => ({ current: drums && new DrumJudge(drums, pattern.bars * pattern.beatsPerBar) }), [drums, pattern])

  useEffect(() => {
    if (!drums) return
    void repository.localSetting('drumPads', false).then(setOn, console.error)
  }, [drums])
  useEffect(() => {
    if (on) audio().prepareDrums(DRUM_KINDS.filter((d) => inKit(key, d.id)).map((d) => d.id))
  }, [on, key])

  // A new start counts from the first repeat again.
  useEffect(() => {
    if (!on || !playing || !drums) return
    judge.current = new DrumJudge(drums, pattern.bars * pattern.beatsPerBar)
    let shown = 0
    const timer = setInterval(() => {
      const now = position()
      // The last note may still come a little late.
      if (!now || now.number - 1 <= shown || (now.beat * 60) / now.tempo < 0.15) return
      shown = now.number - 1
      const result = judge.current!.score(shown)
      if (result.hit + result.extra > 0) setScore(result)
    }, 50)
    return () => clearInterval(timer)
  }, [on, playing, drums, pattern, position, judge])

  const strike = useCallback((drum: DrumKind, at: number) => {
    audio().hit(drum)
    const now = playing ? position() : null
    let text = ''
    if (now) {
      // The screen may have been busy since the key went down.
      const waited = Math.max(0, performance.now() - at) / 1000
      const result = judge.current!.strike(now.number, now.beat - now.lead - (waited * now.tempo) / 60, drum, now.tempo)
      text = result === null ? '' : result === 'extra' ? 'not written here' : inWords(result)
    }
    setLast((l) => ({ drum, text, count: (l?.count ?? 0) + 1 }))
  }, [playing, position, judge])

  /** Returns whether the key was a drum */
  const onKey = (e: KeyboardEvent) => {
    const drum = on ? DRUM_OF.get(e.code) : undefined
    if (!drum || !inKit(key, drum)) return false
    strike(drum, e.timeStamp)
    return true
  }

  const pads = DRUM_KINDS.filter((d) => drums?.hits.some((h) => h.drum === d.id))
  const panel = drums && (
    <Panel id="drum-pads" title={<>Play without a kit{on && <span className="hint"> on</span>}</>}>
      <label><input type="checkbox" checked={on} onChange={(e) => {
        setOn(e.target.checked)
        repository.saveLocalSetting('drumPads', e.target.checked).catch(console.error)
      }} /> {keyboard ? 'Play the drums with keys, or by clicking the pads' : 'Play the drums by tapping the pads'}</label>
      {on && (
        <>
          <div className="pads">
            {pads.map((d) => (
              <button key={d.id} className={last?.drum === d.id ? `struck${last.count % 2}` : ''}
                onPointerDown={(e) => { e.preventDefault(); strike(d.id, e.timeStamp) }}
                // Only for a screen reader or the Enter key; a finger or mouse has already played it.
                onClick={(e) => { if (e.detail === 0) strike(d.id, e.timeStamp) }}>
                {d.name}{keyboard && <kbd>{KEYS[d.id]?.join(' or ')}</kbd>}
              </button>
            ))}
          </div>
          <p data-testid="stroke">{last?.text ? <>{DRUM_KINDS.find((d) => d.id === last.drum)!.name}: <strong>{last.text}</strong></> : playing ? 'Play along.' : 'Press Play to have your timing checked.'}</p>
          {score && <p data-testid="pad-score">Last time through: <strong>{summary(score)}</strong></p>}
          <p className="hint">Keys and screens add a delay of their own, so being a little late every time is normal. How steady you are says more.
            Loudness cannot be heard here: accents and ghost notes count like any other. This is not saved, so give yourself a score as usual.</p>
        </>
      )}
    </Panel>
  )
  return { panel, onKey }
}
