import { AutoTempoSettings } from '../practice/AutoTempoSettings'
import { KeySettings } from '../practice/KeySettings'
import { RatingRow } from '../practice/RatingRow'
import { ratingOf, type Practice } from './usePractice'

export function PracticePanel({ practice, playing, improv }: { practice: Practice; playing: boolean; improv: boolean }) {
  const { keys, recent, auto, changeAuto, changeKeys } = practice
  return (
    <>
      <RatingRow {...ratingOf(practice, playing)} recent={recent} />
      {!improv && <AutoTempoSettings value={auto} onChange={changeAuto} unit="%" />}
      <KeySettings keys={keys} onChange={changeKeys} />
    </>
  )
}
