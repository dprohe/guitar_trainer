import type { KitSettings } from '../../core/technique/midiKit'
import { useMidi } from '../../ui/midi'

/** Switches listening on, and says whether a kit is there */
export function KitStatus({ kit, change }: { kit: KitSettings; change: (part: Partial<KitSettings>) => void }) {
  const { status, devices } = useMidi()
  return (
    <>
      <div className="row">
        <label><input type="checkbox" checked={kit.on} onChange={(e) => change({ on: e.target.checked })} /> Listen to my electronic kit</label>
        {kit.on && <label><input type="checkbox" checked={kit.sound} onChange={(e) => change({ sound: e.target.checked })} /> Let the app make its sounds</label>}
      </div>
      {kit.on && (
        <p data-testid="kit-status">{status === 'missing' ? 'This device cannot listen to a kit.'
          : status === 'refused' ? 'The app may not use MIDI devices here. Close other music programs, restart the app and try again.'
            : status !== 'ready' ? 'Looking for a kit…'
              : devices.length === 0 ? 'No kit found yet. Connect it and switch it on; it appears here by itself.' : <>Connected: <strong>{devices.join(', ')}</strong></>}</p>
      )}
    </>
  )
}
