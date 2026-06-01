const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const { runAgentPrompt } = require("./agent");

let blobWindow = null;
let chatWindow = null;
let tray = null;
let blobPos = { x: 100, y: 100 };
let speakReplies = true;
let activeRun = null;

async function cancelActiveAgent() {
  if (!activeRun) return;
  const { abortController, cursorRun } = activeRun;
  abortController.abort();
  if (cursorRun) {
    try {
      await cursorRun.cancel();
    } catch {
      /* ignore */
    }
  }
}

function settingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadSettings() {
  try {
    if (fs.existsSync(settingsPath())) {
      const saved = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
      if (typeof saved.speakReplies === "boolean") {
        speakReplies = saved.speakReplies;
      }
    }
  } catch {
    /* ignore */
  }
}

function saveSettings() {
  fs.writeFileSync(settingsPath(), JSON.stringify({ speakReplies }, null, 2));
}

function broadcastSpeakReplies() {
  const payload = { speakReplies };
  if (blobWindow && !blobWindow.isDestroyed()) {
    blobWindow.webContents.send("settings:speak-replies", payload);
  }
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.webContents.send("settings:speak-replies", payload);
  }
}

function setSpeakReplies(enabled) {
  speakReplies = enabled;
  saveSettings();
  broadcastSpeakReplies();
  updateTrayMenu();
}

function blobPositionPath() {
  return path.join(app.getPath("userData"), "blob-position.json");
}

function loadBlobPosition() {
  try {
    if (fs.existsSync(blobPositionPath())) {
      const saved = JSON.parse(fs.readFileSync(blobPositionPath(), "utf8"));
      if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        return { x: saved.x, y: saved.y };
      }
    }
  } catch {
    /* ignore */
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { x: width - 108, y: height - 108 };
}

function saveBlobPosition(x, y) {
  blobPos = { x, y };
  fs.writeFileSync(blobPositionPath(), JSON.stringify(blobPos));
}

function isBlobVisible() {
  return blobWindow && !blobWindow.isDestroyed() && blobWindow.isVisible();
}

function showBlob() {
  if (!blobWindow || blobWindow.isDestroyed()) {
    createBlobWindow();
    return;
  }
  blobWindow.show();
  updateTrayMenu();
}

function hideBlob() {
  if (blobWindow && !blobWindow.isDestroyed()) {
    blobWindow.hide();
  }
  updateTrayMenu();
}

function toggleBlob() {
  if (isBlobVisible()) hideBlob();
  else showBlob();
}

function trayIcon() {
  const iconPath = path.join(__dirname, "../assets/blob-tray.png");
  const icon2xPath = path.join(__dirname, "../assets/blob-tray@2x.png");
  const icon = nativeImage.createFromPath(iconPath);
  if (fs.existsSync(icon2xPath)) {
    const icon2x = nativeImage.createFromPath(icon2xPath);
    icon.addRepresentation({
      scaleFactor: 2.0,
      width: icon2x.getSize().width,
      height: icon2x.getSize().height,
      buffer: icon2x.toPNG(),
    });
  }
  if (process.platform === "darwin") {
    icon.setTemplateImage(false);
  }
  return icon;
}

function updateTrayMenu() {
  if (!tray) return;

  const visible = isBlobVisible();
  const menu = Menu.buildFromTemplate([
    { label: "Open Chat", click: () => toggleBlobBubble() },
    {
      label: "Speak Replies",
      type: "checkbox",
      checked: speakReplies,
      click: (item) => setSpeakReplies(item.checked),
    },
    {
      label: visible ? "Hide Blob" : "Show Blob",
      click: () => toggleBlob(),
    },
    { type: "separator" },
    { label: "Quit Blob Agent", click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  tray = new Tray(trayIcon());
  tray.setToolTip("Blob Agent");
  updateTrayMenu();

  tray.on("click", () => {
    tray.popUpContextMenu();
  });
}

function setBlobState(state) {
  if (blobWindow && !blobWindow.isDestroyed()) {
    blobWindow.webContents.send("blob:state", state);
  }
}

function createBlobWindow() {
  blobPos = loadBlobPosition();

  blobWindow = new BrowserWindow({
    width: 90,
    height: 90,
    x: blobPos.x,
    y: blobPos.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  blobWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  blobWindow.loadFile(path.join(__dirname, "../src/blob.html"));
  blobWindow.on("moved", () => {
    const [x, y] = blobWindow.getPosition();
    saveBlobPosition(x, y);
  });
}

function toggleBlobBubble() {
  if (!blobWindow || blobWindow.isDestroyed()) {
    createBlobWindow();
  }
  blobWindow.show();
  blobWindow.focus();
  blobWindow.webContents.send("blob:toggle-bubble");
}

function createChatWindow() {
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.show();
    chatWindow.focus();
    return;
  }

  chatWindow = new BrowserWindow({
    width: 400,
    height: 520,
    x: blobPos.x - 320,
    y: blobPos.y - 420,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  chatWindow.loadFile(path.join(__dirname, "../src/chat.html"));
  chatWindow.once("ready-to-show", () => chatWindow.show());
  chatWindow.on("closed", () => {
    chatWindow = null;
  });
}

function loadMcpConfig() {
  const configPath = path.join(app.getPath("userData"), "mcp.json");
  const examplePath = path.join(__dirname, "../mcp.config.example.json");
  if (!fs.existsSync(configPath) && fs.existsSync(examplePath)) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.copyFileSync(examplePath, configPath);
  }
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  }
  return { mcpServers: {} };
}

app.whenReady().then(() => {
  loadSettings();
  createBlobWindow();
  createTray();
  if (process.platform === "darwin") {
    app.dock.hide();
  }

  ipcMain.handle("blob:toggle-bubble", () => toggleBlobBubble());
  ipcMain.handle("blob:resize-window", (_event, width, height) => {
    if (!blobWindow || blobWindow.isDestroyed()) return;
    const [x, y] = blobWindow.getPosition();
    const [oldW, oldH] = blobWindow.getSize();
    const newW = Math.round(width);
    const newH = Math.round(height);
    let newY = y - (newH - oldH);

    const display = screen.getDisplayMatching(blobWindow.getBounds());
    const work = display.workArea;
    newY = Math.max(work.y, Math.min(newY, work.y + work.height - newH));

    blobWindow.setBounds({ x, y: newY, width: newW, height: newH });
  });
  ipcMain.handle("blob:get-position", () => {
    if (!blobWindow || blobWindow.isDestroyed()) return { x: 0, y: 0 };
    const [x, y] = blobWindow.getPosition();
    return { x, y };
  });
  ipcMain.handle("blob:set-position", (_event, x, y) => {
    if (!blobWindow || blobWindow.isDestroyed()) return;
    const nx = Math.round(x);
    const ny = Math.round(y);
    blobWindow.setPosition(nx, ny);
    saveBlobPosition(nx, ny);
  });
  ipcMain.handle("blob:set-state", (_event, state) => {
    setBlobState(state);
  });
  ipcMain.handle("chat:close", () => {
    if (chatWindow) chatWindow.close();
  });
  ipcMain.handle("agent:cancel", async () => {
    await cancelActiveAgent();
    setBlobState("talking");
  });
  ipcMain.handle("agent:prompt", async (_event, prompt) => {
    await cancelActiveAgent();
    const mcpConfig = loadMcpConfig();
    const abortController = new AbortController();
    const runCtx = { abortController, cursorRun: null };
    activeRun = runCtx;
    setBlobState("working");
    try {
      const result = await runAgentPrompt(prompt, mcpConfig, {
        signal: abortController.signal,
        onCursorRun: (run) => {
          runCtx.cursorRun = run;
        },
      });
      if (abortController.signal.aborted) {
        return { ok: false, cancelled: true };
      }
      return result;
    } catch (err) {
      if (abortController.signal.aborted || err.name === "AbortError") {
        return { ok: false, cancelled: true };
      }
      return { ok: false, error: String(err.message || err) };
    } finally {
      activeRun = null;
      setBlobState("standby");
    }
  });
  ipcMain.handle("settings:get-speak-replies", () => speakReplies);
  ipcMain.handle("settings:set-speak-replies", (_event, enabled) => {
    setSpeakReplies(Boolean(enabled));
    return speakReplies;
  });
  ipcMain.handle("agent:status", () => ({
    hasApiKey: Boolean(process.env.CURSOR_API_KEY),
    hasClaudeKey: Boolean(process.env.ANTHROPIC_API_KEY),
    mcpCount: Object.keys(loadMcpConfig().mcpServers || {}).length,
  }));
});

app.on("window-all-closed", () => {
  // Stay running in the menu bar on macOS.
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  showBlob();
});
