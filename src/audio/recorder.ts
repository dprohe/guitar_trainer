import { LEAD_IN, marksWithin, PEAKS_PER_SECOND, type Mark } from '../core/recording/take'

/** The label helps to find an input again when the system gives it a new id. */
export interface AudioInput {
  id: string
  label: string
}

/** In order of preference. The first can be opened by nearly any other program. */
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus']
/** The AAC encoder of a Mac puts this many samples of silence before the sound. On Windows there are none. */
const MAC_AAC_SILENCE = 2112
/** Going to the next song should not close and open the input again. */
const CLOSE_AFTER_MS = 4000
/** An input that stays completely silent for this long is taken to be working */
const SILENT_MS = 1500

export interface Captured {
  blob: Blob
  seconds: number
  marks: Mark[]
  peaks: number[]
}

export interface Capture {
  /** Resolves a little later, once the last moments have come through */
  finish(): Promise<Captured>
}

interface Open {
  input: AudioInput
  stream: MediaStream
  context: AudioContext
  /** The input as it was LEAD_IN seconds ago, which is what gets recorded */
  delayed: MediaStream
  now: AnalyserNode
  before: AnalyserNode
  /** Long enough to hold several periods of the lowest string */
  pitch: AnalyserNode
}

const loudness = (node: AnalyserNode) => {
  const samples = new Float32Array(node.fftSize)
  node.getFloatTimeDomainData(samples)
  return samples.reduce((most, s) => Math.max(most, Math.abs(s)), 0)
}

/** An open input takes a moment to deliver sound. Playing before that would lose the first notes. */
async function flowing(node: AnalyserNode): Promise<void> {
  const until = performance.now() + SILENT_MS
  while (loudness(node) === 0 && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 20))
}

export async function audioInputs(): Promise<AudioInput[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== '' && d.deviceId !== 'communications')
    .map((d, i) => ({ id: d.deviceId, label: d.deviceId === 'default' ? 'System default' : d.label || `Input ${i + 1}` }))
}

/** Changes that make speech clearer would ruin the sound of a guitar. */
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }

/** Passes on all of the sound without gaps, however busy the screen is */
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.sound = new Float32Array(1024); this.filled = 0 }
  process([input]) {
    const [first, second] = input
    if (!first) return true
    for (let i = 0; i < first.length; i++) this.sound[this.filled + i] = second ? (first[i] + second[i]) / 2 : first[i]
    this.filled += first.length
    if (this.filled >= this.sound.length) {
      this.port.postMessage({ sound: this.sound, end: currentFrame + first.length })
      this.sound = new Float32Array(1024)
      this.filled = 0
    }
    return true
  }
})`
/** The clocks of the sound and of the app are compared over this many pieces of sound, about ten seconds. */
const CLOCK_PIECES = 480

export class Recorder {
  private open: Promise<Open> | undefined
  private wanted: string | undefined
  private users = 0
  private closing: ReturnType<typeof setTimeout> | undefined
  private marks: (Omit<Mark, 'at'> & { when: number })[] = []
  /** Called when the input disappears, for example because a cable was pulled out */
  onLost: (() => void) | undefined

  /** Opens an input, or keeps it open. Every call needs a release(), also when it fails. */
  async acquire(input: AudioInput): Promise<void> {
    this.users++
    clearTimeout(this.closing)
    if (this.wanted !== input.id) {
      this.close()
      this.wanted = input.id
    }
    const opening = this.open ??= this.start(input)
    try {
      await opening
    } catch (e) {
      if (this.open === opening) this.close()
      throw e
    }
  }

  release(): void {
    this.users--
    clearTimeout(this.closing)
    if (this.users === 0) this.closing = setTimeout(() => this.close(), CLOSE_AFTER_MS)
  }

  private close(): void {
    void this.open?.then(({ stream, context }) => {
      stream.getTracks().forEach((t) => t.stop())
      void context.close()
    }, () => undefined)
    this.open = undefined
    this.wanted = undefined
    this.ready = undefined
  }

  private ready: Open | undefined

  private async stream(input: AudioInput): Promise<MediaStream> {
    const get = (id: string) => navigator.mediaDevices.getUserMedia({
      audio: { ...RAW, ...(id && id !== 'default' ? { deviceId: { exact: id } } : {}) },
    })
    try {
      return await get(input.id)
    } catch (e) {
      if (!(e instanceof DOMException) || !['OverconstrainedError', 'NotFoundError'].includes(e.name) || !input.id) throw e
      const same = (await audioInputs()).find((i) => i.label === input.label && i.id !== input.id)
      if (same) return get(same.id)
      throw new Error(`“${input.label}” is not connected. Connect it or choose another input.`, { cause: e })
    }
  }

  private async start(input: AudioInput): Promise<Open> {
    const stream = await this.stream(input)
    const context = new AudioContext({ latencyHint: 'interactive' })
    await context.resume()
    const source = context.createMediaStreamSource(stream)
    const delay = context.createDelay(LEAD_IN + 1)
    delay.delayTime.value = LEAD_IN
    const [now, before, pitch] = [context.createAnalyser(), context.createAnalyser(), context.createAnalyser()]
    pitch.fftSize = context.sampleRate > 50_000 ? 8192 : 4096
    now.fftSize = before.fftSize = 4096
    const out = context.createMediaStreamDestination()
    source.connect(now)
    source.connect(pitch)
    source.connect(delay)
    delay.connect(before)
    delay.connect(out)
    await flowing(now)
    const opened = { input, stream, context, delayed: out.stream, now, before, pitch }
    if (this.wanted === input.id) this.ready = opened
    stream.getAudioTracks()[0]!.onended = () => {
      if (this.ready !== opened) return
      this.close()
      this.onLost?.()
    }
    return opened
  }

  /** How loud the input is right now, from 0 to 1 */
  level(): number {
    return this.ready ? loudness(this.ready.now) : 0
  }

  /** The last moments of sound. Undefined if no input is open. */
  listen(): { samples: Float32Array; rate: number } | undefined {
    if (!this.ready) return undefined
    const { pitch, context } = this.ready
    const samples = new Float32Array(pitch.fftSize)
    pitch.getFloatTimeDomainData(samples)
    return { samples, rate: context.sampleRate }
  }

  /**
   * Hands over all the sound of the open input, piece by piece. `start` is the performance.now() at which a piece began.
   * Returns a function that ends it.
   */
  tap(onSound: (samples: Float32Array, rate: number, start: number) => void, onFail: (e: unknown) => void): () => void {
    const from = this.ready
    if (!from) return () => undefined
    const { context } = from
    let node: AudioWorkletNode | undefined
    let source: MediaStreamAudioSourceNode | undefined
    let ended = false
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
    context.audioWorklet.addModule(url).then(() => {
      if (ended || context.state === 'closed') return
      node = new AudioWorkletNode(context, 'tap', { numberOfOutputs: 0 })
      const offsets: number[] = []
      node.port.onmessage = ({ data }: MessageEvent<{ sound: Float32Array; end: number }>) => {
        const { sound, end } = data
        const rate = context.sampleRate
        // A piece can be handed over late but never early, so the earliest tells the time best.
        offsets.push(performance.now() - (end / rate) * 1000)
        if (offsets.length > CLOCK_PIECES) offsets.shift()
        onSound(sound, rate, Math.min(...offsets) + ((end - sound.length) / rate) * 1000)
      }
      source = context.createMediaStreamSource(from.stream)
      source.connect(node)
    }).catch((e: unknown) => { if (!ended) onFail(e) }).finally(() => URL.revokeObjectURL(url))
    return () => {
      ended = true
      if (node) node.port.onmessage = null
      source?.disconnect()
      node?.port.close()
    }
  }

  /** Notes that a time through begins, or began at an earlier performance.now(). Harmless when nothing is recorded. */
  mark(tempo: number, when = performance.now(), key?: number): void {
    this.marks = [...this.marks.slice(-999), { when, tempo, ...(key !== undefined && { key }) }]
  }

  /** Starts recording from LEAD_IN seconds ago. Undefined if no input is open. */
  begin(tempo: number): Capture | undefined {
    const from = this.ready
    if (!from) return undefined
    // Keeps the input open until this recording is done, even if its screen is left.
    this.users++
    clearTimeout(this.closing)
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t))
    const recorder = new MediaRecorder(from.delayed, { audioBitsPerSecond: 128_000, ...(mimeType ? { mimeType } : {}) })
    const parts: Blob[] = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    const stopped = new Promise((resolve) => { recorder.onstop = resolve })
    recorder.start()
    const started = performance.now()
    const seconds = () => (performance.now() - started) / 1000
    const silence = navigator.userAgent.includes('Macintosh') && mimeType?.startsWith('audio/mp4') ? MAC_AAC_SILENCE / from.context.sampleRate : 0
    const peaks: number[] = []
    const timer = setInterval(() => {
      const [index, value] = [Math.floor(seconds() * PEAKS_PER_SECOND), Math.round(loudness(from.before) * 1000) / 1000]
      // Fills in moments that a busy screen has skipped.
      while (peaks.length < index) peaks.push(value)
      peaks[index] = Math.max(peaks[index] ?? 0, value)
    }, 1000 / PEAKS_PER_SECOND)
    let result: Promise<Captured> | undefined
    const finish = async () => {
      await new Promise((resolve) => setTimeout(resolve, LEAD_IN * 1000 + 100))
      // It stops by itself if the input disappears.
      if (recorder.state !== 'inactive') recorder.stop()
      const length = seconds()
      clearInterval(timer)
      await stopped
      this.release()
      const marks = this.marks.map(({ when, ...m }) => ({ ...m, at: (when - started) / 1000 + LEAD_IN + silence }))
      return { blob: new Blob(parts, { type: recorder.mimeType }), seconds: length, marks: marksWithin(marks, length - LEAD_IN / 2, tempo), peaks }
    }
    return { finish: () => (result ??= finish()) }
  }
}
