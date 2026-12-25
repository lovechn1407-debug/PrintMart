"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const os_1 = __importDefault(require("os"));
const http_1 = __importDefault(require("http"));
const printerService_1 = require("./hardware/printerService");
const preloadAgent_1 = require("./hardware/preloadAgent");
const wifiService_1 = require("./hardware/wifiService");
const setupScriptGenerator_1 = require("./hardware/setupScriptGenerator");
let mainWindow = null;
let staticServer = null;
let allowAppQuit = false;
let keepOnTopTimer = null;
let wifiWatchdogTimer = null;
const DEFAULT_PROD_URL = "https://itsprintmart.vercel.app";
const DEFAULT_LOCAL_URL = "http://localhost:3000";
function getConfigFilePath() {
    const userDataPath = electron_1.app ? electron_1.app.getPath("userData") : process.cwd();
    return path_1.default.join(userDataPath, "kiosk-config.json");
}
const DEFAULT_LOCKDOWN = {
    kioskMode: true,
    fullscreen: true,
    alwaysOnTop: true,
    blockShortcuts: true,
    blockContextMenu: true,
};
function loadLocalConfig() {
    const fallback = {
        machineId: process.env.PRINTMART_MACHINE_ID || "",
        selectedPrinter: "",
        serverUrl: process.env.PRINTMART_SERVER_URL || "",
        tonerBaselinePageCount: null,
        tonerRatedYieldPages: 2600,
        lockdown: { ...DEFAULT_LOCKDOWN },
        wifiAutoConnect: { enabled: false, ssid: "" },
    };
    try {
        const file = getConfigFilePath();
        if (fs_1.default.existsSync(file)) {
            const parsed = JSON.parse(fs_1.default.readFileSync(file, "utf8"));
            return {
                machineId: parsed.machineId || fallback.machineId,
                selectedPrinter: parsed.selectedPrinter || fallback.selectedPrinter,
                serverUrl: process.env.PRINTMART_SERVER_URL || parsed.serverUrl || "",
                tonerBaselinePageCount: typeof parsed.tonerBaselinePageCount === "number"
                    ? parsed.tonerBaselinePageCount
                    : null,
                tonerRatedYieldPages: typeof parsed.tonerRatedYieldPages === "number" && parsed.tonerRatedYieldPages >= 100
                    ? parsed.tonerRatedYieldPages
                    : 2600,
                lockdown: {
                    kioskMode: parsed.lockdown?.kioskMode !== false,
                    fullscreen: parsed.lockdown?.fullscreen !== false,
                    alwaysOnTop: parsed.lockdown?.alwaysOnTop !== false,
                    blockShortcuts: parsed.lockdown?.blockShortcuts !== false,
                    blockContextMenu: parsed.lockdown?.blockContextMenu !== false,
                },
                wifiAutoConnect: {
                    enabled: Boolean(parsed.wifiAutoConnect?.enabled),
                    ssid: String(parsed.wifiAutoConnect?.ssid || ""),
                },
            };
        }
    }
    catch { }
    return fallback;
}
function saveLocalConfig(cfg) {
    try {
        const file = getConfigFilePath();
        fs_1.default.writeFileSync(file, JSON.stringify(cfg, null, 2), "utf8");
    }
    catch (err) {
        console.warn("Could not save kiosk-config.json:", err);
    }
}
const localConfig = loadLocalConfig();
let CURRENT_MACHINE_ID = localConfig.machineId || "";
let SERVER_URL = localConfig.serverUrl || DEFAULT_LOCAL_URL;
let lockdownState = {
    ...DEFAULT_LOCKDOWN,
    ...(localConfig.lockdown || {}),
};
let wifiAutoConnect = {
    enabled: Boolean(localConfig.wifiAutoConnect?.enabled),
    ssid: String(localConfig.wifiAutoConnect?.ssid || ""),
};
const BLOCKED_GLOBAL_SHORTCUTS = [
    "Alt+F4",
    "F11",
    "F12",
    "CommandOrControl+Shift+I",
    "CommandOrControl+Shift+J",
    "CommandOrControl+Shift+C",
    "CommandOrControl+R",
    "CommandOrControl+Shift+R",
    "CommandOrControl+W",
    "CommandOrControl+N",
];
function syncGlobalShortcuts() {
    try {
        electron_1.globalShortcut.unregisterAll();
    }
    catch { }
    if (!lockdownState.blockShortcuts)
        return;
    for (const acc of BLOCKED_GLOBAL_SHORTCUTS) {
        try {
            electron_1.globalShortcut.register(acc, () => {
                // Intentionally swallowed while kiosk shortcut lock is active
            });
        }
        catch { }
    }
}
function broadcastLockdownState() {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("kiosk:lockdown-state", { ...lockdownState });
    }
}
function applyLockdownToWindow() {
    if (!mainWindow || mainWindow.isDestroyed())
        return;
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setAutoHideMenuBar(true);
    if (lockdownState.kioskMode) {
        mainWindow.setKiosk(true);
        mainWindow.setFullScreen(true);
    }
    else {
        mainWindow.setKiosk(false);
        mainWindow.setFullScreen(lockdownState.fullscreen);
    }
    if (lockdownState.alwaysOnTop) {
        mainWindow.setAlwaysOnTop(true, "screen-saver");
        mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        mainWindow.setSkipTaskbar(true);
        mainWindow.setMinimizable(false);
        mainWindow.setClosable(false);
        if (!mainWindow.isVisible())
            mainWindow.show();
        mainWindow.moveTop();
    }
    else {
        mainWindow.setAlwaysOnTop(false);
        mainWindow.setSkipTaskbar(false);
        mainWindow.setMinimizable(true);
        mainWindow.setClosable(true);
    }
    const lockedBounds = lockdownState.kioskMode || lockdownState.fullscreen;
    mainWindow.setResizable(!lockedBounds);
    mainWindow.setMovable(!lockedBounds);
    mainWindow.setMaximizable(!lockedBounds);
    if (!lockedBounds) {
        mainWindow.setBounds({ width: 1180, height: 800 });
        mainWindow.center();
    }
    syncGlobalShortcuts();
    broadcastLockdownState();
}
function startKeepOnTopWatchdog() {
    if (keepOnTopTimer)
        clearInterval(keepOnTopTimer);
    keepOnTopTimer = setInterval(() => {
        if (!mainWindow || mainWindow.isDestroyed())
            return;
        if (!lockdownState.alwaysOnTop)
            return;
        try {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            if (!mainWindow.isVisible())
                mainWindow.show();
            mainWindow.setAlwaysOnTop(true, "screen-saver");
            mainWindow.moveTop();
            if (lockdownState.kioskMode && !mainWindow.isFullScreen()) {
                mainWindow.setKiosk(true);
            }
            if (!mainWindow.isFocused()) {
                mainWindow.focus();
            }
        }
        catch { }
    }, 1500);
}
function startWifiWatchdog() {
    if (wifiWatchdogTimer)
        clearInterval(wifiWatchdogTimer);
    const check = async () => {
        if (!wifiAutoConnect.enabled || !wifiAutoConnect.ssid.trim())
            return;
        const status = await (0, wifiService_1.getWifiStatus)();
        if (!status.supported)
            return;
        const target = wifiAutoConnect.ssid.trim().toLowerCase();
        const cur = (status.ssid || "").trim().toLowerCase();
        if (!status.connected || cur !== target) {
            pushLog("WARNING", `Wi-Fi disconnected (current: "${status.ssid || "none"}"). Connecting to "${wifiAutoConnect.ssid}"...`);
            const res = await (0, wifiService_1.connectToWifi)(wifiAutoConnect.ssid);
            if (res.success) {
                pushLog("SUCCESS", `Wi-Fi reconnect requested for "${wifiAutoConnect.ssid}"`);
            }
            else {
                pushLog("ERROR", `Wi-Fi reconnect failed: ${res.error}`);
            }
        }
    };
    check().catch(() => { });
    wifiWatchdogTimer = setInterval(() => {
        check().catch(() => { });
    }, 15000);
}
const printerService = new printerService_1.PrinterService(localConfig.selectedPrinter, localConfig.tonerBaselinePageCount ?? null, localConfig.tonerRatedYieldPages ?? 2600);
const preloadAgent = new preloadAgent_1.PreloadAgent(SERVER_URL, CURRENT_MACHINE_ID);
const recentLogs = [];
function pushLog(level, message) {
    const entry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        level,
        message,
    };
    recentLogs.unshift(entry);
    if (recentLogs.length > 150)
        recentLogs.length = 150;
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("kiosk:spooler-log", entry);
    }
}
printerService.setLogCallback(pushLog);
async function resolveInitialServerUrl() {
    if (process.env.PRINTMART_SERVER_URL) {
        SERVER_URL = process.env.PRINTMART_SERVER_URL.replace(/\/$/, "");
        preloadAgent.setServerUrl(SERVER_URL);
        return;
    }
    if (localConfig.serverUrl) {
        SERVER_URL = localConfig.serverUrl.replace(/\/$/, "");
        preloadAgent.setServerUrl(SERVER_URL);
        return;
    }
    // Auto-detect local Next.js dev server vs production URL
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        const res = await fetch(`${DEFAULT_LOCAL_URL}/api/pricing/calculate`, {
            signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok || res.status < 500) {
            SERVER_URL = DEFAULT_LOCAL_URL;
            preloadAgent.setServerUrl(SERVER_URL);
            pushLog("INFO", `Backend auto-detected at ${SERVER_URL}`);
            return;
        }
    }
    catch { }
    SERVER_URL = DEFAULT_PROD_URL;
    preloadAgent.setServerUrl(SERVER_URL);
    pushLog("INFO", `Backend connected to ${SERVER_URL}`);
}
async function reportJobStatus(jobId, payload) {
    try {
        await fetch(`${SERVER_URL}/api/machine/job-status`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jobId,
                machineId: CURRENT_MACHINE_ID || undefined,
                ...payload,
            }),
        });
    }
    catch (err) {
        console.warn(`Job status report failed for ${jobId}:`, err);
    }
}
let lastStateSignature = "";
let lastHeartbeatSentAt = 0;
let isPollingTelemetry = false;
let isPrintingActive = false;
let bgPollTimer = null;
function getPrinterBlockerReason(tel) {
    if (!tel)
        return null;
    if (tel.connection !== "ONLINE") {
        return `Printer "${tel.printerName || "USB Printer"}" is ${tel.connection || "DISCONNECTED"}. Check USB cable or power.`;
    }
    if (tel.paperEmpty === true || tel.printerState === "OUT_OF_PAPER") {
        return "Paper tray is empty (Out of Paper). Please refill paper to print.";
    }
    if (tel.printerState === "PAPER_JAM") {
        return "Paper jam detected in printer. Please clear jam to continue.";
    }
    if (tel.tonerStatus === "EMPTY") {
        return "Toner cartridge is empty (Replace Toner). Contact kiosk staff.";
    }
    if (tel.printerState === "ERROR") {
        return tel.hardwareDisplay
            ? `Printer error: ${tel.hardwareDisplay}. Contact kiosk staff.`
            : "Printer hardware error detected. Contact kiosk staff.";
    }
    return null;
}
async function pollTelemetryLoop(forceHttp = false) {
    if (isPollingTelemetry || (!forceHttp && isPrintingActive))
        return;
    isPollingTelemetry = true;
    try {
        const printerStatus = await printerService.getPrinterTelemetry();
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("kiosk:printer-telemetry", printerStatus);
        }
        const sig = [
            printerStatus.connection,
            printerStatus.printerState,
            printerStatus.paperStatus,
            printerStatus.paperEmpty,
            printerStatus.tonerStatus,
            printerStatus.hardwareDisplay || "",
        ].join("|");
        const now = Date.now();
        const stateChanged = sig !== lastStateSignature;
        if (stateChanged && lastStateSignature) {
            pushLog(printerStatus.connection === "ONLINE" &&
                printerStatus.printerState !== "OUT_OF_PAPER" &&
                printerStatus.printerState !== "PAPER_JAM" &&
                printerStatus.printerState !== "ERROR"
                ? "SUCCESS"
                : "WARNING", `Printer state updated: ${printerStatus.connection} • ${printerStatus.hardwareDisplay || printerStatus.printerState}`);
        }
        if (CURRENT_MACHINE_ID &&
            (forceHttp || stateChanged || now - lastHeartbeatSentAt >= 15000)) {
            lastStateSignature = sig;
            lastHeartbeatSentAt = now;
            await fetch(`${SERVER_URL}/api/machine/status`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    machineId: CURRENT_MACHINE_ID,
                    agentVersion: electron_1.app.getVersion() || "1.0.0",
                    printerStatus,
                }),
            });
        }
        else if (stateChanged) {
            lastStateSignature = sig;
        }
    }
    catch { }
    finally {
        isPollingTelemetry = false;
    }
}
async function pushHeartbeatNow() {
    await pollTelemetryLoop(true);
}
function startLiveTelemetryWatcher() {
    if (bgPollTimer) {
        clearTimeout(bgPollTimer);
        bgPollTimer = null;
    }
    const tick = async () => {
        await pollTelemetryLoop(false);
        bgPollTimer = setTimeout(tick, 2500);
    };
    tick();
}
function startEmbeddedDistServer() {
    return new Promise((resolve) => {
        const distDir = path_1.default.join(__dirname, "../dist");
        const mimeTypes = {
            ".html": "text/html",
            ".js": "text/javascript",
            ".css": "text/css",
            ".json": "application/json",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".webp": "image/webp",
            ".svg": "image/svg+xml",
            ".ico": "image/x-icon",
        };
        staticServer = http_1.default.createServer((req, res) => {
            let reqPath = (req.url || "/").split("?")[0];
            if (reqPath === "/" || reqPath === "")
                reqPath = "/index.html";
            const filePath = path_1.default.join(distDir, reqPath);
            if (!filePath.startsWith(distDir)) {
                res.writeHead(403);
                res.end("Forbidden");
                return;
            }
            fs_1.default.readFile(filePath, (err, content) => {
                if (err) {
                    fs_1.default.readFile(path_1.default.join(distDir, "index.html"), (fbErr, indexContent) => {
                        if (fbErr) {
                            res.writeHead(404);
                            res.end("Not Found");
                        }
                        else {
                            res.writeHead(200, { "Content-Type": "text/html" });
                            res.end(indexContent);
                        }
                    });
                    return;
                }
                const ext = path_1.default.extname(filePath).toLowerCase();
                res.writeHead(200, {
                    "Content-Type": mimeTypes[ext] || "application/octet-stream",
                    "Cache-Control": "no-store",
                });
                res.end(content);
            });
        });
        staticServer.listen(0, "127.0.0.1", () => {
            const addr = staticServer?.address();
            resolve(`http://127.0.0.1:${addr?.port || 5173}`);
        });
    });
}
async function createWindow() {
    electron_1.Menu.setApplicationMenu(null);
    mainWindow = new electron_1.BrowserWindow({
        title: "PrintMart Kiosk Terminal",
        width: 1180,
        height: 800,
        frame: !lockdownState.kioskMode && !lockdownState.fullscreen,
        kiosk: lockdownState.kioskMode,
        fullscreen: lockdownState.kioskMode || lockdownState.fullscreen,
        autoHideMenuBar: true,
        skipTaskbar: lockdownState.alwaysOnTop,
        alwaysOnTop: lockdownState.alwaysOnTop,
        resizable: !lockdownState.kioskMode && !lockdownState.fullscreen,
        movable: !lockdownState.kioskMode && !lockdownState.fullscreen,
        minimizable: !lockdownState.alwaysOnTop,
        maximizable: !lockdownState.kioskMode && !lockdownState.fullscreen,
        closable: !lockdownState.alwaysOnTop,
        center: true,
        webPreferences: {
            preload: path_1.default.join(__dirname, "preload.js"),
            nodeIntegration: false,
            contextIsolation: true,
            devTools: true,
        },
    });
    mainWindow.removeMenu();
    mainWindow.show();
    mainWindow.focus();
    applyLockdownToWindow();
    // Block external popups / new browser windows
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    // Disable pinch-zoom
    mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => { });
    // Disable right-click context menu when locked
    mainWindow.webContents.on("context-menu", (event) => {
        if (lockdownState.blockContextMenu)
            event.preventDefault();
    });
    // Intercept DevTools, reload, zoom, close shortcuts while locked
    mainWindow.webContents.on("before-input-event", (event, input) => {
        if (!lockdownState.blockShortcuts)
            return;
        const key = String(input.key || "").toLowerCase();
        const ctrlOrCmd = input.control || input.meta;
        if (key === "f11" ||
            key === "f12" ||
            (input.alt && key === "f4") ||
            (ctrlOrCmd && ["r", "w", "n", "q", "+", "=", "-", "0"].includes(key)) ||
            (ctrlOrCmd && input.shift && ["i", "j", "c", "r"].includes(key))) {
            event.preventDefault();
        }
    });
    // Re-assert top-most focus when blur/minimize/hide occurs while locked
    mainWindow.on("blur", () => {
        if (lockdownState.alwaysOnTop && mainWindow && !mainWindow.isDestroyed()) {
            setTimeout(() => {
                if (!lockdownState.alwaysOnTop || !mainWindow || mainWindow.isDestroyed())
                    return;
                mainWindow.setAlwaysOnTop(true, "screen-saver");
                mainWindow.moveTop();
                mainWindow.focus();
            }, 100);
        }
    });
    mainWindow.on("minimize", () => {
        if (lockdownState.alwaysOnTop) {
            mainWindow?.restore();
            mainWindow?.setAlwaysOnTop(true, "screen-saver");
            mainWindow?.moveTop();
            mainWindow?.focus();
        }
    });
    mainWindow.on("close", (event) => {
        if (!allowAppQuit && (lockdownState.kioskMode || lockdownState.alwaysOnTop)) {
            event.preventDefault();
            pushLog("WARNING", "Window close blocked while Kiosk Lockdown is active. Use Master PIN + 1 or Staff Mode.");
        }
    });
    mainWindow.webContents.session.clearCache().catch(() => { });
    // Try external dev UI server first, otherwise serve built dist via local static server
    let devReachable = false;
    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 500);
        const res = await fetch("http://localhost:5173", { signal: ctrl.signal });
        clearTimeout(t);
        devReachable = res.ok;
    }
    catch { }
    if (devReachable) {
        await mainWindow.loadURL("http://localhost:5173");
    }
    else {
        const localDistUrl = await startEmbeddedDistServer();
        await mainWindow.loadURL(localDistUrl);
    }
}
const singleInstanceLock = electron_1.app.requestSingleInstanceLock();
if (!singleInstanceLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.on("second-instance", () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
    electron_1.app.whenReady().then(async () => {
        pushLog("INFO", `Electron Kiosk Agent started (OS: ${process.platform})`);
        await resolveInitialServerUrl();
        await printerService.getInstalledPrinters();
        const initialTelemetry = await printerService.getPrinterTelemetry();
        pushLog(initialTelemetry.connection === "ONLINE" ? "SUCCESS" : "WARNING", `Windows Printer: ${initialTelemetry.printerName} — ${initialTelemetry.connection} (${initialTelemetry.printerState})`);
        await createWindow();
        startKeepOnTopWatchdog();
        startWifiWatchdog();
        await pushHeartbeatNow();
        startLiveTelemetryWatcher();
    });
}
// Verify OTP (never consume OTP when hardware is blocked: no paper, paper jam, disconnected, error)
electron_1.ipcMain.handle("kiosk:verify-otp", async (_, otp) => {
    try {
        const liveTel = await printerService.getPrinterTelemetry();
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("kiosk:printer-telemetry", liveTel);
        }
        const hwBlock = getPrinterBlockerReason(liveTel);
        if (hwBlock) {
            pushLog("WARNING", `OTP verification blocked before consumption: ${hwBlock}`);
            return { success: false, blockedByHardware: true, error: hwBlock };
        }
        const res = await fetch(`${SERVER_URL}/api/machine/verify-otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                machineId: CURRENT_MACHINE_ID || "UNIVERSAL",
                otp,
            }),
        });
        const data = await res.json();
        if (data?.success) {
            pushLog("SUCCESS", `OTP verified for Job ${data.jobId} (${data.documentName})`);
        }
        else {
            pushLog("WARNING", `OTP rejected: ${data?.error || "Invalid OTP"}`);
        }
        return data;
    }
    catch (err) {
        pushLog("ERROR", `OTP verify network error: ${err.message}`);
        return { success: false, error: err.message || "Failed to reach backend" };
    }
});
// Preload Job Document
electron_1.ipcMain.handle("kiosk:preload-job", async (_, jobId, documentId) => {
    return await preloadAgent.preloadJobDocument(jobId, documentId);
});
// Real Spooler Print Job Execution (supports single & multi-document bundles)
electron_1.ipcMain.handle("kiosk:print-job", async (event, jobId, options) => {
    const sendProgress = (payload) => {
        if (!event.sender.isDestroyed()) {
            event.sender.send("kiosk:print-progress", { jobId, ...payload });
        }
    };
    isPrintingActive = true;
    try {
        const telemetry = await printerService.getPrinterTelemetry();
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send("kiosk:printer-telemetry", telemetry);
        }
        const hwBlock = getPrinterBlockerReason(telemetry);
        if (hwBlock) {
            pushLog("ERROR", `Job ${jobId} aborted: ${hwBlock}`);
            await reportJobStatus(jobId, { printingStatus: "FAILED", failureReason: hwBlock });
            return { success: false, error: hwBlock };
        }
        const docsList = Array.isArray(options?.documents) && options.documents.length > 0
            ? options.documents
            : [{ documentId: options?.documentId, documentName: options?.documentName || "Document.pdf", pageCount: options?.totalPagesToPrint || 1 }];
        const copies = Math.max(1, Number(options?.copies || 1));
        const singlePassPages = Math.max(1, (options?.totalPagesToPrint || docsList.reduce((sum, d) => sum + (d.pageCount || 1), 0)));
        const expectedTotalPages = singlePassPages * copies;
        await reportJobStatus(jobId, {
            preparationStatus: "DOWNLOADING",
            printingStatus: "SPOOLING",
            printerName: telemetry.printerName,
        });
        sendProgress({
            printedPages: 0,
            totalPages: expectedTotalPages,
            percent: 5,
            status: "DOWNLOADING",
            currentDocument: docsList[0]?.documentName || "Document",
            printerName: telemetry.printerName,
        });
        // Download & verify all documents in the job
        const localFiles = [];
        for (let i = 0; i < docsList.length; i++) {
            const d = docsList[i];
            pushLog("INFO", `Streaming document ${i + 1}/${docsList.length} for Job ${jobId}...`);
            const preloadRes = await preloadAgent.preloadJobDocument(jobId, d.documentId);
            if (!preloadRes.success) {
                const errMsg = preloadRes.error || `Failed to stream document ${d.documentName || i + 1}`;
                await reportJobStatus(jobId, {
                    preparationStatus: "PRELOAD_FAILED",
                    preparationError: errMsg,
                    printingStatus: "FAILED",
                    failureReason: errMsg,
                });
                return { success: false, error: errMsg };
            }
            localFiles.push({
                filePath: preloadRes.cachedFilePath,
                name: d.documentName || `Document ${i + 1}`,
                pageCount: d.pageCount || 1,
            });
        }
        await reportJobStatus(jobId, {
            preparationStatus: "READY",
            printingStatus: "SPOOLING",
        });
        const isColor = String(options?.colorMode || "").toLowerCase() === "color";
        const isDuplex = String(options?.simplexDuplex || "").toLowerCase() === "duplex";
        let cumulativePrinted = 0;
        let lastSpoolerJobId = null;
        for (let i = 0; i < localFiles.length; i++) {
            const item = localFiles[i];
            const baseOffset = cumulativePrinted;
            const pageRange = localFiles.length === 1
                ? options?.pageRange || ""
                : "";
            const res = await printerService.printDocument(item.filePath, {
                jobId,
                printerName: options?.printerName || printerService.getSelectedPrinter(),
                copies,
                color: isColor,
                duplex: isDuplex,
                pageRange,
                paperSize: options?.paperSize || "A4",
            }, (prog) => {
                if (prog.spoolerJobId)
                    lastSpoolerJobId = prog.spoolerJobId;
                const docRatio = (prog.percent !== undefined ? prog.percent : 50) / 100;
                const overallPct = Math.min(99, Math.round(((i + docRatio) / Math.max(1, localFiles.length)) * 100));
                const totalDone = Math.min(expectedTotalPages, baseOffset + prog.printedPages);
                sendProgress({
                    printedPages: totalDone,
                    totalPages: expectedTotalPages,
                    percent: overallPct,
                    status: prog.phase === "SPOOLING" ? "SPOOLING" : "PRINTING",
                    currentDocument: item.name,
                    spoolerJobId: lastSpoolerJobId,
                    jobStatus: prog.jobStatus,
                    printerName: prog.printerName || telemetry.printerName,
                });
            });
            if (!res.success) {
                await reportJobStatus(jobId, {
                    printingStatus: "FAILED",
                    failureReason: res.error || "Print spooler failure",
                });
                return { success: false, error: res.error || "Print spooler failure" };
            }
            if (res.spoolerJobId)
                lastSpoolerJobId = res.spoolerJobId;
            cumulativePrinted += res.totalPages || (item.pageCount * copies);
            await reportJobStatus(jobId, {
                printingStatus: "PRINTING",
                printedPages: cumulativePrinted,
                spoolerJobId: lastSpoolerJobId,
            });
        }
        preloadAgent.cleanupJobFile(jobId);
        await reportJobStatus(jobId, {
            printingStatus: "COMPLETED",
            printedPages: expectedTotalPages,
            spoolerJobId: lastSpoolerJobId,
            completedAt: Date.now(),
        });
        sendProgress({
            printedPages: expectedTotalPages,
            totalPages: expectedTotalPages,
            percent: 100,
            status: "COMPLETED",
            spoolerJobId: lastSpoolerJobId,
            printerName: telemetry.printerName,
        });
        pushHeartbeatNow();
        return {
            success: true,
            spoolerJobId: lastSpoolerJobId,
            printerName: telemetry.printerName,
            totalPages: expectedTotalPages,
        };
    }
    catch (err) {
        const errMsg = err.message || "Unexpected spooler error";
        pushLog("ERROR", `Job ${jobId} crashed: ${errMsg}`);
        await reportJobStatus(jobId, { printingStatus: "FAILED", failureReason: errMsg });
        return { success: false, error: errMsg };
    }
    finally {
        isPrintingActive = false;
    }
});
// Real Printer Discovery & Management
electron_1.ipcMain.handle("kiosk:get-printers", async () => {
    return await printerService.getInstalledPrinters();
});
electron_1.ipcMain.handle("kiosk:set-selected-printer", async (_, printerName) => {
    printerService.setSelectedPrinter(printerName);
    const cfg = loadLocalConfig();
    cfg.selectedPrinter = printerName;
    saveLocalConfig(cfg);
    pushLog("INFO", `Selected Windows printer changed to "${printerName}"`);
    const telemetry = await printerService.getPrinterTelemetry(printerName);
    await pushHeartbeatNow();
    return telemetry;
});
electron_1.ipcMain.handle("kiosk:get-printer-status", async () => {
    return await printerService.getPrinterTelemetry();
});
electron_1.ipcMain.handle("kiosk:get-spooler-queue", async () => {
    return await printerService.getSpoolerQueue();
});
electron_1.ipcMain.handle("kiosk:cancel-spooler-job", async (_, printerName, spoolerJobId) => {
    const res = await printerService.cancelSpoolerJob(printerName, spoolerJobId);
    await pushHeartbeatNow();
    return res;
});
electron_1.ipcMain.handle("kiosk:run-test-print", async (_, machineName) => {
    const res = await printerService.printTestPageBW(CURRENT_MACHINE_ID, machineName || "PrintMart Kiosk");
    await pushHeartbeatNow();
    return res;
});
electron_1.ipcMain.handle("kiosk:reset-spooler", async () => {
    const res = await printerService.resetSpooler();
    const telemetry = await printerService.getPrinterTelemetry();
    await pushHeartbeatNow();
    return { ...res, telemetry };
});
electron_1.ipcMain.handle("kiosk:reset-toner-counter", async (_, ratedYieldPages, keepBaseline) => {
    const cfg = loadLocalConfig();
    const yieldVal = Math.max(100, Math.min(50000, Number(ratedYieldPages || cfg.tonerRatedYieldPages || 2600)));
    let baseline = cfg.tonerBaselinePageCount ?? null;
    if (!keepBaseline || baseline === null) {
        const rawTelemetry = await printerService.getPrinterTelemetry();
        baseline =
            typeof rawTelemetry.lifetimePageCount === "number"
                ? rawTelemetry.lifetimePageCount
                : 0;
    }
    cfg.tonerBaselinePageCount = baseline;
    cfg.tonerRatedYieldPages = yieldVal;
    saveLocalConfig(cfg);
    printerService.setTonerConfig(baseline, yieldVal);
    pushLog("SUCCESS", keepBaseline
        ? `Toner cartridge rated yield updated to ${yieldVal} pages (baseline page #${baseline})`
        : `New cartridge baseline set at lifetime page #${baseline} (Yield: ${yieldVal} pages)`);
    const updated = await printerService.getPrinterTelemetry();
    await pushHeartbeatNow();
    return { success: true, telemetry: updated };
});
electron_1.ipcMain.handle("kiosk:set-machine-id", async (_, machineId) => {
    CURRENT_MACHINE_ID = (machineId || "").trim();
    preloadAgent.setMachineId(CURRENT_MACHINE_ID);
    const cfg = loadLocalConfig();
    cfg.machineId = CURRENT_MACHINE_ID;
    saveLocalConfig(cfg);
    pushLog("INFO", `Terminal Machine ID synced: ${CURRENT_MACHINE_ID || "UNPAIRED"}`);
    await pushHeartbeatNow();
    return { success: true, machineId: CURRENT_MACHINE_ID };
});
electron_1.ipcMain.handle("kiosk:set-server-url", async (_, url) => {
    const clean = (url || "").trim().replace(/\/$/, "");
    if (!clean)
        return { success: false, error: "Invalid Server URL" };
    SERVER_URL = clean;
    preloadAgent.setServerUrl(SERVER_URL);
    const cfg = loadLocalConfig();
    cfg.serverUrl = SERVER_URL;
    saveLocalConfig(cfg);
    pushLog("INFO", `Backend Server URL updated to ${SERVER_URL}`);
    await pushHeartbeatNow();
    return { success: true, serverUrl: SERVER_URL };
});
electron_1.ipcMain.handle("kiosk:get-logs", () => {
    return recentLogs;
});
electron_1.ipcMain.handle("kiosk:get-config", () => {
    return {
        machineId: CURRENT_MACHINE_ID,
        serverUrl: SERVER_URL,
        selectedPrinter: printerService.getSelectedPrinter(),
        version: electron_1.app.getVersion() || "1.0.0",
        platform: process.platform,
        isElectron: true,
    };
});
// Kiosk Lockdown & Fullscreen Controls
electron_1.ipcMain.handle("kiosk:get-lockdown-state", () => {
    return { ...lockdownState };
});
electron_1.ipcMain.handle("kiosk:set-lockdown-state", (_, patch) => {
    const { persist = true, ...rest } = patch || {};
    lockdownState = {
        ...lockdownState,
        ...rest,
    };
    if (persist) {
        const cfg = loadLocalConfig();
        cfg.lockdown = { ...lockdownState };
        saveLocalConfig(cfg);
    }
    applyLockdownToWindow();
    pushLog("INFO", `Lockdown updated: Kiosk=${lockdownState.kioskMode}, Fullscreen=${lockdownState.fullscreen}, OnTop=${lockdownState.alwaysOnTop}, ShortcutsBlocked=${lockdownState.blockShortcuts}`);
    return { success: true, state: { ...lockdownState } };
});
// Triggered by Master Password + 1: exits fullscreen AND temporarily disables always-on-top
electron_1.ipcMain.handle("kiosk:exit-kiosk-mode", () => {
    lockdownState = {
        ...lockdownState,
        kioskMode: false,
        fullscreen: false,
        alwaysOnTop: false,
        blockShortcuts: false,
    };
    applyLockdownToWindow();
    pushLog("WARNING", "Master+1 exit triggered: Fullscreen & Always-on-Top disabled (re-locks on next reboot).");
    return { success: true, state: { ...lockdownState } };
});
electron_1.ipcMain.handle("kiosk:quit-app", () => {
    allowAppQuit = true;
    try {
        electron_1.globalShortcut.unregisterAll();
    }
    catch { }
    pushLog("WARNING", "Staff initiated clean exit to Windows.");
    electron_1.app.quit();
    return { success: true };
});
// Wi-Fi Auto-Connect & Watchdog IPC
electron_1.ipcMain.handle("kiosk:get-wifi-status", async () => {
    const status = await (0, wifiService_1.getWifiStatus)();
    return {
        ...status,
        autoConnectEnabled: wifiAutoConnect.enabled,
        configuredSsid: wifiAutoConnect.ssid,
    };
});
electron_1.ipcMain.handle("kiosk:save-wifi-config", async (_, payload) => {
    const enabled = Boolean(payload?.enabled);
    const ssid = String(payload?.ssid || "").trim();
    const password = payload?.password ? String(payload.password) : "";
    if (ssid && (password || enabled)) {
        const profileRes = await (0, wifiService_1.saveAutoConnectWifiProfile)(ssid, password || undefined);
        if (!profileRes.success && password) {
            return { success: false, error: profileRes.error };
        }
        if (!profileRes.success && !password) {
            pushLog("WARNING", `Wi-Fi profile warning for "${ssid}": ${profileRes.error}`);
        }
    }
    wifiAutoConnect = { enabled, ssid };
    const cfg = loadLocalConfig();
    cfg.wifiAutoConnect = { ...wifiAutoConnect };
    saveLocalConfig(cfg);
    pushLog("SUCCESS", `Wi-Fi Auto-Connect ${enabled ? "ENABLED" : "DISABLED"} (SSID: "${ssid || "none"}")`);
    if (enabled && ssid) {
        await (0, wifiService_1.connectToWifi)(ssid);
    }
    const status = await (0, wifiService_1.getWifiStatus)();
    return {
        success: true,
        wifi: {
            ...status,
            autoConnectEnabled: wifiAutoConnect.enabled,
            configuredSsid: wifiAutoConnect.ssid,
        },
    };
});
electron_1.ipcMain.handle("kiosk:connect-wifi-now", async (_, ssidOverride) => {
    const target = (ssidOverride || wifiAutoConnect.ssid || "").trim();
    const res = await (0, wifiService_1.connectToWifi)(target);
    const status = await (0, wifiService_1.getWifiStatus)();
    return {
        ...res,
        wifi: {
            ...status,
            autoConnectEnabled: wifiAutoConnect.enabled,
            configuredSsid: wifiAutoConnect.ssid,
        },
    };
});
// Auto-detect Kiosk EXE Path & Setup Script Downloads
function detectKioskExePath() {
    if (electron_1.app.isPackaged) {
        return process.execPath;
    }
    const candidates = [
        path_1.default.resolve(__dirname, "../release/win-unpacked/PrintmartKiosk.exe"),
        path_1.default.resolve(process.cwd(), "release/win-unpacked/PrintmartKiosk.exe"),
        path_1.default.resolve(process.cwd(), "apps/kiosk/release/win-unpacked/PrintmartKiosk.exe"),
        path_1.default.resolve(__dirname, "../release/win-unpacked/PrintMart Kiosk.exe"),
    ];
    for (const c of candidates) {
        if (fs_1.default.existsSync(c))
            return c;
    }
    return process.execPath;
}
electron_1.ipcMain.handle("kiosk:get-setup-script-defaults", async () => {
    let username = "";
    try {
        username = os_1.default.userInfo().username || process.env.USERNAME || "";
    }
    catch {
        username = process.env.USERNAME || "";
    }
    const wifi = await (0, wifiService_1.getWifiStatus)().catch(() => ({ ssid: "", connected: false }));
    return {
        exePath: detectKioskExePath(),
        username,
        isPackaged: electron_1.app.isPackaged,
        downloadsDir: electron_1.app.getPath("downloads"),
        wifiSsid: wifiAutoConnect.ssid || wifi.ssid || "",
    };
});
electron_1.ipcMain.handle("kiosk:download-setup-script", async (_, opts) => {
    try {
        let username = opts?.username || "";
        if (!username) {
            try {
                username = os_1.default.userInfo().username || process.env.USERNAME || "";
            }
            catch {
                username = process.env.USERNAME || "";
            }
        }
        const exePath = (opts?.exePath || "").trim() || detectKioskExePath();
        const content = (0, setupScriptGenerator_1.generateSetupKioskPs1)({
            exePath,
            username,
            includeWifi: opts?.includeWifi !== false,
            wifiSsid: opts?.wifiSsid ?? wifiAutoConnect.ssid,
            wifiPassword: opts?.wifiPassword || "",
            includeAutoStart: opts?.includeAutoStart !== false,
            includeUpdates: opts?.includeUpdates !== false,
            includeNotifications: opts?.includeNotifications !== false,
            includeBackgroundApps: opts?.includeBackgroundApps !== false,
            includePower: opts?.includePower !== false,
        });
        const outDir = electron_1.app.getPath("downloads");
        const filePath = path_1.default.join(outDir, "setup-kiosk-windows.ps1");
        fs_1.default.writeFileSync(filePath, content, "utf8");
        pushLog("SUCCESS", `Generated setup script saved to ${filePath}`);
        return { success: true, filePath, filename: "setup-kiosk-windows.ps1" };
    }
    catch (err) {
        return { success: false, error: err?.message || "Failed to write setup-kiosk-windows.ps1" };
    }
});
electron_1.ipcMain.handle("kiosk:download-restore-script", async () => {
    try {
        const content = (0, setupScriptGenerator_1.generateRestoreWindowsPs1)(wifiAutoConnect.ssid || "");
        const outDir = electron_1.app.getPath("downloads");
        const filePath = path_1.default.join(outDir, "restore-windows.ps1");
        fs_1.default.writeFileSync(filePath, content, "utf8");
        pushLog("SUCCESS", `Restore script saved to ${filePath}`);
        return { success: true, filePath, filename: "restore-windows.ps1" };
    }
    catch (err) {
        return { success: false, error: err?.message || "Failed to write restore-windows.ps1" };
    }
});
electron_1.ipcMain.handle("kiosk:reveal-file", (_, filePath) => {
    if (filePath && fs_1.default.existsSync(filePath)) {
        electron_1.shell.showItemInFolder(filePath);
        return { success: true };
    }
    return { success: false };
});
electron_1.app.on("window-all-closed", () => {
    if (bgPollTimer) {
        clearTimeout(bgPollTimer);
        bgPollTimer = null;
    }
    if (keepOnTopTimer) {
        clearInterval(keepOnTopTimer);
        keepOnTopTimer = null;
    }
    if (wifiWatchdogTimer) {
        clearInterval(wifiWatchdogTimer);
        wifiWatchdogTimer = null;
    }
    try {
        electron_1.globalShortcut.unregisterAll();
    }
    catch { }
    if (staticServer) {
        try {
            staticServer.close();
        }
        catch { }
    }
    if (process.platform !== "darwin")
        electron_1.app.quit();
});
