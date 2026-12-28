import { makeSnapshot, readSnapshot, type Tables } from '../core/sync/merge'
import { Secret } from '../core/sync/secret'
import type { Received, Repository } from './repository'

type Bytes = Uint8Array<ArrayBuffer>
/** The phone first asks for everything the computer has, then sends its own. */
type Request = { type: 'hello' } | { type: 'progress'; snapshot: unknown }
type Reply = { snapshot: unknown } | { done: true } | { error: string }

/** Wrong codes allowed before the computer stops listening */
export const MAX_GUESSES = 5

/** Answers the phone's messages. A null answer means that the message was not sealed with this code. */
export function answerPhone(repository: Repository, code: string, on: {
  received: (news: Received) => void
  tooManyGuesses: () => void
}): (bytes: Bytes) => Promise<Bytes | null> {
  const secret = new Secret(code)
  let guesses = 0
  let locked = false
  return async (bytes) => {
    if (guesses >= MAX_GUESSES) return null
    let request: Request
    // Counted before checking, so that many guesses at once do not get around the limit.
    guesses++
    try {
      request = await secret.open(bytes, 'phone') as Request
      guesses--
    } catch {
      if (guesses >= MAX_GUESSES && !locked) {
        locked = true
        on.tooManyGuesses()
      }
      return null
    }
    let reply: Reply
    try {
      if (request.type === 'hello') {
        reply = { snapshot: makeSnapshot(await repository.allTables(), Date.now()) }
      } else {
        const news = await repository.receive(readSnapshot(request.snapshot).tables)
        reply = { done: true }
        on.received(news)
      }
    } catch (e) {
      reply = { error: e instanceof Error ? e.message : String(e) }
    }
    return secret.seal(reply, 'computer')
  }
}

/** Sends bytes to the computer and returns its answer, which is empty if it did not accept them. */
export type Post = (bytes: Bytes) => Promise<Bytes>

export class ComputerLink {
  private readonly secret: Secret
  constructor(code: string, private readonly post: Post) {
    this.secret = new Secret(code)
  }

  private async ask(request: Request): Promise<Reply> {
    const answer = await this.post(await this.secret.seal(request, 'phone'))
    if (answer.length === 0) throw new Error('The computer did not accept this code. Check it, or get a new one.')
    const reply = await this.secret.open(answer, 'computer') as Reply
    if ('error' in reply) throw new Error(`The computer reported a problem: ${reply.error}`)
    return reply
  }

  async tables(): Promise<Tables> {
    const reply = await this.ask({ type: 'hello' })
    return readSnapshot('snapshot' in reply ? reply.snapshot : null).tables
  }

  async send(tables: Tables): Promise<void> {
    await this.ask({ type: 'progress', snapshot: makeSnapshot(tables, Date.now()) })
  }
}
