const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("quercusPrinter", {
  list: () => ipcRenderer.invoke("printers:list"),
  getSettings: () => ipcRenderer.invoke("printers:get-settings"),
  saveSettings: (settings) => ipcRenderer.invoke("printers:save-settings", settings),
  test: (role) => ipcRenderer.invoke("printers:test", role),
  printReceipt: () => ipcRenderer.invoke("printers:print-receipt"),
});
