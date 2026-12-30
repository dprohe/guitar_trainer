import { useMidi } from '../../ui/midi'

interface Listening { on: boolean; sound: boolean }

/** Switches listening on, and says whether a kit or keyboard is there */
export function KitStatus({ kit, change, what = 'kit' }: { kit: Listening; change: (part: Partial<Listening>) => void; what?: 'kit' | 'keyboard' }) {
  const { status, devices } = useMidi()
  return (
    <>
      <div className="row">
        <label><input type="checkbox" checked={kit.on} onChange={(e) => change({ on: e.target.checked })} /> Listen to my {what === 'kit' ? 'electronic kit' : 'keyboard'}</label>
        {kit.on && <label><input type="checkbox" checked={kit.sound} onChange={(e) => change({ sound: e.target.checked })} /> Let the app make its sounds</label>}
      </div>
      {kit.on && (
        <p data-testid="kit-status">{status === 'missing' ? `This device cannot listen to a ${what}.`
          : status === 'refused' ? 'The app may not use MIDI devices here. Close other music programs, restart the app and try again.'
            : status !== 'ready' ? `Looking for a ${what}…`
              : devices.length === 0 ? `No ${what} found yet. Connect it and switch it on; it appears here by itself.` : <>Connected: <strong>{devices.join(', ')}</strong></>}</p>
      )}
    </>
  )
}
