import type { ClickKind, DrumEvent, DrumKind, LoopPass, NoteEvent, SoundEvent } from '../core/events'
import { renderClick } from './click'
import { LoopScheduler, Scheduler, type PassInfo } from './scheduler'
import { DrumKit, USUAL_KIT, type DrumKitId } from './drumKits'
import { DRUM_GAIN, renderDrum } from './drums'
import { renderMuted } from './pluck'
import { renderBass, renderNote, type Tone } from './tones'

const TICK_MS = 100
/** Small delay so the first notes are never scheduled in the past */
const START_DELAY = 0.08
const FADE = 0.06
/** Leaves room for several notes at once; see TARGET_LOUDNESS in tones.ts */
const NOTE_GAIN = 0.93
const CLICK_GAIN: Record<ClickKind, number> = { accent: 0.5, beat: 0.35, sub: 0.15 }
/** These stop an open hi-hat, since it is the same one. */
const CLOSES_HAT: readonly DrumKind[] = ['hat', 'pedal', 'open']

type Sounding = Pick<NoteEvent, 'midi' | 'muted' | 'part'> | Pick<DrumEvent, 'drum'>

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
  private readonly left: GainNode
  private readonly clicks: GainNode
  private readonly bass: GainNode
  private readonly drums: GainNode
  private readonly active = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()
  private openHat: { gain: GainNode } | undefined
  private scheduler: Scheduler<SoundEvent> | undefined
  private looper: LoopScheduler<SoundEvent> | undefined
  private timer: ReturnType<typeof setInterval> | undefined
  private request = 0
  private tone: Tone = 'pluck'
  private kit: DrumKit
  /** The kit that was chosen last, which may still be loading */
  private chosenKit: DrumKit
  private readonly usedDrums = new Set<DrumKind>()

  constructor(private readonly context: AudioContext = new AudioContext()) {
    this.kit = this.chosenKit = new DrumKit(USUAL_KIT, context)
    const limiter = context.createDynamicsCompressor()
    this.master = context.createGain()
    this.master.connect(limiter).connect(context.destination)
    this.notes = context.createGain()
    this.notes.connect(this.master)
    this.left = context.createGain()
    this.left.connect(this.master)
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

  /** Takes effect at once, even in the middle of a pass. Notes can also be a volume. The left hand of a piano follows them unless it is given. */
  setAudible(parts: { notes: boolean | number; left?: boolean; clicks: boolean }): void {
    this.fadeTo(this.notes, Number(parts.notes))
    this.fadeTo(this.left, Number(parts.left ?? parts.notes))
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

  /** Can be changed while playing: the drums change as soon as the new ones are loaded. */
  async setDrumKit(id: DrumKitId): Promise<void> {
    if (id === this.chosenKit.id) return
    const kit = id === this.kit.id ? this.kit : new DrumKit(id, this.context)
    this.chosenKit = kit
    await kit.load(this.usedDrums)
    if (kit === this.chosenKit) this.kit = kit
  }

  get lateEvents(): number {
    return (this.scheduler?.late ?? 0) + (this.looper?.late ?? 0)
  }

  /** Returns null if stop() or another play() happened before sound started. */
  async play(events: readonly SoundEvent[], tempo: number): Promise<Playback | null> {
    if (!(await this.prepare(events.filter((e) => !('click' in e)) as Sounding[]))) return null
    this.setAudible({ notes: true, clicks: true })
    this.setBand({ bass: 1, drums: 1 })
    const secondsPerBeat = 60 / tempo
    const scheduler = new Scheduler<SoundEvent>(() => this.context.currentTime, (e, when) => this.sound(e, when, secondsPerBeat))
    this.scheduler = scheduler
    scheduler.start(events, tempo, this.context.currentTime + START_DELAY)
    this.timer = setInterval(() => {
      if (!scheduler.tick()) clearInterval(this.timer)
    }, TICK_MS)

    const heardAt = (beat: number) =>
      performance.now() + (START_DELAY + beat * secondsPerBeat + (this.context.outputLatency || 0)) * 1000
    return {
      lastOnset: heardAt(Math.max(0, ...events.map((e) => e.beat))),
      end: heardAt(Math.max(0, ...events.map((e) => e.beat + ('duration' in e ? e.duration : 0.5)))),
    }
  }

  /**
   * Repeats until stopped, asking `plan` for each pass shortly before it begins.
   * If `plan` returns null, the current pass is the last and `onEnd` follows it.
   * `notes` lists every note that may occur, so all sounds are ready in advance.
   */
  async loop(plan: () => LoopPass | null, notes: readonly Sounding[], onEnd?: () => void): Promise<boolean> {
    if (!(await this.prepare(notes))) return false
    const looper = new LoopScheduler<SoundEvent>(() => this.context.currentTime, (e, when, secondsPerBeat) => this.sound(e, when, secondsPerBeat), plan)
    this.looper = looper
    looper.start(this.context.currentTime + START_DELAY)
    this.timer = setInterval(() => {
      if (looper.tick()) return
      this.stop()
      onEnd?.()
    }, TICK_MS)
    return true
  }

  /** Plays a drum at once, over anything else. It is heard even when the drums of a pattern are off. */
  hit(drum: DrumKind, gain = 1): void {
    if (this.context.state !== 'running') void this.context.resume()
    this.drum({ drum, gain }, this.context.currentTime, this.master)
  }

  /** Plays a piano key at once, over anything else, until the returned function is called */
  press(midi: number, gain = 1): () => void {
    if (this.context.state !== 'running') void this.context.resume()
    const now = this.context.currentTime
    const { source, gain: level } = this.start(this.pianoBuffer(midi), NOTE_GAIN * gain, now, this.master)
    return () => {
      level.gain.setTargetAtTime(0, this.context.currentTime, FADE / 2)
      source.stop(this.context.currentTime + FADE * 4)
    }
  }

  private pianoBuffer(midi: number): AudioBuffer {
    // Whole notes are held for longer than a string rings.
    return this.buffer(`piano/${midi}`, (rate) => renderNote('piano', midi, rate, 5))
  }

  /** Makes sounds in advance, so that the first stroke is not late */
  async prepareDrums(kinds: readonly DrumKind[]): Promise<void> {
    for (const kind of kinds) this.usedDrums.add(kind)
    await Promise.all([this.kit.load(kinds), this.chosenKit.load(kinds)])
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
    this.openHat = undefined
  }

  private async prepare(notes: readonly Sounding[]): Promise<boolean> {
    this.stop()
    const request = this.request
    if (this.context.state !== 'running') await this.context.resume()
    const drums = notes.flatMap((n) => ('drum' in n ? n.drum : []))
    if (drums.length > 0) await this.prepareDrums(drums)
    if (request !== this.request) return false
    for (const n of notes) if (!('drum' in n)) this.noteBuffer(n)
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

  private sound(e: SoundEvent, when: number, secondsPerBeat: number): void {
    if ('click' in e) this.click(e.click, when, e.countIn ? this.master : this.clicks)
    else if ('drum' in e) this.drum(e, when)
    else this.pluck(e, when, secondsPerBeat)
  }

  private drumSound(drum: DrumKind, gain: number): { buffer: AudioBuffer; level: number } {
    return this.kit.pick(drum, gain) ?? { buffer: this.buffer(`drum/${drum}`, (rate) => renderDrum(drum, rate)), level: 1 }
  }

  private noteBuffer({ midi, muted, part }: Pick<NoteEvent, 'midi' | 'muted' | 'part'>): AudioBuffer {
    if (part === 'bass') return this.buffer(`bass/${midi}`, (rate) => renderBass(midi, rate))
    if (muted) return this.buffer(`muted/${midi}`, (rate) => renderMuted(midi, rate))
    if (this.tone === 'piano') return this.pianoBuffer(midi)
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

  private drum({ drum, gain }: Omit<DrumEvent, 'beat'>, when: number, output: AudioNode = this.drums): void {
    if (CLOSES_HAT.includes(drum)) {
      this.openHat?.gain.gain.setTargetAtTime(0, when, 0.012)
      this.openHat = undefined
    }
    const { buffer, level } = this.drumSound(drum, gain)
    const voice = this.start(buffer, DRUM_GAIN[drum] * gain * level, when, output)
    if (drum === 'open') this.openHat = voice
  }

  private pluck(event: NoteEvent, when: number, secondsPerBeat: number): void {
    const { source, gain } = this.start(
      this.noteBuffer(event), NOTE_GAIN * (event.gain ?? 1), when, event.part === 'bass' ? this.bass : event.part === 'left' ? this.left : this.notes)
    const end = when + event.duration * secondsPerBeat
    gain.gain.setTargetAtTime(0, end, FADE / 3)
    source.stop(end + FADE * 3)
  }
}
