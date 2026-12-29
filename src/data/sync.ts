import { fromBase64, toBase64 } from '../core/sync/base64'
import { makeSnapshot, readSnapshot, type Tables } from '../core/sync/merge'
import { Secret } from '../core/sync/secret'
import type { Received, Repository } from './repository'
import { listFiles, readPiece, writePiece, type FileList, type FileStore } from './songFiles'

type Bytes = Uint8Array<ArrayBuffer>
/**
 * The phone first asks for everything the computer has, then sends its own. If it says that there is more, song files
 * may follow in pieces, in either direction, until it says goodbye.
 */
type Request = { type: 'hello' } | { type: 'progress'; snapshot: unknown; more?: boolean }
  | { type: 'files' } | { type: 'read'; id: string; from: number }
  | { type: 'write'; id: string; from: number; size: number; data: string } | { type: 'bye'; copied: number }
/** `files` in the first answer means that this version can copy song files. */
type Reply = { snapshot: unknown; files?: true } | { done: true } | { list: FileList } | { data: string } | { error: string }

/** Wrong codes allowed before the computer stops listening */
export const MAX_GUESSES = 5

/** Answers the phone's messages. A null answer means that the message was not sealed with this code. */
export function answerPhone(repository: Repository, code: string, on: {
  /** With `more`, song files may follow. */
  received: (news: Received, more: boolean) => void
  tooManyGuesses: () => void
  /** A song file is on its way, in either direction */
  copying?: (fileId: string) => void
  finished?: (copied: number) => void
}, store?: FileStore): (bytes: Bytes) => Promise<Bytes | null> {
  const secret = new Secret(code)
  let guesses = 0
  let locked = false
  /** Files are only for a phone that has just synced. */
  let synced = false
  /** A code is good for one sync. */
  let used = false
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
      if (used && (request.type === 'hello' || request.type === 'progress')) throw new Error('This code was already used. Get a new one.')
      if (request.type === 'hello') {
        reply = { snapshot: makeSnapshot(await repository.allTables(), Date.now()), ...(store && { files: true }) }
      } else if (request.type === 'progress') {
        const news = await repository.receive(readSnapshot(request.snapshot).tables)
        reply = { done: true }
        used = true
        synced = store !== undefined && request.more === true
        on.received(news, synced)
      } else if (!store || !synced) {
        throw new Error('Sync first.')
      } else if (request.type === 'files') {
        reply = { list: await listFiles(repository, store) }
      } else if (request.type === 'read') {
        on.copying?.(request.id)
        reply = { data: toBase64(await readPiece(repository, store, request.id, request.from)) }
      } else if (request.type === 'write') {
        on.copying?.(request.id)
        const { id, from, size, data } = request
        await writePiece(repository, store, { id, from, size, data: fromBase64(data) })
        reply = { done: true }
      } else {
        reply = { done: true }
        synced = false
        on.finished?.(request.copied)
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
  /** Whether the computer can copy song files, known once it has sent its tables */
  canCopy = false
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
    this.canCopy = 'files' in reply
    return readSnapshot('snapshot' in reply ? reply.snapshot : null).tables
  }

  async send(tables: Tables): Promise<void> {
    await this.ask({ type: 'progress', snapshot: makeSnapshot(tables, Date.now()), more: this.canCopy })
  }

  async files(): Promise<FileList> {
    const reply = await this.ask({ type: 'files' })
    if (!('list' in reply)) throw new Error('The computer sent an unexpected answer.')
    return reply.list
  }

  async readPiece(id: string, from: number): Promise<Bytes> {
    const reply = await this.ask({ type: 'read', id, from })
    if (!('data' in reply)) throw new Error('The computer sent an unexpected answer.')
    return fromBase64(reply.data)
  }

  async writePiece({ data, ...piece }: { id: string; from: number; size: number; data: Bytes }): Promise<void> {
    await this.ask({ type: 'write', ...piece, data: toBase64(data) })
  }

  /** The computer listens until it hears this. */
  async bye(copied: number): Promise<void> {
    await this.ask({ type: 'bye', copied })
  }
}
