const { app, BrowserWindow, net, protocol } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const DIST = path.join(__dirname, '..', 'dist')
const DEV_URL = process.env.GUITAR_TRAINER_DEV_URL
const START_URL = DEV_URL || 'app://guitar-trainer/index.html'

// A real origin (unlike file://) gives saved progress a stable home.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function serveDist(request) {
  const { pathname } = new URL(request.url)
  const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)))
  if (!file.startsWith(DIST + path.sep)) return new Response('Not found', { status: 404 })
  return net.fetch(pathToFileURL(file).toString())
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
    webPreferences: { backgroundThrottling: false },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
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
    protocol.handle('app', serveDist)
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
}
