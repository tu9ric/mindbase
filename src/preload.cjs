const { contextBridge, ipcRenderer } = require("electron");
let api = { desktop: true };
for (let name of [
  "list",
  "move",
  "lookup",
  "save",
  "path",
  "linked",
  "folders",
  "roots",
  "switchTo",
  "choose",
  "quit",
])
  api[name] = (...args) => ipcRenderer.sendSync("api", name, ...args);
contextBridge.exposeInMainWorld("Device", api);
ipcRenderer.on("changed", () =>
  window.dispatchEvent(new Event("vaultchanged")),
);
