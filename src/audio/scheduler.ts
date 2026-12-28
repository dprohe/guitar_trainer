export interface Timed {
  beat: number
}

/**
 * Hands events to the audio system ahead of time. Each event's time is computed
 * from the start time, never from the previous event, so errors cannot build up.
 * UI stalls shorter than `lookahead` seconds have no effect on what is heard.
 */
export class Scheduler<T extends Timed> {
  private events: readonly T[] = []
  private next = 0
  private startTime = 0
  private secondsPerBeat = 0.5
  /** Events handed over after they were due; should stay 0 */
  late = 0

  constructor(
    private readonly now: () => number,
    private readonly trigger: (event: T, when: number) => void,
    readonly lookahead = 1,
  ) {}

  start(events: readonly T[], tempo: number, startTime: number): void {
    if (!(tempo > 0)) throw new Error('Tempo must be positive')
    this.events = [...events].sort((a, b) => a.beat - b.beat)
    this.secondsPerBeat = 60 / tempo
    this.startTime = startTime
    this.next = 0
    this.late = 0
    this.tick()
  }

  /** Call regularly. Returns false once every event has been handed over. */
  tick(): boolean {
    const horizon = this.now() + this.lookahead
    for (;;) {
      const event = this.events[this.next]
      if (!event) return false
      const when = this.startTime + event.beat * this.secondsPerBeat
      if (when > horizon) return true
      if (when < this.now()) this.late++
      this.trigger(event, when)
      this.next++
    }
  }

  stop(): void {
    this.events = []
    this.next = 0
  }
}

export interface PassInfo {
  /** 1 for the first pass */
  number: number
  beat: number
  lead: number
  tempo: number
}

interface ActivePass<T> {
  number: number
  events: readonly T[]
  start: number
  end: number
  secondsPerBeat: number
  lead: number
  tempo: number
}

export interface PassPlan<T> {
  events: readonly T[]
  beats: number
  lead: number
  tempo: number
}

/**
 * Plays passes back to back without a gap. The next pass is requested `lookahead`
 * seconds before it starts, which is the last moment its tempo can still change.
 */
export class LoopScheduler<T extends Timed> {
  private passes: ActivePass<T>[] = []
  private next = 0
  private count = 0
  private ending = false
  late = 0

  constructor(
    private readonly now: () => number,
    private readonly trigger: (event: T, when: number, secondsPerBeat: number) => void,
    /** Returns null to end after the current pass */
    private readonly plan: () => PassPlan<T> | null,
    readonly lookahead = 1,
  ) {}

  start(startTime: number): void {
    this.passes = []
    this.count = 0
    this.late = 0
    this.ending = false
    this.add(startTime)
    this.tick()
  }

  /** Call regularly. Returns false once the last pass is over. */
  tick(): boolean {
    const horizon = this.now() + this.lookahead
    for (;;) {
      const pass = this.passes.at(-1)
      if (!pass) return false
      const event = pass.events[this.next]
      if (event) {
        const when = pass.start + event.beat * pass.secondsPerBeat
        if (when > horizon) return true
        if (when < this.now()) this.late++
        this.trigger(event, when, pass.secondsPerBeat)
        this.next++
      } else {
        if (this.ending) return this.now() < pass.end
        if (pass.end > horizon) return true
        this.add(pass.end)
      }
    }
  }

  /** What is being heard at a given time, or null before the start. */
  at(time: number): PassInfo | null {
    const pass = this.passes.findLast((p) => p.start <= time)
    if (!pass) return null
    return {
      number: pass.number, beat: (time - pass.start) / pass.secondsPerBeat, lead: pass.lead, tempo: pass.tempo,
    }
  }

  private add(start: number): void {
    const plan = this.plan()
    if (!plan) {
      this.ending = true
      return
    }
    const { events, beats, lead, tempo } = plan
    if (!(tempo > 0 && beats > 0)) throw new Error('A pass needs a tempo and a length')
    const secondsPerBeat = 60 / tempo
    this.next = 0
    // Several short passes can fit in the look-ahead, so keep all that may still be heard.
    const recent = this.passes.filter((p) => p.end > this.now() - 1)
    this.passes = [...recent, {
      number: ++this.count, events: [...events].sort((a, b) => a.beat - b.beat),
      start, end: start + beats * secondsPerBeat, secondsPerBeat, lead, tempo,
    }]
  }
}
