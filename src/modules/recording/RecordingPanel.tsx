import { useEffect, useState } from 'react'
import { formatTime } from '../../core/library/media'
import type { Take } from '../../core/recording/take'
import { dayKey } from '../../core/stats/stats'
import { Panel } from '../../ui/Panel'
import { recorder } from '../../ui/services'
import { TakePlayer } from './TakePlayer'
import type { Recording } from './useRecording'

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export function nameOf(take: Take): string {
  const tempos = take.marks.map((m) => m.tempo)
  const [low, high] = [Math.min(...tempos), Math.max(...tempos)]
  const speed = `${low === high ? low : `${low}–${high}`}${take.unit === '%' ? '%' : ' BPM'}`
  const scores = Object.values(take.scores)
  const score = scores.length ? `, score ${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1).replace('.0', '')}` : ''
  return `${dayKey(take.at)} ${clock(take.at)}, ${formatTime(take.seconds, 0)}, ${speed}${score}${take.kept ? ' ★' : ''}`
}

/** The input to record from, and the recordings made of this song or exercise. */
export function RecordingPanel({ recording, name, playing }: { recording: Recording; name: string; playing: boolean }) {
  const { settings, ready, inputs, takes, message, error } = recording
  const [chosen, setChosen] = useState<string>()
  const [newest, setNewest] = useState<string>()
  // A new recording is the one to listen to next.
  if (takes[0]?.id !== newest) {
    setNewest(takes[0]?.id)
    setChosen(undefined)
  }
  const take = takes.find((t) => t.id === chosen) ?? takes[0]
  if (!settings?.on && takes.length === 0) return error ? <p role="alert" className="error">{error}</p> : null
  const selected = inputs.find((i) => i.id === settings?.input.id) ?? inputs.find((i) => i.label === settings?.input.label)

  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      <Panel id="recording" title={<>Your recordings<span className="hint">{' '}
        {settings?.on ? (playing ? 'recording…' : ready ? 'recording starts with Play' : 'opening the input…') : takes.length}</span></>}>
        {settings?.on && (
          <div className="row">
            {inputs.length > 1 && (
              <label>Record from{' '}
                <select value={selected?.id ?? ''} disabled={playing} onChange={(e) => {
                  const input = inputs.find((i) => i.id === e.target.value)
                  if (input) recording.setInput(input)
                }}>
                  {!selected && <option value="">Choose an input</option>}
                  {inputs.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                </select>
              </label>
            )}
            {ready && <Level />}
          </div>
        )}
        {message && <p role="status">{message}</p>}
        {take ? (
          <>
            {takes.length > 1 && (
              <label>Listen to{' '}
                <select value={take.id} onChange={(e) => setChosen(e.target.value)}>
                  {takes.map((t) => <option key={t.id} value={t.id}>{nameOf(t)}</option>)}
                </select>
              </label>
            )}
            {takes.length === 1 && <p>{nameOf(take)}</p>}
            <TakePlayer key={take.id} take={take} name={name} blocked={playing} onChanged={recording.reload} onError={recording.setError} />
          </>
        ) : <p className="hint">Press Play and start playing. A microphone also picks up what comes out of the speakers;
          headphones or an amp connected by USB avoid that.</p>}
      </Panel>
    </>
  )
}

function Level() {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setLevel(recorder.level()), 100)
    return () => clearInterval(timer)
  }, [])
  // Quiet sounds would hardly show on an even scale.
  const shown = Math.max(0, 1 + Math.log10(Math.max(level, 1e-3)) / 2.5)
  return (
    <span className="row level-row">Level
      <span className="level" role="meter" aria-label="Input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
        <span style={{ width: `${shown * 100}%` }} /></span>
      {level > 0.98 && <span className="error">Too loud</span>}
    </span>
  )
}
