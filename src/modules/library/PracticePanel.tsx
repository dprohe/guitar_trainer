import { AutoTempoSettings } from '../practice/AutoTempoSettings'
import { KeySettings } from '../practice/KeySettings'
import { RatingRow } from '../practice/RatingRow'
import type { Practice } from './usePractice'

export function PracticePanel({ practice, playing, improv }: { practice: Practice; playing: boolean; improv: boolean }) {
  const { keys, hasPlayed, pending, recent, coach, auto, rate, changeAuto, changeKeys } = practice
  return (
    <>
      <RatingRow keys={keys} disabled={!hasPlayed} pending={pending} recent={recent} coach={coach}
        onRate={(score) => rate(score, playing)} />
      {!improv && <AutoTempoSettings value={auto} onChange={changeAuto} unit="%" />}
      <KeySettings keys={keys} onChange={changeKeys} />
    </>
  )
}
