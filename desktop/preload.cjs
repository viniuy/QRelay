// The only doors from the web app into the computer. Writes stay inside
// Documents\QRelay; the main process re-checks every path it is handed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qrelayDesktop', {
  saveReceived(name, bytes, sub) {
    const r = ipcRenderer.sendSync('qrelay:save', String(name), bytes, String(sub));
    if (!r.ok) throw new Error(r.error);
    return { path: r.path, name: r.name };
  },
  exists: (p) => ipcRenderer.sendSync('qrelay:exists', String(p)),
  open: (p) => ipcRenderer.invoke('qrelay:open', String(p)),
  reveal: (p) => ipcRenderer.invoke('qrelay:reveal', String(p)),
  saveAs: (name, bytes) => ipcRenderer.invoke('qrelay:saveAs', String(name), bytes),
});
