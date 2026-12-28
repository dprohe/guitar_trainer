/** Encrypts messages with the sync code. Only a device that knows the code can write or read one. */

const SALT = 16
const IV = 12
/** Makes each guess at the code slow. */
const ROUNDS = 600_000
type Sender = 'phone' | 'computer'

async function pipe(data: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(through)).arrayBuffer())
}

export class Secret {
  private readonly salt = crypto.getRandomValues(new Uint8Array(SALT))
  private readonly keys = new Map<string, Promise<CryptoKey>>()

  constructor(private readonly code: string) {}

  private key(salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
    const name = salt.join()
    const found = this.keys.get(name) ?? (async () => {
      const typed = await crypto.subtle.importKey('raw', new TextEncoder().encode(this.code), 'PBKDF2', false, ['deriveKey'])
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, typed,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    })()
    this.keys.set(name, found)
    return found
  }

  /** The sender is sealed in, so that a message cannot be sent back to where it came from. */
  async seal(message: unknown, sender: Sender): Promise<Uint8Array<ArrayBuffer>> {
    const iv = crypto.getRandomValues(new Uint8Array(IV))
    const plain = await pipe(new TextEncoder().encode(JSON.stringify(message)), new CompressionStream('gzip'))
    const sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(sender) }, await this.key(this.salt), plain)
    return new Uint8Array(await new Blob([this.salt, iv, sealed]).arrayBuffer())
  }

  /** Throws if the message was not sealed with the same code by this sender. */
  async open(bytes: Uint8Array<ArrayBuffer>, sender: Sender): Promise<unknown> {
    const key = await this.key(bytes.slice(0, SALT))
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(SALT, SALT + IV), additionalData: new TextEncoder().encode(sender) },
      key, bytes.slice(SALT + IV))
    return JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(plain), new DecompressionStream('gzip'))))
  }
}
