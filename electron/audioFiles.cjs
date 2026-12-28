const { dialog, ipcMain, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { Readable } = require('node:stream')

const TYPES = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
}
const typeOf = (file) =>
  typeof file === 'string' && path.isAbsolute(file) ? TYPES[path.extname(file).toLowerCase()] : undefined

const isFile = async (file) => {
  if (!typeOf(file)) return false
  const stat = await fs.promises.stat(file).catch(() => undefined)
  return stat?.isFile() ?? false
}

/** Sends the part of the file that the player asks for, so that it can jump around in it. */
async function serveAudio(request, file) {
  if (!(await isFile(file))) return new Response('Not found', { status: 404 })
  const { size } = await fs.promises.stat(file)
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
  const start = range ? Number(range[1]) : 0
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  const headers = { 'Content-Type': typeOf(file), 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' }
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: range ? 206 : 200, headers })
}

async function describe(file) {
  const found = { path: file, title: '', artist: '', genre: '', bpm: null }
  try {
    const { parseFile } = await import('music-metadata')
    const { common } = await parseFile(file, { skipCovers: true })
    found.title = common.title ?? ''
    found.artist = common.artist ?? ''
    found.genre = common.genres?.[0] ?? ''
    found.bpm = Math.round(common.bpm) || null
  } catch (error) {
    // Unreadable tags should not stop anyone from using the file.
    console.warn(`No tags read from ${file}:`, error)
  }
  return found
}

function handleAudioFiles() {
  ipcMain.handle('audio:pick', async (event, many) => {
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      properties: many ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [{ name: 'Audio', extensions: Object.keys(TYPES).map((t) => t.slice(1)) }],
    })
    const files = []
    for (const file of filePaths) if (typeOf(file)) files.push(await describe(file))
    return files
  })
  ipcMain.handle('audio:exists', (_event, file) => isFile(file))
}

module.exports = { handleAudioFiles, serveAudio }
