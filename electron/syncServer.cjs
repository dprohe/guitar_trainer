const { ipcMain } = require('electron')
const dgram = require('node:dgram')
const net = require('node:net')
const os = require('node:os')

// The phone app uses the same number. Tests that run at the same time each need their own.
const PORT = Number(process.env.GUITAR_TRAINER_SYNC_PORT) || 41739
const MAX_BYTES = 64 * 1024 * 1024
/** Tests only listen to this computer, which also keeps Windows from asking about the firewall. */
const ONLY_HOST = process.env.GUITAR_TRAINER_SYNC_HOST

const isHome = (address) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)

/** The address Windows would use to reach other networks. Nothing is sent to find out. */
function mainAddress() {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4')
    const done = (address) => { socket.close(); resolve(address) }
    socket.once('error', () => done(undefined))
    socket.connect(9, '192.0.2.1', () => done(socket.address().address))
  })
}

async function homeAddresses() {
  if (ONLY_HOST) return [ONLY_HOST]
  const all = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i.family === 'IPv4' && !i.internal && isHome(i.address)).map((i) => i.address)
  const main = await mainAddress()
  return [...new Set([...all.filter((a) => a === main), ...all])]
}

/** One message and one answer per connection, each with its length in four bytes in front. */
function talk(socket, answer) {
  const parts = []
  let size = 0
  let wanted
  socket.setTimeout(30_000, () => socket.destroy())
  socket.on('error', () => socket.destroy())
  socket.on('data', (part) => {
    if (wanted === -1) return
    parts.push(part)
    size += part.length
    if (wanted === undefined && size >= 4) {
      wanted = Buffer.concat(parts).readUInt32BE(0)
      if (wanted > MAX_BYTES) return void socket.destroy()
    }
    if (wanted === undefined || size < wanted + 4) return
    const message = Buffer.concat(parts).subarray(4, wanted + 4)
    wanted = -1
    // Large histories may take a while to combine.
    socket.setTimeout(120_000)
    answer(message).then((reply) => {
      const length = Buffer.alloc(4)
      length.writeUInt32BE(reply?.length ?? 0)
      // In one piece: Electron may take its time over anything sent after the first write.
      socket.end(Buffer.concat([length, reply ?? Buffer.alloc(0)]))
    }, () => socket.destroy())
  })
}

let server
let messages = 0

function stop() {
  // Answers on their way out are still sent.
  server?.close()
  server = undefined
}

function handleSync() {
  ipcMain.handle('sync:start', async ({ sender }) => {
    stop()
    const answer = (message) => new Promise((resolve, reject) => {
      if (sender.isDestroyed()) return reject(new Error('The window is closed'))
      const id = ++messages
      ipcMain.once(`sync:reply:${id}`, (_event, reply) => resolve(reply))
      sender.send('sync:message', id, new Uint8Array(message))
    })
    const started = net.createServer((socket) => talk(socket, answer))
    started.maxConnections = 4
    await new Promise((resolve, reject) => {
      started.once('error', reject)
      started.listen(PORT, ONLY_HOST ?? '0.0.0.0', resolve)
    })
    server = started
    // A page that reloads can no longer answer.
    sender.off('did-start-loading', stop)
    sender.on('did-start-loading', stop)
    return homeAddresses()
  })
  ipcMain.handle('sync:stop', stop)
}

module.exports = { handleSync }
