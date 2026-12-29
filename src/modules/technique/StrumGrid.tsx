import { useEffect, useState } from 'react'
import type { PassInfo } from '../../audio/scheduler'
import type { Pattern } from '../../core/technique/patterns'
import { countName, handGoes, isAccent, nextStroke, stepBeat, toggleAccent, type Strumming } from '../../core/technique/strumming'

const NAMES: Record<string, string> = { d: 'down', u: 'up', x: 'muted', '.': 'nothing' }

function Stroke({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true" className={kind === 'd-miss' || kind === 'u-miss' ? 'miss' : ''}>
      {kind === 'x' ? <path d="M5 9L19 23M19 9L5 23" />
        : kind.startsWith('d') ? <path d="M12 3V28M4 20L12 28L20 20" /> : <path d="M12 29V4M4 12L12 4L20 12" />}
    </svg>
  )
}

interface Props {
  strumming: Strumming
  /** The step that is heard now */
  current?: number
  /** Lets the user change it */
  onChange?: (steps: string) => void
}

export function StrumGrid({ strumming, current = -1, onChange }: Props) {
  const { steps, perBeat } = strumming
  const beats = Array.from({ length: steps.length / perBeat }, (_, b) => Array.from({ length: perBeat }, (_, p) => b * perBeat + p))
  return (
    <div className="strum" role="group" aria-label="Strum steps">
      {beats.map((beat) => (
        <div key={beat[0]} className="strum-beat">
          {beat.map((i) => {
            const stroke = steps[i]!
            const kind = stroke.toLowerCase()
            const accent = isAccent(stroke)
            const count = countName(i, strumming)
            const name = `Step ${i + 1}: ${NAMES[kind]}${accent ? ', accented' : ''}`
            const arrow = <Stroke kind={kind === '.' ? `${handGoes(i, perBeat)}-miss` : kind} />
            const look = `strum-step ${i === current ? 'on' : ''} ${accent ? 'accent' : ''}`
            return (
              <div key={i} className="strum-cell">
                <span className="hint">{count}</span>
                {onChange
                  ? <button className={look} aria-label={name} onClick={() => onChange(nextStroke(steps, i, perBeat))}>{arrow}</button>
                  : <span className={look} role="img" aria-label={name}>{arrow}</span>}
                {onChange
                  ? <button className="strum-accent" aria-label={`Accent step ${i + 1}`} aria-pressed={accent} disabled={kind === '.'}
                      onClick={() => onChange(toggleAccent(steps, i))}>&gt;</button>
                  : <span className="strum-accent">{accent ? '>' : ''}</span>}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

/** The strum and its chords, following the sound */
export function StrumView({ pattern, strumming, position }: { pattern: Pattern; strumming: Strumming; position: () => PassInfo | null }) {
  const [beat, setBeat] = useState(-1)
  useEffect(() => {
    let frame = 0
    // Only the start of a step matters, so the screen changes no more often than that.
    const starts = Array.from({ length: pattern.bars * pattern.beatsPerBar * strumming.perBeat }, (_, i) => stepBeat(i, strumming))
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const now = position()
      const at = now ? now.beat - now.lead : -1
      setBeat(starts.findLast((s) => s <= at) ?? -1)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [pattern, strumming, position])
  const length = strumming.steps.length / strumming.perBeat
  const inStrum = beat < 0 ? -1 : beat % length
  const current = beat < 0 ? -1 : [...strumming.steps].findLastIndex((_, i) => stepBeat(i, strumming) <= inStrum + 1e-6)
  const chords = pattern.chords ?? []
  const chord = beat < 0 ? -1 : chords.findLastIndex((c) => c.beat <= beat)
  return (
    <>
      {chords.length > 1 && (
        <div className="strum-chords">{chords.map((c, i) => <span key={c.beat} className={i === chord ? 'on' : ''}>{c.name}</span>)}</div>
      )}
      <StrumGrid strumming={strumming} current={current} />
      <p className="hint">Keep your hand moving down and up in time. At the faint arrows it misses the strings.{' '}
        ✕ is a muted strum, and &gt; is louder.</p>
    </>
  )
}
