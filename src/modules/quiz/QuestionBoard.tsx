import type { Question } from '../../core/quiz/types'
import { midiAt, positionId, STRING_NAMES } from '../../core/theory/fretboard'
import { pitchOf } from '../../core/theory/pitches'
import { Fretboard } from '../../ui/Fretboard'

interface Props {
  question: Question
  response: readonly string[] | undefined
  onChoose: (positionId: string) => void
}

export function QuestionBoard({ question, response, onChoose }: Props) {
  const board = question.board!
  return (
    <Fretboard strings={board.strings} frets={board.frets} label="Fretboard" cell={(string, fret) => {
      const id = positionId({ string, fret })
      const name = pitchOf(midiAt({ string, fret })).label
      const place = `${STRING_NAMES[string]} string, fret ${fret}`
      const right = response && question.response === 'board' && question.answers.includes(id)
      const wrong = response && question.response === 'board' && response.includes(id) && !right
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
