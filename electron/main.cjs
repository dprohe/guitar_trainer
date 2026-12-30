const { app, BrowserWindow, ipcMain, net, protocol, session, shell, systemPreferences } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { handleMediaFiles, serveFile } = require('./mediaFiles.cjs')
const { setMacMenu } = require('./menu.cjs')
const { handleSync } = require('./syncServer.cjs')

const DIST = path.join(__dirname, '..', 'dist')
const DEV_URL = process.env.GUITAR_TRAINER_DEV_URL
const START_URL = DEV_URL || 'app://guitar-trainer/index.html'

// A real origin (unlike file://) gives saved progress a stable home.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

function serveDist(request) {
  const { pathname, searchParams } = new URL(request.url)
  if (pathname === '/file') return serveFile(request, searchParams.get('path'))
  const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)))
  if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 })
  return net.fetch(pathToFileURL(file).toString())
}

// YouTube refuses to play videos for apps that do not say who they are (error 153).
// Its rules ask for the app's id in the form of a web address. Nothing personal is sent.
const APP_IDENTITY = 'https://com.guitartrainer.desktop/'

function identifyToYouTube() {
  const urls = ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*']
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls }, ({ requestHeaders }, callback) => {
    callback({ requestHeaders: { ...requestHeaders, Referer: requestHeaders.Referer || APP_IDENTITY } })
  })
}

/** Only the app itself may listen to a microphone or a drum kit, not the video player inside it. */
// Even for plain MIDI, Electron asks for midiSysex.
const PRIVATE = ['media', 'midi', 'midiSysex']
function limitPermissions() {
  const own = new URL(START_URL)
  const fromApp = (url) => { try { return new URL(url).host === own.host } catch { return false } }
  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer, details) => {
    if (!PRIVATE.includes(permission)) return answer(true)
    if (permission !== 'media') return answer(fromApp(details.requestingUrl))
    if (!fromApp(details.requestingUrl) || details.mediaTypes?.includes('video')) return answer(false)
    if (process.platform !== 'darwin') return answer(true)
    // A Mac asks the user once. Without this, a refused microphone would only record silence.
    systemPreferences.askForMediaAccess('microphone').then(answer, () => answer(false))
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => !PRIVATE.includes(permission) || fromApp(origin))
}

function openOutside({ url }) {
  // Links on the About screen, and the video player's own, such as "Watch on YouTube", open in the normal browser.
  if (/^https:\/\/((www\.)?youtube\.com|github\.com\/dprohe\/guitar_trainer|dprohe\.github\.io|alphatab\.net)(\/|$)/.test(url)) void shell.openExternal(url)
  return { action: 'deny' }
}

/** Links that the user added to songs. Only the app itself can ask for this, and only for web pages. */
function handleLinks() {
  ipcMain.handle('link:open', async (_event, link) => {
    const url = new URL(link)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Not a web page')
    await shell.openExternal(url.href)
  })
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    title: 'Guitar Trainer',
    autoHideMenuBar: true,
    // Keeps note scheduling running at full rate while minimised.
    webPreferences: { backgroundThrottling: false, preload: path.join(__dirname, 'preload.cjs') },
  })
  window.webContents.setWindowOpenHandler(openOutside)
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.loadURL(START_URL)
}

// Two copies would compete for the same saved data.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(() => {
    setMacMenu()
    protocol.handle('app', serveDist)
    identifyToYouTube()
    limitPermissions()
    handleMediaFiles()
    handleSync()
    handleLinks()
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
}
