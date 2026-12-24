const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const profileName = String(process.env.QUERCUS_PROFILE ?? "").trim().replace(/[^a-zA-Z0-9_-]/g, "");
if (profileName) app.setPath("userData", path.join(app.getPath("appData"), `Quercus-${profileName}`));

const SERVER_HOST = "127.0.0.1";
const SERVER_BIND_HOST = "0.0.0.0";
const requestedServerPort = Number(process.env.QUERCUS_SERVER_PORT);
const SERVER_PORT = Number.isInteger(requestedServerPort) && requestedServerPort >= 1024 && requestedServerPort <= 65535 ? requestedServerPort : 3210;
const SERVER_URL = `http://${SERVER_HOST}:${SERVER_PORT}`;
const HEALTH_URL = `${SERVER_URL}/api/health`;
const STARTUP_TIMEOUT_MS = 60_000;
const PRINT_POLL_INTERVAL_MS = 1_000;

let mainWindow = null;
let serverProcess = null;
let isQuitting = false;
let logFilePath = "";
let printPollTimer = null;
let printToken = "";
let printerSettingsPath = "";

const DEFAULT_PRINTER_SETTINGS = Object.freeze({
  receiptPrinter: "",
  kitchenPrinter: "",
  barPrinter: "",
  paperWidth: 80,
  silentReceipts: true,
});

function readPrinterSettings() {
  if (!printerSettingsPath || !fs.existsSync(printerSettingsPath)) return { ...DEFAULT_PRINTER_SETTINGS };
  try {
    const saved = JSON.parse(fs.readFileSync(printerSettingsPath, "utf8"));
    return {
      receiptPrinter: typeof saved.receiptPrinter === "string" ? saved.receiptPrinter : "",
      kitchenPrinter: typeof saved.kitchenPrinter === "string" ? saved.kitchenPrinter : "",
      barPrinter: typeof saved.barPrinter === "string" ? saved.barPrinter : "",
      paperWidth: saved.paperWidth === 58 ? 58 : 80,
      silentReceipts: saved.silentReceipts !== false,
    };
  } catch (error) {
    appendLog(`[impresion:configuracion] ${error.message}`);
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

function writePrinterSettings(input) {
  const settings = {
    receiptPrinter: typeof input?.receiptPrinter === "string" ? input.receiptPrinter.trim() : "",
    kitchenPrinter: typeof input?.kitchenPrinter === "string" ? input.kitchenPrinter.trim() : "",
    barPrinter: typeof input?.barPrinter === "string" ? input.barPrinter.trim() : "",
    paperWidth: input?.paperWidth === 58 ? 58 : 80,
    silentReceipts: input?.silentReceipts !== false,
  };
  fs.writeFileSync(printerSettingsPath, JSON.stringify(settings, null, 2), "utf8");
  return settings;
}

function appendLog(message) {
  if (!logFilePath) return;

  try {
    fs.appendFileSync(logFilePath, `[${new Date().toISOString()}] ${message}\n`, "utf8");
  } catch {
    // Logging must never prevent the application from opening.
  }
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const contents = fs.readFileSync(filePath, "utf8");
  for (const sourceLine of contents.split(/\r?\n/)) {
    const line = sourceLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator < 1) continue;

    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    const hasMatchingQuotes =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"));

    if (hasMatchingQuotes) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function getRuntimePaths() {
  if (app.isPackaged) {
    const serverRoot = path.join(process.resourcesPath, "app");
    return {
      serverRoot,
      serverEntry: path.join(serverRoot, "server.js"),
      envFile: process.env.QUERCUS_HOME
        ? path.join(process.env.QUERCUS_HOME, "resources/app/.env")
        : path.join(serverRoot, ".env"),
    };
  }

  const projectRoot = path.resolve(__dirname, "..");
  const serverRoot = path.join(projectRoot, ".next", "standalone");
  return {
    serverRoot,
    serverEntry: path.join(serverRoot, "server.js"),
    envFile: path.join(projectRoot, ".env"),
  };
}

function buildRuntimeModulePath(serverRoot) {
  const modulePaths = [path.join(serverRoot, "node_modules")];
  const packageStore = path.join(serverRoot, "node_modules", ".pnpm");

  if (fs.existsSync(packageStore)) {
    for (const packageDirectory of fs.readdirSync(packageStore, { withFileTypes: true })) {
      if (!packageDirectory.isDirectory()) continue;
      const packageModules = path.join(packageStore, packageDirectory.name, "node_modules");
      if (fs.existsSync(packageModules)) modulePaths.push(packageModules);
    }
  }

  if (process.env.NODE_PATH) modulePaths.push(process.env.NODE_PATH);
  return modulePaths.join(path.delimiter);
}

function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const check = () => {
      if (serverProcess?.exitCode !== null) {
        reject(new Error(`El servidor interno se cerro con codigo ${serverProcess.exitCode}.`));
        return;
      }

      const request = http.get(HEALTH_URL, { timeout: 2_000 }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          try {
            const health = JSON.parse(body);
            if (response.statusCode === 200 && health.status === "ok") {
              resolve();
              return;
            }
          } catch {
            // The endpoint is not ready yet.
          }

          retryOrReject();
        });
      });

      request.on("timeout", () => request.destroy());
      request.on("error", retryOrReject);
    };

    const retryOrReject = () => {
      if (Date.now() >= deadline) {
        reject(new Error("La aplicacion no pudo conectarse con la base de datos dentro del tiempo esperado."));
        return;
      }
      setTimeout(check, 500);
    };

    check();
  });
}

function startServer() {
  const runtime = getRuntimePaths();
  parseEnvFile(runtime.envFile);

  if (!fs.existsSync(runtime.serverEntry)) {
    throw new Error(`No se encontro el servidor de Quercus en ${runtime.serverEntry}`);
  }

  appendLog(`Iniciando servidor desde ${runtime.serverEntry}`);
  serverProcess = spawn(process.execPath, [runtime.serverEntry], {
    cwd: runtime.serverRoot,
    env: {
      ...process.env,
      APP_HTTPS: "false",
      ELECTRON_RUN_AS_NODE: "1",
      HOSTNAME: SERVER_BIND_HOST,
      NODE_ENV: "production",
      NODE_PATH: buildRuntimeModulePath(runtime.serverRoot),
      PORT: String(SERVER_PORT),
      QUERCUS_PRINT_TOKEN: printToken,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stdout.on("data", (chunk) => appendLog(`[servidor] ${chunk.toString().trimEnd()}`));
  serverProcess.stderr.on("data", (chunk) => appendLog(`[servidor:error] ${chunk.toString().trimEnd()}`));
  serverProcess.on("error", (error) => appendLog(`[proceso:error] ${error.stack || error.message}`));
  serverProcess.on("exit", (code, signal) => {
    appendLog(`Servidor detenido. Codigo=${code ?? "-"} Senal=${signal ?? "-"}`);
    if (!isQuitting && process.env.QUERCUS_TRIAL) app.quit();
    else if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
      showStartupError(new Error("El servidor interno de Quercus se detuvo inesperadamente."));
    }
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function printJobHtml(job, paperWidth = 80) {
  const rows = job.items.map((item) => `<div class="item"><b>${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}</b>${item.notes ? `<small>NOTA: ${escapeHtml(item.notes)}</small>` : ""}</div>`).join("");
  const coordination = (job.coordination ?? []).map((group) => `<div class="coordination"><b>TAMBIÉN A ${escapeHtml(group.stationType === "BAR" ? "BARRA" : group.stationType === "KITCHEN" ? "COCINA" : group.stationName)}</b>${group.items.map((item) => `<div>+ ${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}</div>`).join("")}</div>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:3mm}body{width:${paperWidth}mm;font-family:Arial,sans-serif;color:#000;margin:0;font-size:13px}.center{text-align:center}h1{font-size:20px;margin:0 0 5px}.meta{border-bottom:1px dashed #000;padding-bottom:7px;margin-bottom:7px}.item{padding:6px 0;border-bottom:1px dashed #777;font-size:15px}.item small{display:block;margin-top:3px;font-weight:bold}.coordination{margin-top:8px;padding-top:7px;border-top:1px dashed #777;font-size:10px;color:#444}.coordination b{display:block;margin-bottom:4px;color:#000}.coordination div{margin-top:2px}.footer{margin-top:8px;font-size:11px}</style></head><body><div class="center meta"><h1>${escapeHtml(job.stationName)}</h1><b>${escapeHtml(job.location)}</b><br>Pedido #${escapeHtml(job.orderNumber)}</div>${rows}${coordination}<div class="center footer">${escapeHtml(new Date(job.createdAt).toLocaleString("es-AR"))}<br>Ingresó: ${escapeHtml(job.openedBy)}</div></body></html>`;
}

async function printKitchenJob(job) {
  const printWindow = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try {
    const settings = readPrinterSettings();
    await printWindow.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(printJobHtml(job, settings.paperWidth))}`);
    const printers = await printWindow.webContents.getPrintersAsync();
    const configuredName = job.stationType === "BAR"
      ? settings.barPrinter || process.env.QUERCUS_BAR_PRINTER
      : settings.kitchenPrinter || process.env.QUERCUS_KITCHEN_PRINTER;
    const printer = configuredName ? printers.find((candidate) => candidate.name.toLocaleLowerCase() === configuredName.toLocaleLowerCase()) : printers.find((candidate) => candidate.isDefault);
    if (configuredName && !printer) throw new Error(`No se encontró la ticketera configurada: ${configuredName}`);
    await new Promise((resolve, reject) => printWindow.webContents.print({ silent: true, printBackground: true, deviceName: printer?.name }, (success, reason) => success ? resolve() : reject(new Error(reason || "La impresión fue rechazada"))));
    appendLog(`Comanda ${job.orderNumber} enviada a ${printer?.name || "impresora predeterminada"} (${job.stationType}).`);
  } finally {
    if (!printWindow.isDestroyed()) printWindow.destroy();
  }
}

function printerWebPreferences() {
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    preload: path.join(__dirname, "preload.cjs"),
  };
}

async function availablePrinters(webContents) {
  const printers = await webContents.getPrintersAsync();
  return printers.map((printer) => ({
    name: printer.name,
    displayName: printer.displayName || printer.name,
    isDefault: Boolean(printer.isDefault),
    status: printer.status,
  }));
}

function resolvePrinter(printers, configuredName) {
  if (!configuredName) return printers.find((printer) => printer.isDefault) ?? null;
  return printers.find((printer) => printer.name.toLocaleLowerCase() === configuredName.toLocaleLowerCase()) ?? null;
}

async function printWebContents(webContents, configuredName, silent) {
  const printers = await webContents.getPrintersAsync();
  const printer = resolvePrinter(printers, configuredName);
  if (configuredName && !printer) throw new Error(`No se encontró la impresora configurada: ${configuredName}`);
  await new Promise((resolve, reject) => webContents.print({
    silent,
    printBackground: true,
    deviceName: printer?.name,
  }, (success, reason) => success ? resolve() : reject(new Error(reason || "La impresión fue rechazada"))));
  return printer?.name || "impresora predeterminada";
}

function testPrintHtml(role, paperWidth) {
  const label = role === "receipt" ? "RECIBOS" : role === "kitchen" ? "COCINA" : "BARRA";
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:3mm}body{width:${paperWidth}mm;margin:0;font-family:Arial,sans-serif;color:#000;text-align:center}h1{font-size:20px;margin:0 0 8px}.line{border-top:1px dashed #000;margin:10px 0}p{font-size:12px;margin:5px 0}</style></head><body><h1>PRUEBA ${label}</h1><div class="line"></div><p>La impresora está conectada correctamente.</p><p>${escapeHtml(new Date().toLocaleString("es-AR"))}</p><div class="line"></div></body></html>`;
}

function registerPrinterHandlers() {
  ipcMain.handle("printers:list", async (event) => availablePrinters(event.sender));
  ipcMain.handle("printers:get-settings", () => readPrinterSettings());
  ipcMain.handle("printers:save-settings", async (event, input) => {
    const printers = await availablePrinters(event.sender);
    const names = new Set(printers.map((printer) => printer.name));
    for (const name of [input?.receiptPrinter, input?.kitchenPrinter, input?.barPrinter]) {
      if (name && !names.has(name)) throw new Error(`La impresora ${name} ya no está disponible.`);
    }
    const saved = writePrinterSettings(input);
    appendLog("Configuración de impresoras actualizada.");
    return saved;
  });
  ipcMain.handle("printers:test", async (event, role) => {
    const settings = readPrinterSettings();
    const configuredName = role === "receipt" ? settings.receiptPrinter : role === "kitchen" ? settings.kitchenPrinter : settings.barPrinter;
    const testWindow = new BrowserWindow({ show: false, webPreferences: printerWebPreferences() });
    try {
      await testWindow.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(testPrintHtml(role, settings.paperWidth))}`);
      const printerName = await printWebContents(testWindow.webContents, configuredName, true);
      appendLog(`Página de prueba enviada a ${printerName} (${role}).`);
      return { printerName };
    } finally {
      if (!testWindow.isDestroyed()) testWindow.destroy();
    }
  });
  ipcMain.handle("printers:print-receipt", async (event) => {
    const settings = readPrinterSettings();
    const printerName = await printWebContents(event.sender, settings.receiptPrinter, settings.silentReceipts);
    appendLog(`Recibo enviado a ${printerName}.`);
    return { printerName };
  });
}

function pollKitchenPrintJobs() {
  const request = http.get(`${SERVER_URL}/api/internal/kitchen-print-jobs`, { headers: { "x-quercus-print-token": printToken }, timeout: 2_000 }, (response) => {
    let body = "";
    response.setEncoding("utf8");
    response.on("data", (chunk) => { body += chunk; });
    response.on("end", async () => {
      try {
        const payload = JSON.parse(body);
        for (const job of payload.jobs ?? []) await printKitchenJob(job);
      } catch (error) {
        appendLog(`[impresion:error] ${error.stack || error.message}`);
      }
    });
  });
  request.on("timeout", () => request.destroy());
  request.on("error", (error) => appendLog(`[impresion:conexion] ${error.message}`));
}

function stopServer() {
  if (serverProcess && serverProcess.exitCode === null && !serverProcess.killed) {
    serverProcess.kill();
  }
  serverProcess = null;
}

function isLocalApplicationUrl(targetUrl) {
  return targetUrl === "about:blank" || targetUrl.startsWith(`${SERVER_URL}/`);
}

function secureWebContents(webContents) {
  webContents.on("will-navigate", (event, targetUrl) => {
    if (isLocalApplicationUrl(targetUrl)) return;
    event.preventDefault();
    if (/^https?:/i.test(targetUrl)) void shell.openExternal(targetUrl);
  });

  webContents.setWindowOpenHandler(({ url }) => {
    if (isLocalApplicationUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 920,
          height: 760,
          minWidth: 640,
          minHeight: 520,
          autoHideMenuBar: true,
          backgroundColor: "#ffffff",
          webPreferences: {
            ...printerWebPreferences(),
          },
        },
      };
    }

    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
}

function loadingPage() {
  return `data:text/html;charset=UTF-8,${encodeURIComponent(`<!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Quercus</title>
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #101715; color: #f3f5f2; font-family: system-ui, sans-serif; }
          main { text-align: center; }
          .mark { width: 76px; height: 76px; margin: 0 auto 20px; display: grid; place-items: center; border-radius: 22px; background: #c8973f; color: #101715; font: 800 42px Georgia, serif; box-shadow: 0 18px 55px #0008; }
          h1 { margin: 0 0 8px; font: 700 36px Georgia, serif; }
          p { margin: 0; color: #b9c2bc; }
          .loader { width: 160px; height: 3px; margin: 26px auto 0; overflow: hidden; border-radius: 999px; background: #2a3530; }
          .loader::after { content: ""; display: block; width: 45%; height: 100%; background: #c8973f; animation: move 1s ease-in-out infinite alternate; }
          @keyframes move { to { transform: translateX(122%); } }
        </style>
      </head>
      <body><main><div class="mark">Q</div><h1>Quercus</h1><p>Preparando la aplicacion...</p><div class="loader"></div></main></body>
    </html>`)} `;
}

function errorPage(message) {
  return `data:text/html;charset=UTF-8,${encodeURIComponent(`<!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Quercus - Error</title>
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 32px; background: #101715; color: #f3f5f2; font-family: system-ui, sans-serif; }
          main { width: min(560px, 100%); padding: 34px; border: 1px solid #35423c; border-radius: 20px; background: #17201c; box-shadow: 0 18px 55px #0008; }
          h1 { margin: 0 0 14px; font: 700 30px Georgia, serif; }
          p { line-height: 1.6; color: #c9d0cc; }
          code { color: #e7c782; word-break: break-all; }
        </style>
      </head>
      <body><main><h1>No se pudo iniciar Quercus</h1><p>${message}</p><p>Verifica que PostgreSQL este iniciado y vuelve a abrir la aplicacion.</p><p>Registro tecnico:<br /><code>${logFilePath}</code></p></main></body>
    </html>`)} `;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: true,
    autoHideMenuBar: true,
    backgroundColor: "#101715",
    title: "Quercus",
    webPreferences: printerWebPreferences(),
  });

  secureWebContents(mainWindow.webContents);
  mainWindow.webContents.on("did-create-window", (childWindow) => {
    childWindow.setMenuBarVisibility(false);
    secureWebContents(childWindow.webContents);
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(loadingPage());
}

function showStartupError(error) {
  appendLog(error.stack || error.message);
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadURL(errorPage(error.message));
  }
}

async function startApplication() {
  logFilePath = path.join(app.getPath("userData"), "quercus-server.log");
  printerSettingsPath = path.join(app.getPath("userData"), "printer-settings.json");
  fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
  appendLog(`Inicio de Quercus Desktop ${app.getVersion()}`);
  printToken = `${Date.now()}-${Math.random().toString(36).slice(2)}-${process.pid}`;

  const updates = app.isPackaged && process.env.QUERCUS_HOME && !profileName ? require("./update.cjs") : null;
  let checking;
  async function checkUpdates(manual) {
    checking ??= updates.check().catch(error => {
      appendLog("[actualizaciones] " + error.message);
      return "No se pudo consultar GitHub. Quercus sigue disponible sin conexión.";
    }).finally(() => { checking = null; });
    const message = await checking;
    appendLog(message);
    if (manual && mainWindow) await dialog.showMessageBox(mainWindow, { title: "Quercus", message });
  }
  Menu.setApplicationMenu(updates ? Menu.buildFromTemplate([{
    label: "Quercus", submenu: [
      { label: "Buscar actualizaciones", accelerator: "Ctrl+Shift+U", click: () => checkUpdates(true) },
      { role: "quit", label: "Salir" },
    ],
  }]) : null);
  registerPrinterHandlers();
  createMainWindow();

  try {
    startServer();
    await waitForServer(STARTUP_TIMEOUT_MS);
    printPollTimer = setInterval(pollKitchenPrintJobs, PRINT_POLL_INTERVAL_MS);
    appendLog("Servidor disponible; abriendo la interfaz.");
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`${SERVER_URL}/login`);
      if (updates) {
        updates.confirm();
        delete process.env.QUERCUS_TRIAL;
        void checkUpdates(false);
        setInterval(() => checkUpdates(false), 3600000).unref();
      }
    }
  } catch (error) {
    if (process.env.QUERCUS_TRIAL) {
      appendLog(error.message);
      app.quit();
    } else showStartupError(error instanceof Error ? error : new Error(String(error)));
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(startApplication);
}

app.on("before-quit", () => {
  isQuitting = true;
  if (printPollTimer) clearInterval(printPollTimer);
  stopServer();
});

app.on("window-all-closed", () => {
  app.quit();
});
