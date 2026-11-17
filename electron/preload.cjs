const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('gurushakeDesktop', {
  isDesktop: true,
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('desktop:toggle-fullscreen'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('desktop:toggle-always-on-top'),
  getWindowState: () => ipcRenderer.invoke('desktop:get-window-state'),
  quitApp: () => ipcRenderer.invoke('desktop:quit'),
  onWindowStateChange: (callback) => {
    const listener = (_event, state) => callback(state)
    ipcRenderer.on('desktop:window-state', listener)
    return () => {
      ipcRenderer.removeListener('desktop:window-state', listener)
    }
  }
})
