const { contextBridge, ipcRenderer } = require('electron')

// The only things the screens can ask of the computer.
contextBridge.exposeInMainWorld('desktop', {
  isMac: process.platform === 'darwin',
  openLink: (url) => ipcRenderer.invoke('link:open', url),
  pickFiles: (many, type) => ipcRenderer.invoke('files:pick', many, type),
  fileExists: (file) => ipcRenderer.invoke('files:exists', file),
  fileSize: (file) => ipcRenderer.invoke('files:size', file),
  readFile: (file, from, length) => ipcRenderer.invoke('files:read', file, from, length),
  writeFile: (piece) => ipcRenderer.invoke('files:write', piece),
  /** Listens for the phone until stopped. `answer` gets each message and returns the reply, or null to refuse it. */
  startSync: (answer) => {
    ipcRenderer.removeAllListeners('sync:message')
    ipcRenderer.on('sync:message', async (_event, id, bytes) => {
      ipcRenderer.send(`sync:reply:${id}`, await answer(bytes).catch(() => null))
    })
    return ipcRenderer.invoke('sync:start')
  },
  stopSync: () => ipcRenderer.invoke('sync:stop'),
})
