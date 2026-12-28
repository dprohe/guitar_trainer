const { contextBridge, ipcRenderer } = require('electron')

// The only things the screens can ask of Windows.
contextBridge.exposeInMainWorld('desktop', {
  pickFiles: (many, type) => ipcRenderer.invoke('files:pick', many, type),
  fileExists: (file) => ipcRenderer.invoke('files:exists', file),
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
