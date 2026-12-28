import { useEffect, useRef, useState } from 'react'
import { repository } from '../../ui/services'

/** Volume for audio files and tabs, remembered on this device. */
export function VolumeSlider({ onChange }: { onChange: (volume: number) => void }) {
  const [volume, setVolume] = useState<number>()
  const latest = useRef(onChange)
  useEffect(() => { latest.current = onChange }, [onChange])
  useEffect(() => {
    repository.localSetting('mediaVolume', 0.8).then(setVolume, () => setVolume(0.8))
  }, [])
  useEffect(() => { if (volume !== undefined) latest.current(volume) }, [volume])
  return (
    <label>Volume{' '}
      <input type="range" min={0} max={1} step={0.05} value={volume ?? 0.8} onChange={(e) => {
        const next = Number(e.target.value)
        setVolume(next)
        repository.saveLocalSetting('mediaVolume', next).catch(console.error)
      }} />
    </label>
  )
}
