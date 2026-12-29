const { app, Menu } = require('electron')

/** A Mac always shows a menu at the top of the screen, and Cmd+Q, Cmd+C and the like only work through it. */
function setMacMenu() {
  if (process.platform !== 'darwin') return
  // The name is spelled out because the app's own name, which also names the folder with the progress, is "guitar-trainer".
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Guitar Trainer',
      submenu: [
        { role: 'about', label: 'About Guitar Trainer' }, { type: 'separator' },
        { role: 'hide', label: 'Hide Guitar Trainer' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
        { role: 'quit', label: 'Quit Guitar Trainer' },
      ],
    },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]))
  app.setAboutPanelOptions({ applicationName: 'Guitar Trainer' })
}

module.exports = { setMacMenu }
