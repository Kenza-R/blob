const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("blobAgent", {
  openChat: () => ipcRenderer.invoke("blob:toggle-bubble"),
  closeChat: () => ipcRenderer.invoke("chat:close"),
  prompt: (text) => ipcRenderer.invoke("agent:prompt", text),
  cancel: () => ipcRenderer.invoke("agent:cancel"),
  status: () => ipcRenderer.invoke("agent:status"),
  setState: (state) => ipcRenderer.invoke("blob:set-state", state),
  getPosition: () => ipcRenderer.invoke("blob:get-position"),
  setPosition: (x, y) => ipcRenderer.invoke("blob:set-position", x, y),
  resizeWindow: (width, height) => ipcRenderer.invoke("blob:resize-window", width, height),
  onState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on("blob:state", handler);
    return () => ipcRenderer.removeListener("blob:state", handler);
  },
  getSpeakReplies: () => ipcRenderer.invoke("settings:get-speak-replies"),
  setSpeakReplies: (enabled) => ipcRenderer.invoke("settings:set-speak-replies", enabled),
  onSpeakReplies: (callback) => {
    const handler = (_event, payload) => callback(payload.speakReplies);
    ipcRenderer.on("settings:speak-replies", handler);
    return () => ipcRenderer.removeListener("settings:speak-replies", handler);
  },
  onToggleBubble: (callback) => {
    const handler = () => callback();
    ipcRenderer.on("blob:toggle-bubble", handler);
    return () => ipcRenderer.removeListener("blob:toggle-bubble", handler);
  },
});
