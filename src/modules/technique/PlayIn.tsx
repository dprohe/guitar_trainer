import { useCallback, useEffect, useRef, useState } from 'react'
import type { LoopPass } from '../../core/events'
import { customToPattern, type CustomPattern } from '../../core/technique/customPattern'
import { clampTempo, MAX_TEMPO, MIN_TEMPO } from '../../core/technique/coach'
import { DRUM_KINDS, inKit } from '../../core/technique/drumKey'
import { patternPass, type Pattern } from '../../core/technique/patterns'
import { pianoEvents, type Hand } from '../../core/technique/piano'
import { GRID_CHOICES, playIn, type Played, type Take } from '../../core/technique/playIn'
import { CountInLength, Countdown, countInBars } from '../../ui/countIn'
import { useDrumKey } from '../../ui/drumKey'
import { Panel } from '../../ui/Panel'
import { audio, currentAudio, errorText, stopAudio } from '../../ui/services'
import { useKeyDown } from '../../ui/useKeyDown'
import { isTyping } from '../practice/keys'
import { KitStatus } from './KitStatus'
import { useDrumInput } from './useDrumInput'
import { useKeyboardSettings, useKeyPresses } from './usePianoKeyboard'

interface Props {
  draft: CustomPattern
  /** `take` is what the notes were made from */
  onPlayed: (next: CustomPattern, take: Take) => void
  /** Takes back the last recording; missing if there is none */
  onUndo?: (() => void) | undefined
  onBusy: (busy: 'recording' | 'listening' | false) => void
}

/** The pattern as far as it is written, which may still be without a name or notes */
function soFar(c: CustomPattern): Pattern {
  try {
    return customToPattern({ ...c, name: 'Draft' })
  } catch {
    return { id: 'draft', name: 'Draft', beatsPerBar: c.beatsPerBar, bars: c.bars, notes: [], defaultTempo: 60 }
  }
}
type Mode = 'off' | 'recording' | 'listening'

/** Writes a pattern by playing it on a kit or keyboard, in time with the metronome */
export function PlayIn({ draft, onPlayed, onUndo, onBusy }: Props) {
  const piano = draft.instrument === 'piano'
  const { key: drumKey } = useDrumKey()
  const [tempo, setTempo] = useState(70)
  const [choice, setChoice] = useState(GRID_CHOICES[0]!.id)
  const [hand, setHand] = useState<Hand>('R')
  const [touches, setTouches] = useState(true)
  const [mode, setMode] = useState<Mode>('off')
  const [now, setNow] = useState<{ left: number; beat: number }>()
  const [error, setError] = useState('')
  /** The pattern as it was before this recording, and what was played since */
  const take = useRef<{ base: CustomPattern; notes: Played[]; tempo: number }>(undefined)
  const latest = useRef(draft)
  useEffect(() => { latest.current = draft })
  const total = draft.bars * draft.beatsPerBar
  const grids = GRID_CHOICES.find((g) => g.id === choice)!.grids

  const stop = useCallback(() => {
    stopAudio()
    setMode('off')
    setNow(undefined)
    onBusy(false)
  }, [onBusy])
  useEffect(() => stopAudio, [])

  const start = async (next: Exclude<Mode, 'off'>) => {
    setError('')
    const recording = next === 'recording'
    if (recording) take.current = { base: draft, notes: [], tempo }
    setMode(next)
    onBusy(next)
    let pass = 0
    const plan = (): LoopPass | null => {
      pass++
      // Drums are added round after round. A hand on the piano is played once.
      if (pass > 1 && (piano || !recording)) return null
      const part = soFar(latest.current)
      const other = recording && part.piano ? { ...part, piano: { ...part.piano, notes: part.piano.notes.filter((n) => n.hand !== hand) } } : part
      const planned = patternPass(other, tempo, pass === 1 ? (recording ? countInBars() : 1) : 0)
      // A last note that arrives a little late still counts.
      return piano && recording ? { ...planned, beats: planned.beats + 1 } : planned
    }
    try {
      if (piano) audio().setTone('piano')
      const part = soFar(draft)
      const started = await audio().loop(plan, [
        ...(part.piano ? pianoEvents(part.piano) : []), ...(piano ? [] : DRUM_KINDS.filter((d) => inKit(drumKey, d.id)).map((d) => ({ drum: d.id }))), ...(part.drums?.hits ?? []),
      ], stop)
      audio().setAudible({ notes: true, clicks: true })
      audio().setBand({ bass: 1, drums: 1 })
      if (!started) stop()
    } catch (e) {
      stop()
      setError(errorText(e))
    }
  }

  useEffect(() => {
    if (mode === 'off') return
    const timer = setInterval(() => {
      const at = currentAudio()?.position()
      if (at) setNow({ left: Math.max(0, Math.ceil(at.lead - at.beat)), beat: Math.min(total - 1, Math.max(0, Math.floor(at.beat - at.lead))) })
    }, 30)
    return () => clearInterval(timer)
  }, [mode, total])

  /** The time of a stroke in the pattern, or undefined if nothing is being recorded then */
  const timeOfStroke = (at: number, delay: number) => {
    const position = mode === 'recording' ? currentAudio()?.position() : null
    if (!position) return undefined
    const waited = (Math.max(0, performance.now() - at) + delay) / 1000
    const beat = position.beat - position.lead - (waited * position.tempo) / 60
    // After the first time through, just before the start is the end of the time before.
    if (beat < 0 && position.number > 1) return beat + total
    return beat < -1 / (2 * Math.max(...grids)) ? undefined : beat
  }
  const update = (notes: Played[]) => {
    take.current!.notes = notes
    const played: Take = { notes, tempo: take.current!.tempo, grids, ...(piano ? { hand } : { touches }) }
    onPlayed(playIn(take.current!.base, played), played)
  }

  const drums = useDrumInput(!piano, (d) => inKit(drumKey, d), (can, at, delay, force) => {
    const beat = timeOfStroke(at, delay)
    const drum = can.find((d) => inKit(drumKey, d)) ?? can[0]!
    if (beat !== undefined) update([...take.current!.notes, { beat, row: drum, ...(force !== undefined && { force }) }])
  })
  const { settings, change } = useKeyboardSettings(piano)
  useKeyPresses({ ...settings, on: piano && settings.on }, ({ note, at }) => {
    const beat = timeOfStroke(at, settings.delay)
    if (beat !== undefined && beat < total) update([...take.current!.notes, { beat, row: note }])
  }, (note) => {
    const beat = timeOfStroke(performance.now(), settings.delay)
    if (beat === undefined) return
    const open = take.current!.notes.findLastIndex((n) => n.row === note && n.until === undefined)
    if (open >= 0) update(take.current!.notes.map((n, i) => (i === open ? { ...n, until: beat } : n)))
  })
  useKeyDown((e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || isTyping(e.target)) return
    if (drums.onKey(e)) e.preventDefault()
  })
  const ready = piano ? settings.on : drums.listening
  const busy = mode !== 'off'

  return (
    <Panel id="play-in" title="Play it instead of writing it" open={false}>
      {piano ? <KitStatus kit={settings} change={change} what="keyboard" /> : drums.controls}
      {ready && <>
        <fieldset className="row plain" disabled={busy}>
          {piano && <label>I play{' '}
            <select aria-label="I play" value={hand} onChange={(e) => setHand(e.target.value as Hand)}><option value="R">The right hand</option><option value="L">The left hand</option></select>
          </label>}
          <label>Notes I play{' '}
            <select aria-label="Notes I play" value={choice} onChange={(e) => setChoice(e.target.value)}>{GRID_CHOICES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          </label>
          <label>Tempo{' '}<input type="number" min={MIN_TEMPO} max={MAX_TEMPO} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} onBlur={() => setTempo(clampTempo(tempo))} /></label>
          <CountInLength />
          {!piano && <label><input type="checkbox" checked={touches} onChange={(e) => setTouches(e.target.checked)} /> Accents and ghost notes from how hard I hit</label>}
        </fieldset>
        <p className="hint">{piano ? 'Play one hand from beginning to end. It takes the place of what that hand had, and the other hand is heard.'
          : 'The pattern goes round until you stop, and each time you can add to it, such as the hi-hat first and then the snare.'}{' '}
          Notes move to the nearest step, so play slowly; you can practice it faster later. If a beat was understood wrongly, change its number under <strong>Steps</strong>.</p>
      </>}
      <div className="row">
        {ready && <button className={mode === 'recording' ? '' : 'primary'} disabled={mode === 'listening' || tempo < MIN_TEMPO || tempo > MAX_TEMPO}
          onClick={() => (mode === 'recording' ? stop() : void start('recording'))}>{mode === 'recording' ? 'Stop recording' : 'Record what I play'}</button>}
        <button disabled={mode === 'recording' || (!busy && Object.keys(draft.cells).length === 0)} onClick={() => (busy ? stop() : void start('listening'))}>{mode === 'listening' ? 'Stop' : 'Listen'}</button>
        {ready && <button disabled={busy || !onUndo} onClick={onUndo}>Undo the recording</button>}
        <span role="status" data-testid="play-in">{!now ? '' : now.left > 0 ? <Countdown left={now.left} beatsPerBar={draft.beatsPerBar} />
          : `Bar ${Math.floor(now.beat / draft.beatsPerBar) + 1}, beat ${now.beat % draft.beatsPerBar + 1}`}</span>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </Panel>
  )
}
