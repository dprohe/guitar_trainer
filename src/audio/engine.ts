import type { ClickKind, DrumEvent, DrumKind, LoopPass, NoteEvent, SoundEvent } from '../core/events'
import { renderClick } from './click'
import { LoopScheduler, Scheduler, type PassInfo } from './scheduler'
import { renderDrum } from './drums'
import { renderMuted } from './pluck'
import { renderBass, renderNote, type Tone } from './tones'

const TICK_MS = 100
/** Small delay so the first notes are never scheduled in the past */
const START_DELAY = 0.08
const FADE = 0.06
/** Leaves room for several notes at once; see TARGET_LOUDNESS in tones.ts */
const NOTE_GAIN = 0.93
const CLICK_GAIN: Record<ClickKind, number> = { accent: 0.5, beat: 0.35, sub: 0.15 }
const DRUM_GAIN: Record<DrumKind, number> = { kick: 0.6, snare: 0.32, hat: 0.1, rim: 0.22 }

type Sounding = Pick<NoteEvent, 'midi' | 'muted' | 'part'>

export interface Playback {
  /** performance.now() time at which the last note is heard */
  lastOnset: number
  /** performance.now() time at which the last note has finished */
  end: number
}

export class AudioEngine {
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly master: GainNode
  private readonly notes: GainNode
  private readonly clicks: GainNode
  private readonly bass: GainNode
  private readonly drums: GainNode
  private readonly active = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  private scheduler: Scheduler<NoteEvent> | undefined
  private looper: LoopScheduler<SoundEvent> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private request = 0
  private tone: Tone = 'pluck'

  constructor(private readonly context: AudioContext = new AudioContext()) {
    const limiter = context.createDynamicsCompressor()
    this.master = context.createGain()
    this.master.connect(limiter).connect(context.destination)
    this.notes = context.createGain()
    this.notes.connect(this.master)
    this.clicks = context.createGain()
    this.clicks.connect(this.master)
    this.bass = context.createGain()
    this.bass.connect(this.master)
    this.drums = context.createGain()
    this.drums.connect(this.master)
  }

  setVolume(volume: number): void {
    this.fadeTo(this.master, volume)
  }

  /** Takes effect at once, even in the middle of a pass. Notes can also be a volume. */
  setAudible(parts: { notes: boolean | number; clicks: boolean }): void {
    this.fadeTo(this.notes, Number(parts.notes))
    this.fadeTo(this.clicks, parts.clicks ? 1 : 0)
  }

  /** Volumes of the other instruments in a backing track */
  setBand(parts: { bass: number; drums: number }): void {
    this.fadeTo(this.bass, parts.bass)
    this.fadeTo(this.drums, parts.drums)
  }

  /** Applies from the next play(); anything sounding now is stopped. */
  setTone(tone: Tone): void {
    if (tone === this.tone) return
    this.stop()
    this.tone = tone
  }

  get lateEvents(): number {
    return (this.scheduler?.late ?? 0) + (this.looper?.late ?? 0)
  }

  /** Returns null if stop() or another play() happened before sound started. */
  async play(events: readonly NoteEvent[], tempo: number): Promise<Playback | null> {
    if (!(await this.prepare(events))) return null
    this.setAudible({ notes: true, clicks: true })
    const secondsPerBeat = 60 / tempo
    const scheduler = new Scheduler<NoteEvent>(
      () => this.context.currentTime, (e, when) => this.pluck(e, when, secondsPerBeat))
    this.scheduler = scheduler
    scheduler.start(events, tempo, this.context.currentTime + START_DELAY)
    this.timer = setInterval(() => {
      if (!scheduler.tick()) clearInterval(this.timer)
    }, TICK_MS)

    const heardAt = (beat: number) =>
      performance.now() + (START_DELAY + beat * secondsPerBeat + (this.context.outputLatency || 0)) * 1000
    return {
      lastOnset: heardAt(Math.max(0, ...events.map((e) => e.beat))),
      end: heardAt(Math.max(0, ...events.map((e) => e.beat + e.duration))),
    }
  }

  /**
   * Repeats until stopped, asking `plan` for each pass shortly before it begins.
   * If `plan` returns null, the current pass is the last and `onEnd` follows it.
   * `notes` lists every note that may occur, so all sounds are ready in advance.
   */
  async loop(plan: () => LoopPass | null, notes: readonly Sounding[], onEnd?: () => void): Promise<boolean> {
    if (!(await this.prepare(notes))) return false
    const looper = new LoopScheduler<SoundEvent>(() => this.context.currentTime, (e, when, secondsPerBeat) => {
      if ('click' in e) this.click(e.click, when, e.countIn ? this.master : this.clicks)
      else if ('drum' in e) this.drum(e, when)
      else this.pluck(e, when, secondsPerBeat)
    }, plan)
    this.looper = looper
    looper.start(this.context.currentTime + START_DELAY)
    this.timer = setInterval(() => {
      if (looper.tick()) return
      this.stop()
      onEnd?.()
    }, TICK_MS)
    return true
  }

  /** What is being heard right now in a loop. */
  position(): PassInfo | null {
    return this.looper?.at(this.context.currentTime - (this.context.outputLatency || 0)) ?? null
  }

  stop(): void {
    this.request++
    clearInterval(this.timer)
    this.scheduler = undefined
    this.looper = undefined
    const now = this.context.currentTime
    for (const { source, gain } of this.active) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0, now, 0.01)
      source.stop(now + FADE)
    }
    this.active.clear()
  }

  private async prepare(notes: readonly Sounding[]): Promise<boolean> {
    this.stop()
    const request = this.request
    if (this.context.state !== 'running') await this.context.resume()
    if (request !== this.request) return false
    for (const n of notes) this.noteBuffer(n)
    return true
  }

  private fadeTo(node: GainNode, value: number): void {
    node.gain.setTargetAtTime(value, this.context.currentTime, 0.01)
  }

  private buffer(key: string, render: (rate: number) => Float32Array<ArrayBuffer>): AudioBuffer {
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const samples = render(this.context.sampleRate)
      buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate)
      buffer.copyToChannel(samples, 0)
      this.buffers.set(key, buffer)
    }
    return buffer
  }

  private noteBuffer({ midi, muted, part }: Sounding): AudioBuffer {
    if (part === 'bass') return this.buffer(`bass/${midi}`, (rate) => renderBass(midi, rate))
    if (muted) return this.buffer(`muted/${midi}`, (rate) => renderMuted(midi, rate))
    return this.buffer(`${this.tone}/${midi}`, (rate) => renderNote(this.tone, midi, rate))
  }

  private start(buffer: AudioBuffer, level: number, when: number, output: AudioNode) {
    const source = this.context.createBufferSource()
    const gain = this.context.createGain()
    source.buffer = buffer
    source.connect(gain).connect(output)
    gain.gain.setValueAtTime(level, when)
    source.start(when)
    const voice = { source, gain }
    this.active.add(voice)
    source.onended = () => this.active.delete(voice)
    return voice
  }

  private click(kind: ClickKind, when: number, output: AudioNode): void {
    const buffer = this.buffer(`click/${kind}`, (rate) => renderClick(kind === 'accent' ? 1600 : 1050, rate))
    this.start(buffer, CLICK_GAIN[kind], when, output)
  }

  private drum({ drum, gain }: DrumEvent, when: number): void {
    this.start(this.buffer(`drum/${drum}`, (rate) => renderDrum(drum, rate)), DRUM_GAIN[drum] * gain, when, this.drums)
  }

  private pluck(event: NoteEvent, when: number, secondsPerBeat: number): void {
    const { source, gain } = this.start(
      this.noteBuffer(event), NOTE_GAIN * (event.gain ?? 1), when, event.part === 'bass' ? this.bass : this.notes)
    const end = when + event.duration * secondsPerBeat
    gain.gain.setTargetAtTime(0, end, FADE / 3)
    source.stop(end + FADE * 3)
  }
}
