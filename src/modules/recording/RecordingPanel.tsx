import { useState } from 'react'
import { formatTime } from '../../core/library/media'
import type { Take } from '../../core/recording/take'
import { dayKey } from '../../core/stats/stats'
import { Panel } from '../../ui/Panel'
import type { VoicePart } from '../../core/voice/patterns'
import { InputPicker, Level } from './InputPicker'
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
export function RecordingPanel({ recording, name, playing, voice }: { recording: Recording; name: string; playing: boolean; voice?: VoicePart | undefined }) {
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

  return (
    <>
      {error && <p role="alert" className="error">{error}</p>}
      <Panel id="recording" title={<>Your recordings<span className="hint">{' '}
        {settings?.on ? (playing ? 'recording…' : ready ? 'recording starts with Play' : 'opening the input…') : takes.length}</span></>}>
        {/* A pattern to sing already has a choice of microphone. */}
        {settings?.on && !voice && (
          <div className="row">
            <InputPicker label="Record from" inputs={inputs} input={settings.input} disabled={playing} onChange={recording.setInput} />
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
            <TakePlayer key={take.id} take={take} name={name} blocked={playing} voice={voice} onChanged={recording.reload} onError={recording.setError} />
          </>
        ) : <p className="hint">Press Play and start playing. A microphone also picks up what comes out of the speakers;
          headphones or an amp connected by USB avoid that.</p>}
      </Panel>
    </>
  )
}
