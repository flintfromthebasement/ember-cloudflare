// The update window's page's ways to the app: hearing how far it is in updating itself, and having it
// restart. Electron's sandbox runs preloads as CommonJS.
import electron = require("electron");
import type { UpdateBridge } from "../update-bridge.ts";

// As in update-bridge.ts, which a sandboxed preload can't import.
const UPDATE_STATUS = "update-status";
const RESTART_TO_UPDATE = "restart-to-update";

const bridge: UpdateBridge = {
  onStatus(listener) {
    electron.ipcRenderer.on(UPDATE_STATUS, (_event, status) => listener(status));
    electron.ipcRenderer.send(UPDATE_STATUS);
  },
  restart: () => electron.ipcRenderer.send(RESTART_TO_UPDATE),
};

electron.contextBridge.exposeInMainWorld("emberUpdate", bridge);
