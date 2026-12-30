import { useEffect, useRef } from 'react'
import { judge } from '../../core/quiz/common'
import type { Question } from '../../core/quiz/types'
import { Keyboard } from '../../ui/Keyboard'
import { useKeyboardSettings, useKeyPresses } from '../technique/usePianoKeyboard'

/** Time for all fingers of a chord to arrive, in milliseconds */
const SETTLE = 120

interface Props {
  question: Question
  response: readonly string[] | undefined
  picked: readonly string[]
  onChoose: (id: string) => void
  /** Called with the keys that are held, once there are enough for the chord */
  onPlayed: (ids: string[]) => void
  onNext: () => void
}

/** Piano keys to answer on, by clicking them or on a connected keyboard */
export function QuestionKeys({ question, response, picked, onChoose, onPlayed, onNext }: Props) {
  const { settings } = useKeyboardSettings()
  const held = useRef(new Set<number>())
  /** Keys that are still down from before must be let go first. */
  const waiting = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { waiting.current = held.current.size > 0 }, [question])
  useEffect(() => () => clearTimeout(timer.current), [question])
  const latest = useRef({ onPlayed })
  useEffect(() => { latest.current = { onPlayed } })
  useKeyPresses(settings, ({ note }) => {
    const first = held.current.size === 0
    held.current.add(note)
    if (response) {
      // After a mistake, playing on is quicker than reaching for the computer.
      if (first && !waiting.current) onNext()
      return
    }
    if (waiting.current || held.current.size < question.answers.length) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (held.current.size >= question.answers.length) { waiting.current = true; latest.current.onPlayed([...held.current].map(String)) }
    }, SETTLE)
  }, (note) => {
    held.current.delete(note)
    if (held.current.size === 0) waiting.current = false
  })

  const [low, high] = question.keys!
  const right = response && judge(question, response)
  const shown = response ?? picked
  /** Played outside of what is on the screen */
  const beyond = response?.some((id) => Number(id) < low || Number(id) > high)
  return (
    <>
      <Keyboard range={question.keys!} label="Piano keys" onPress={response ? undefined : (midi) => onChoose(String(midi))} mark={(midi) => {
        const id = String(midi)
        if (!response) return shown.includes(id) ? { text: '', look: 'strong', says: 'chosen' } : undefined
        const fits = question.fits ? question.fits(id) : question.answers.includes(id)
        if (response.includes(id)) return fits ? { text: '✓', look: 'good', says: 'right' } : { text: '✗', look: 'bad', says: 'wrong' }
        const covered = question.fits && response.some((r) => Number(r) % 12 === midi % 12)
        return !right && !covered && question.answers.includes(id) ? { text: '', look: 'plain', says: 'missing' } : undefined
      }} />
      {beyond && <p className="hint">Some of the keys you played are outside of these.</p>}
      <p className="hint">{settings.on ? 'Play it on your keyboard, or click the keys.' : 'Click the keys, or connect a keyboard under Technique, Keyboard.'}
        {settings.on && response && !right && ' Press any key for the next question.'}</p>
    </>
  )
}
