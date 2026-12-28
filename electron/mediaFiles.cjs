const { dialog, ipcMain, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { Readable } = require('node:stream')

const AUDIO = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg',
}
const TAB = Object.fromEntries(['.gp', '.gp3', '.gp4', '.gp5', '.gpx', '.mxl', '.musicxml', '.xml'].map((t) => [t, 'application/octet-stream']))
const TYPES = { ...AUDIO, ...TAB }
const FILTERS = {
  any: { name: 'Audio and tabs', types: TYPES }, audio: { name: 'Audio', types: AUDIO }, tab: { name: 'Tabs', types: TAB },
}
const typeOf = (file) =>
  typeof file === 'string' && path.isAbsolute(file) ? TYPES[path.extname(file).toLowerCase()] : undefined

const isFile = async (file) => {
  if (!typeOf(file)) return false
  const stat = await fs.promises.stat(file).catch(() => undefined)
  return stat?.isFile() ?? false
}

/** Sends the part of the file that the player asks for, so that it can jump around in it. */
async function serveFile(request, file) {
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
  const isTab = path.extname(file).toLowerCase() in TAB
  const found = { path: file, type: isTab ? 'tab' : 'audio', title: '', artist: '', genre: '', bpm: null }
  // Tabs are read where they are shown.
  if (isTab) return found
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

function handleMediaFiles() {
  ipcMain.handle('files:pick', async (event, many, kind) => {
    const { name, types } = FILTERS[kind] ?? FILTERS.any
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      properties: many ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [{ name, extensions: Object.keys(types).map((t) => t.slice(1)) }],
    })
    const files = []
    for (const file of filePaths) if (typeOf(file)) files.push(await describe(file))
    return files
  })
  ipcMain.handle('files:exists', (_event, file) => isFile(file))
}

module.exports = { handleMediaFiles, serveFile }
