import * as alphaTab from '@coderline/alphatab'
import type { ElectronApplication } from '@playwright/test'
import { writeFileSync } from 'node:fs'

/** Eight bars of one second each, for guitar and bass, as a Guitar Pro 7 file. */
export function writeTab(file: string) {
  const bars = (note: string) => Array(8).fill(`${`${note} `.repeat(4)}`).join('| ')
  const score = alphaTab.importer.ScoreLoader.loadAlphaTex(
    `\\title "Test Tune" \\artist "The Testers" \\tempo 240 \\track "Bass" \\instrument 33 \\tuning G2 D2 A1 E1 . :4 ${bars('3.3')} \\track "Lead" \\instrument 27 . :4 ${bars('5.3')}`)
  writeFileSync(file, new alphaTab.exporter.Gp7Exporter().export(score, null))
}

/** A quiet tone as a WAV file, with the same kind of tags as an MP3. */
export function wav(seconds: number, tags: Record<string, string>): Buffer {
  const frames = Object.entries(tags).map(([id, text]) => {
    const head = Buffer.alloc(11) // The last byte means plain Latin text
    head.write(id, 0, 'latin1')
    head.writeUInt32BE(text.length + 1, 4)
    return Buffer.concat([head, Buffer.from(text, 'latin1')])
  })
  const body = Buffer.concat(frames)
  const id3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, body.length >> 7, body.length & 127]), body])
  const chunk = (id: string, data: Buffer) => {
    const size = Buffer.alloc(4)
    size.writeUInt32LE(data.length)
    return Buffer.concat([Buffer.from(id, 'latin1'), size, data, Buffer.alloc(data.length % 2)])
  }
  const rate = 22050
  const format = Buffer.alloc(16)
  format.writeUInt16LE(1, 0)
  format.writeUInt16LE(1, 2)
  format.writeUInt32LE(rate, 4)
  format.writeUInt32LE(rate * 2, 8)
  format.writeUInt16LE(2, 12)
  format.writeUInt16LE(16, 14)
  const data = Buffer.alloc(seconds * rate * 2)
  for (let i = 0; i < seconds * rate; i++) data.writeInt16LE(Math.round(3000 * Math.sin(i / 10)), i * 2)
  const parts = [chunk('fmt ', format), chunk('data', data), ...(frames.length ? [chunk('id3 ', id3)] : [])]
  return chunk('RIFF', Buffer.concat([Buffer.from('WAVE'), ...parts]))
}

/** Answers the next file dialogs, which tests cannot click. */
export const choose = (app: ElectronApplication, filePaths: string[]) => app.evaluate(({ dialog }, paths) => {
  dialog.showOpenDialog = () => Promise.resolve({ canceled: paths.length === 0, filePaths: paths })
}, filePaths)
