import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Post } from '../data/sync'

/** The phone app's own part, in SyncPlugin.java */
interface SyncPlugin {
  send(options: { address: string; data: string }): Promise<{ data: string }>
  /** `place` is missing if none was chosen */
  choosePlace(options: { name: string; type: string }): Promise<{ place?: string }>
  write(options: { place: string; data: string }): Promise<void>
}
const phone = registerPlugin<SyncPlugin>('Sync')

export const isPhone = () => Capacitor.isNativePlatform()

function toBase64(bytes: Uint8Array): string {
  let text = ''
  // In parts, because a function can only take so many arguments.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export const postTo = (address: string): Post => async (bytes) => {
  const { data } = await phone.send({ address, data: toBase64(bytes) })
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
}

/** Returns false if no place was chosen. Windows asks where to put it by itself. */
export async function saveFile(name: string, content: Blob): Promise<boolean> {
  if (isPhone()) {
    const { place } = await phone.choosePlace({ name, type: content.type.split(';')[0]! })
    if (place) await phone.write({ place, data: toBase64(new Uint8Array(await content.arrayBuffer())) })
    return place !== undefined
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return true
}
