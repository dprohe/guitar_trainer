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
