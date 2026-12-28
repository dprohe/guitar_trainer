const { contextBridge, ipcRenderer } = require('electron')

// The only things the screens can ask of Windows.
contextBridge.exposeInMainWorld('desktop', {
  pickAudio: (many) => ipcRenderer.invoke('audio:pick', many),
  fileExists: (file) => ipcRenderer.invoke('audio:exists', file),
})
