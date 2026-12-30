// Makes the recorded drum kits in public/drums, and the list of them in src/audio/drumFiles.json. Only needed to change a kit.
// Downloads the original recordings, and needs ffmpeg and Node 24.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { DRUM_GAIN, renderDrum } from '../src/audio/drums.ts'

const root = path.resolve(import.meta.dirname, '..')
const out = path.join(root, 'public/drums')
/** Downloads are kept if a folder is given. */
const cache = process.argv[2] ?? mkdtempSync(path.join(tmpdir(), 'drum-kits-'))
const run = promisify(execFile)
const RATE = 48000

// Fixed versions, so that the result stays the same
const FROM = {
  unruly: 'sfzinstruments/karoryfer.unruly-drums/9bf75c2a1392f190cd1c264645653629f0b3a097',
  rusty: 'sfzinstruments/karoryfer.big-rusty-drums/f07ce00df34a46b6b08375be56fe116cf15782bc',
  swirly: 'sfzinstruments/karoryfer.swirly-drums/c40dafe0011cb2e54c0c220ff0fa308a11fc60f5',
  musescore: 'musescore/MuseScore/69e335eca6d7db628d653f62fc640549f753f008',
}
async function download(from, file) {
  const to = path.join(cache, `${from}_${file.replaceAll('/', '_')}`)
  if (!existsSync(to)) {
    const response = await fetch(`https://raw.githubusercontent.com/${FROM[from]}/${encodeURI(file)}`, { signal: AbortSignal.timeout(90_000) })
    if (!response.ok) throw new Error(`${response.status} for ${file}`)
    writeFileSync(to, Buffer.from(await response.arrayBuffer()))
  }
  return to
}

/** A drum of Unruly Drums, from several microphones. `soft`, `medium` and `loud` are its numbers for how hard it was hit. */
const own = (folder, name, mics, [soft, medium, loud], takes = 2) => [[soft, 0.45], [medium, 1], [loud, null]].map(([level, upTo]) => ({
  upTo, takes: Array.from({ length: takes }, (_, t) => mics.map((mic) => ['unruly', `Samples/${folder}/${mic}/rr${t + 1}/${name}_vl${level}_rr${t + 1}.flac`])),
}))
const other = (from, files, [soft, medium, loud]) => [[soft, 0.45], [medium, 1], [loud, null]].map(([level, upTo]) => ({ upTo, takes: [files.map((f) => [from, f.replace('#', level)])] }))
const HAT = ['ohl', 'ohr', 'cl'], SIDES = ['ohl', 'ohr'], CYMBAL = ['oh', 'cl']
const UNRULY = {
  kick: own('k20', 'kick_clean', ['oh', 'in', 'out'], [3, 6, 8]),
  snare: own('s14', 's14_center', SIDES, [2, 6, 8]),
  rim: own('s14', 's14_sstick', SIDES, [2, 4, 6], 1),
  hat: own('h14', 'hh_tight_tip', HAT, [2, 5, 6]),
  open: own('h14', 'hh_open_tip', HAT, [2, 5, 7], 1),
  pedal: own('h14', 'hh_footchik', HAT, [2, 4, 6], 1),
  ride: own('r20', 'ride_bow', CYMBAL, [2, 5, 7]),
  bell: own('r20', 'ride_bell', CYMBAL, [2, 4, 6], 1),
  crash: own('c16', 'cr_edge', CYMBAL, [2, 4, 5], 1),
  tom1: own('s13', 's13_tom_dirty', SIDES, [2, 5, 7]),
  tom2: own('s14', 's14_tom_dirty', SIDES, [2, 5, 6]),
  tom3: own('s22', 's22_tom_dirty', SIDES, [2, 5, 7]),
  // Unruly Drums does not have these. The lowest tom is the one before it, played lower.
  tom4: own('s22', 's22_tom_dirty', SIDES, [2, 5, 7]).map((l) => ({ ...l, pitch: 2 ** (-3 / 12) })),
  crash2: other('rusty', CYMBAL.map((m) => `Samples/crash_17/cr/${m}/cr_vl#_rr1.flac`), [2, 4, 5]),
  china: other('rusty', CYMBAL.map((m) => `Samples/china_18/cn/${m}/cn_vl#_rr1.flac`), [2, 4, 5]),
  splash: other('swirly', ['Samples/splash/splash_vl#_rr1.wav'], [4, 8, 11]),
}
/** Numbers of the drums in General MIDI */
const KEYS = { kick: 36, snare: 38, rim: 37, hat: 42, open: 46, pedal: 44, ride: 51, bell: 53, crash: 49, crash2: 57, splash: 55, china: 52, tom1: 48, tom2: 45, tom3: 43, tom4: 41 }
const SECONDS = { hat: 0.6, pedal: 0.5, open: 2.5, ride: 3, bell: 3, crash: 4, crash2: 4, splash: 2, china: 3, kick: 0.5, snare: 0.7, rim: 0.4, tom1: 0.8, tom2: 0.9, tom3: 1.1, tom4: 1.2 }
/** No drum gets louder than this when it is hit normally. It keeps deep drums and the tick of a stick from covering the rest. */
const loudest = (drum) => (drum === 'kick' ? 0.75 : drum.startsWith('tom') ? 0.75 : 0.42)

/** The recordings of the standard drum kit in a soundfont, with the pitch each one is played at */
function soundfontDrums(file) {
  const data = readFileSync(file)
  const chunks = {}
  const walk = (from, to) => {
    for (let p = from; p + 8 <= to;) {
      const id = data.toString('latin1', p, p + 4)
      const size = data.readUInt32LE(p + 4)
      if (id === 'LIST' || id === 'RIFF') walk(p + 12, p + 8 + size)
      else chunks[id] = [p + 8, size]
      p += 8 + size + (size & 1)
    }
  }
  walk(0, data.length)
  const rows = (id, size, read) => Array.from({ length: chunks[id][1] / size }, (_, i) => read(chunks[id][0] + i * size))
  const u16 = (o) => data.readUInt16LE(o)
  const presets = rows('phdr', 38, (o) => ({ number: u16(o + 20), bank: u16(o + 22), bag: u16(o + 24) }))
  const instruments = rows('inst', 22, (o) => u16(o + 20))
  const samples = rows('shdr', 46, (o) => ({ start: data.readUInt32LE(o + 20), end: data.readUInt32LE(o + 24), rate: data.readUInt32LE(o + 36), root: data[o + 40], cents: data.readInt8(o + 41) }))
  const zones = (bagId, genId, from, to) => {
    const [bags, gens] = [rows(bagId, 4, u16), rows(genId, 4, (o) => [u16(o), u16(o + 2)])]
    return Array.from({ length: to - from }, (_, i) => Object.fromEntries(gens.slice(bags[from + i], bags[from + i + 1])))
  }
  // Numbers of settings in the format: 41 instrument, 43 keys, 51 and 52 tuning, 53 recording, 58 pitch of the recording
  const covers = (zone, key) => zone[43] === undefined || ((zone[43] & 255) <= key && key <= zone[43] >> 8)
  const signed = (v = 0) => (v << 16) >> 16
  const at = presets.findIndex((p) => p.bank === 128 && p.number === 0)
  const kit = zones('pbag', 'pgen', presets[at].bag, presets[at + 1].bag).filter((z) => z[41] !== undefined)
  return Object.fromEntries(Object.entries(KEYS).map(([drum, key]) => {
    const zone = kit.filter((z) => covers(z, key)).flatMap((z) => zones('ibag', 'igen', instruments[z[41]], instruments[z[41] + 1]))
      .filter((z) => z[53] !== undefined && covers(z, key)).at(-1)
    const sample = samples[zone[53]]
    const semitones = key - (zone[58] ?? sample.root) + signed(zone[51]) + (signed(zone[52]) + sample.cents) / 100
    return [drum, { audio: data.subarray(chunks.smpl[0] + sample.start, chunks.smpl[0] + sample.end), pitch: (2 ** (semitones / 12) * sample.rate) / RATE }]
  }))
}

/** Reads recordings as one channel and adds them up. `pitch` also changes the speed, as on a tape. */
async function mixed(files, pitch = 1) {
  const parts = await Promise.all(files.map(async (f) => {
    const filter = pitch === 1 ? `aresample=${RATE}` : `asetrate=${Math.round(RATE * pitch)},aresample=${RATE}`
    const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', f, '-af', `aformat=channel_layouts=mono,${filter}`, '-f', 'f32le', '-'], { encoding: 'buffer', maxBuffer: 1 << 28 })
    return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
  }))
  return Float32Array.from({ length: Math.max(...parts.map((p) => p.length)) }, (_, i) => parts.reduce((sum, p) => sum + (p[i] ?? 0), 0))
}
const peakOf = (s) => s.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
/** Loudness of the first moment */
const loudness = (s) => {
  const start = s.subarray(0, RATE * 0.15)
  return Math.sqrt(start.reduce((sum, v) => sum + v * v, 0) / start.length)
}
/** Starts right at the stroke, so that the drum is not late, and fades out. */
function trimmed(sound, seconds, again = 5) {
  const peak = peakOf(sound)
  const lead = 0.001 * RATE
  const from = Math.max(0, sound.findIndex((v) => Math.abs(v) > peak * 0.12) - lead)
  const cut = sound.slice(from, from + Math.round(seconds * RATE))
  // Some recordings begin with a click, which is gone after this and must not count as their peak.
  const faded = cut.map((v, i) => v * Math.min(1, i / lead) * Math.min(1, (cut.length - i) / (cut.length * 0.35)))
  const left = peakOf(faded)
  // Without that click, the stroke may turn out to come later.
  if (again > 0 && faded.findIndex((v) => Math.abs(v) > left * 0.1) > 3 * lead) return trimmed(faded, seconds, again - 1)
  return faded.map((v) => (v * 0.9) / left)
}
async function save(kit, name, drum, sound) {
  const raw = path.join(cache, `${kit}-${name}.f32`)
  writeFileSync(raw, Buffer.from(sound.buffer))
  await run('ffmpeg', ['-y', '-v', 'error', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', raw, '-c:a', 'libvorbis', '-q:a', '3', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', path.join(out, kit, `${name}.ogg`)])
  rmSync(raw)
  // As loud as the drum the app makes itself, on which all volumes are based
  const level = Math.min(loudness(renderDrum(drum, RATE)) / loudness(sound), loudest(drum) / (DRUM_GAIN[drum] * peakOf(sound)))
  return { file: name, level: Math.round(level * 1000) / 1000 }
}

const list = { unruly: {}, musescore: {} }
for (const kit of Object.keys(list)) {
  rmSync(path.join(out, kit), { recursive: true, force: true })
  mkdirSync(path.join(out, kit), { recursive: true })
}
const drums = Object.entries(UNRULY).values()
await Promise.all(Array.from({ length: 5 }, async () => {
  for (const [drum, layers] of drums) {
    list.unruly[drum] = await Promise.all(layers.map(async ({ upTo, takes, pitch }, l) => ({
      ...(upTo !== null && { upTo }),
      takes: await Promise.all(takes.map(async (mics, t) => {
        const files = await Promise.all(mics.map(([from, file]) => download(from, file)))
        return save('unruly', `${drum}-${l + 1}${'ab'[t]}`, drum, trimmed(await mixed(files, pitch), SECONDS[drum]))
      })),
    })))
  }
}))
for (const [drum, { audio, pitch }] of Object.entries(soundfontDrums(await download('musescore', 'share/sound/MS Basic.sf3')))) {
  const file = path.join(cache, `musescore-${drum}.ogg`)
  writeFileSync(file, audio)
  list.musescore[drum] = [{ takes: [await save('musescore', drum, drum, trimmed(await mixed([file], pitch), SECONDS[drum]))] }]
}
const ordered = Object.fromEntries(Object.entries(list).map(([kit, all]) => [kit, Object.fromEntries(Object.keys(KEYS).map((d) => [d, all[d]]))]))
writeFileSync(path.join(root, 'src/audio/drumFiles.json'), `${JSON.stringify(ordered, null, 1)}\n`)
writeFileSync(path.join(out, 'MS-Basic-LICENSE.md'), readFileSync(await download('musescore', 'share/sound/MS Basic_License.md')))
writeFileSync(path.join(out, 'CC0-LICENSE.txt'), readFileSync(await download('unruly', 'LICENSE')))
for (const [kit, all] of Object.entries(ordered)) {
  const names = Object.values(all).flatMap((layers) => layers.flatMap((l) => l.takes.map((t) => t.file)))
  console.log(`${kit}: ${names.length} recordings, ${Math.round(names.reduce((sum, n) => sum + statSync(path.join(out, kit, `${n}.ogg`)).size, 0) / 1024)} KB`)
}
if (!process.argv[2]) rmSync(cache, { recursive: true, force: true })
