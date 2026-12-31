import { addDrumSounds } from './drumNames'

/** The files in a zip file. Only what compressed MusicXML needs. */
async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<Map<string, () => Promise<string>>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('This is no zip file.')
  const files = new Map<string, () => Promise<string>>()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    const [method, size, name, extra, comment, start] = [
      view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true),
      view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)]
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), async () => {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
      const data = bytes.slice(from, from + size)
      return method === 0 ? new TextDecoder().decode(data)
        : new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    })
    at += 46 + name + extra + comment
  }
  return files
}

async function musicIn(bytes: Uint8Array<ArrayBuffer>): Promise<string | undefined> {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return new TextDecoder().decode(bytes)
  const files = await unzip(bytes)
  const container = await files.get('META-INF/container.xml')?.()
  const path = /<rootfile\s[^>]*?\bfull-path="([^"]*)"/.exec(container ?? '')?.[1]
  return path === undefined ? undefined : files.get(path)?.()
}

/** Gives the drums in a MusicXML file their sounds if it only has their names. Any other file stays as it is. */
export async function withDrumSounds(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  try {
    const xml = await musicIn(bytes)
    const better = xml?.includes('<score-partwise') ? addDrumSounds(xml) : null
    return better === null ? bytes : new TextEncoder().encode(better)
  } catch {
    // Whoever reads the music tells what is wrong with it.
    return bytes
  }
}
