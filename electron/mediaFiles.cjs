const { app, dialog, ipcMain, BrowserWindow } = require('electron')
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

async function readPart(file, from, length) {
  if (!(await isFile(file))) throw new Error('This file is no longer there.')
  const handle = await fs.promises.open(file)
  try {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(length), 0, length, from)
    return new Uint8Array(buffer.subarray(0, bytesRead))
  } finally {
    await handle.close()
  }
}

/** Copies a finished file into Music, under another name if there is one with this name already. */
async function place(from, name) {
  const folder = path.join(app.getPath('music'), 'Guitar Trainer')
  await fs.promises.mkdir(folder, { recursive: true })
  // The name comes from another device, so it may not lead anywhere else or hold anything Windows cannot store.
  const { name: stem, ext } = path.parse(path.win32.basename(name).replace(/[<>:"|?*\x00-\x1f]/g, '_'))
  for (let n = 1; ; n++) {
    const file = path.join(folder, `${stem}${n > 1 ? ` (${n})` : ''}${ext}`)
    if (!typeOf(file)) throw new Error('This is not an audio or tab file.')
    try {
      await fs.promises.copyFile(from, file, fs.constants.COPYFILE_EXCL)
      return file
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
}

/** Collects the pieces of a file from the phone. Returns its path once it is complete, or null. */
async function writePart({ id, name, from, size, data }) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Unexpected file')
  const part = path.join(app.getPath('temp'), `guitar-trainer-${id}.part`)
  const before = from === 0 ? 0 : (await fs.promises.stat(part)).size
  if (before !== from || from + data.length > size) throw new Error('A piece of the file is missing.')
  await fs.promises.writeFile(part, data, { flag: from === 0 ? 'w' : 'a' })
  if (from + data.length < size) return null
  try {
    return await place(part, name)
  } finally {
    await fs.promises.rm(part, { force: true })
  }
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
  ipcMain.handle('files:size', async (_event, file) => ((await isFile(file)) ? (await fs.promises.stat(file)).size : null))
  ipcMain.handle('files:read', (_event, file, from, length) => readPart(file, from, length))
  ipcMain.handle('files:write', (_event, piece) => writePart(piece))
}

module.exports = { handleMediaFiles, serveFile }
