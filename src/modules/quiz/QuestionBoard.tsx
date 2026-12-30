import { judge } from '../../core/quiz/common'
import type { Question } from '../../core/quiz/types'
import { GUITAR, parsePosition, pitchAt, positionId, type Neck } from '../../core/theory/fretboard'
import { pitchOf } from '../../core/theory/pitches'
import { Fretboard } from '../../ui/Fretboard'

interface Props {
  neck?: Neck | undefined
  question: Question
  response: readonly string[] | undefined
  /** What has been marked so far, when a whole chord is drawn */
  picked: readonly string[]
  onChoose: (positionId: string) => void
}

export function QuestionBoard({ neck = GUITAR, question, response, picked, onChoose }: Props) {
  const board = question.board!
  const drawing = question.response === 'shape'
  const drawn = response ?? picked
  const correct = response !== undefined && judge(question, response)
  /** Parts of the drawing are marked one by one; the notes it lacks are shown as outlines. */
  const drawingState = (id: string, string: number) => {
    if (!response) return undefined
    if (response.includes(id)) return correct || question.fits?.(id) ? 'right' : 'wrong'
    const covered = response.some((r) => parsePosition(r).string === string && question.fits?.(r))
    return !correct && !covered && question.answers.includes(id) ? 'plain' : undefined
  }
  return (
    <Fretboard neck={neck} strings={board.strings} frets={board.frets} label="Fretboard" cell={(string, fret) => {
      const id = positionId({ string, fret })
      const pitch = pitchOf(pitchAt({ string, fret }, neck))
      const name = board.names?.[pitch.id] ?? pitch.label
      const place = `${neck.names[string]} string, fret ${fret}`
      const right = response && question.response === 'board' && question.answers.includes(id)
      const wrong = response && question.response === 'board' && response.includes(id) && !right
      if (drawing) {
        const state = drawingState(id, string)
        if (state) {
          const says = { right: 'right', wrong: 'wrong', plain: 'missing' }[state]
          return (
            <span className={`marker ${state}`} role="img" aria-label={`${place}: ${name}, ${says}`}>
              {{ right: '✓', wrong: '✗', plain: '' }[state]}{name.split(' / ')[0]}
            </span>
          )
        }
        const on = drawn.includes(id)
        return (
          <button className="spot" aria-label={place} aria-pressed={on} disabled={response !== undefined} onClick={() => onChoose(id)}>
            {on && <span className="marker" />}
          </button>
        )
      }
      if (board.marks.includes(id) || right || wrong) {
        const state = right ? 'right' : wrong ? 'wrong' : ''
        // The note name appears only once the question has been answered.
        return (
          <span className={`marker ${state}`} role="img" aria-label={response ? `${place}: ${name}` : `Marked: ${place}`}>
            {right ? '✓' : wrong ? '✗' : ''}{response ? name.split(' / ')[0] : ''}
          </span>
        )
      }
      if (board.clickable.includes(string)) {
        return <button className="spot" aria-label={place} disabled={response !== undefined} onClick={() => onChoose(id)} />
      }
      return null
    }} />
  )
}
