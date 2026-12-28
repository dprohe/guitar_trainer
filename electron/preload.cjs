const { contextBridge, ipcRenderer } = require('electron')

// The only things the screens can ask of Windows.
contextBridge.exposeInMainWorld('desktop', {
  pickFiles: (many, type) => ipcRenderer.invoke('files:pick', many, type),
  fileExists: (file) => ipcRenderer.invoke('files:exists', file),
})
