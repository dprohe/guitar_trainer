import { useEffect, useState } from 'react'
import { instrumentName, playedOn } from '../../core/instrument'
import { moduleTitle } from '../../core/session/activities'
import type { SessionRecord } from '../../core/session/record'
import { errorText } from '../../ui/services'
import { minutes, resultOf } from './load'

export function SessionResults({ session }: { session: SessionRecord }) {
  const [results, setResults] = useState<string[]>()
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    Promise.all(session.steps.map((s) => resultOf(session.profileId, s))).then(
      (r) => { if (current) setResults(r) }, (e: unknown) => setError(errorText(e)))
    return () => { current = false }
  }, [session])
  if (error) return <p role="alert" className="error">{error}</p>
  return (
    <div className="scroll"><table>
      <thead><tr><th>Activity</th><th>Result</th><th className="num">Time</th></tr></thead>
      <tbody>
        {session.steps.map((s, i) => (
          <tr key={i}>
            <td>{s.title}<div className="hint">{moduleTitle(s.module)}{playedOn(s.itemId) !== 'guitar' && ` · ${instrumentName(playedOn(s.itemId))}`}</div></td>
            <td>{results ? results[i] || '–' : '…'}</td>
            <td className="num">{minutes(s.seconds)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  )
}
