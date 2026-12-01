"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrinterService = void 0;
const child_process_1 = require("child_process");
const util_1 = __importDefault(require("util"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const os_1 = __importDefault(require("os"));
const electron_1 = require("electron");
const execFileAsync = util_1.default.promisify(child_process_1.execFile);
class PrinterService {
    selectedPrinter = "";
    isWindows = process.platform === "win32";
    spoolOutputDir;
    tonerBaselinePageCount = null;
    tonerRatedYieldPages = 2600;
    onLog;
    constructor(initialPrinterName, tonerBaselinePageCount = null, tonerRatedYieldPages = 2600) {
        if (initialPrinterName) {
            this.selectedPrinter = initialPrinterName;
        }
        this.tonerBaselinePageCount =
            typeof tonerBaselinePageCount === "number" ? tonerBaselinePageCount : null;
        this.tonerRatedYieldPages =
            typeof tonerRatedYieldPages === "number" && tonerRatedYieldPages >= 100
                ? tonerRatedYieldPages
                : 2600;
        const baseDir = electron_1.app ? electron_1.app.getPath("userData") : path_1.default.join(os_1.default.tmpdir(), "printmart_kiosk");
        this.spoolOutputDir = path_1.default.join(baseDir, "spool_output");
        if (!fs_1.default.existsSync(this.spoolOutputDir)) {
            fs_1.default.mkdirSync(this.spoolOutputDir, { recursive: true });
        }
    }
    setTonerConfig(baselinePageCount, ratedYieldPages) {
        this.tonerBaselinePageCount =
            typeof baselinePageCount === "number" && baselinePageCount >= 0
                ? baselinePageCount
                : null;
        if (typeof ratedYieldPages === "number" && ratedYieldPages >= 100) {
            this.tonerRatedYieldPages = ratedYieldPages;
        }
    }
    setLogCallback(cb) {
        this.onLog = cb;
    }
    emitLog(level, message) {
        if (this.onLog)
            this.onLog(level, message);
    }
    setSelectedPrinter(printerName) {
        this.selectedPrinter = printerName.trim();
    }
    getSelectedPrinter() {
        return this.selectedPrinter;
    }
    getSpoolerScriptPath() {
        const localInDir = path_1.default.join(__dirname, "spooler.ps1");
        const unpackedPath = localInDir.replace(/app\.asar([\\/])/i, "app.asar.unpacked$1");
        const diskCandidates = [
            unpackedPath,
            path_1.default.resolve(process.cwd(), "dist-electron/hardware/spooler.ps1"),
            path_1.default.resolve(process.cwd(), "electron/hardware/spooler.ps1"),
            localInDir,
        ];
        for (const candidate of diskCandidates) {
            // Never pass a virtual path inside app.asar directly to powershell.exe
            if (/app\.asar[\\/]/i.test(candidate))
                continue;
            if (fs_1.default.existsSync(candidate)) {
                return candidate;
            }
        }
        // Fallback: extract from ASAR archive via Electron's fs to a real temp file on disk
        if (fs_1.default.existsSync(localInDir)) {
            const extractedPath = path_1.default.join(this.spoolOutputDir, "spooler.ps1");
            try {
                const content = fs_1.default.readFileSync(localInDir);
                fs_1.default.writeFileSync(extractedPath, content);
                return extractedPath;
            }
            catch { }
        }
        return unpackedPath;
    }
    async runSpoolerCmd(args, timeoutMs = 20000) {
        if (!this.isWindows) {
            throw new Error("Windows Print Spooler is only available on Windows OS");
        }
        const scriptPath = this.getSpoolerScriptPath();
        if (!fs_1.default.existsSync(scriptPath)) {
            throw new Error(`Spooler script missing at ${scriptPath}`);
        }
        const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args], {
            timeout: timeoutMs,
            windowsHide: true,
            maxBuffer: 4 * 1024 * 1024,
        });
        return (stdout || "").trim();
    }
    async getInstalledPrinters() {
        if (!this.isWindows) {
            return [];
        }
        try {
            const out = await this.runSpoolerCmd(["-Mode", "list-printers"]);
            if (!out)
                return [];
            const parsed = JSON.parse(out);
            const list = Array.isArray(parsed) ? parsed : [parsed];
            if (!this.selectedPrinter && list.length > 0) {
                const physicalDefault = list.find((p) => p.isDefault && !p.isVirtual);
                const anyPhysical = list.find((p) => !p.isVirtual);
                const winDefault = list.find((p) => p.isDefault);
                this.selectedPrinter = (physicalDefault || anyPhysical || winDefault || list[0]).name;
            }
            return list;
        }
        catch (err) {
            this.emitLog("ERROR", `Failed to list Windows printers: ${err.message}`);
            return [];
        }
    }
    async getPrinterTelemetry(printerName) {
        const target = printerName || this.selectedPrinter || "";
        if (!this.isWindows) {
            return {
                printerName: target || "Unsupported OS (Windows Spooler Required)",
                connection: "DISCONNECTED",
                printerState: "ERROR",
                paperStatus: "NOT_SUPPORTED",
                tonerLevels: {
                    blackPercent: null,
                    cyanPercent: null,
                    magentaPercent: null,
                    yellowPercent: null,
                },
                isSimulator: false,
                updatedAt: Date.now(),
            };
        }
        try {
            const args = ["-Mode", "telemetry"];
            if (target)
                args.push("-PrinterName", target);
            const out = await this.runSpoolerCmd(args);
            const data = JSON.parse(out);
            if (data.printerName && !this.selectedPrinter && data.printerName !== "No Printer Connected") {
                this.selectedPrinter = data.printerName;
            }
            const lifetimePageCount = typeof data.lifetimePageCount === "number" && data.lifetimePageCount >= 0
                ? data.lifetimePageCount
                : null;
            const tonerStatus = data.tonerStatus === "OK" || data.tonerStatus === "LOW" || data.tonerStatus === "EMPTY"
                ? data.tonerStatus
                : "UNKNOWN";
            const yieldPages = Math.max(100, this.tonerRatedYieldPages || 2600);
            let pagesUsedOnCartridge = null;
            let estimatedRemainingPercent = null;
            let blackPercent = typeof data?.tonerLevels?.blackPercent === "number"
                ? data.tonerLevels.blackPercent
                : null;
            if (lifetimePageCount !== null &&
                this.tonerBaselinePageCount !== null &&
                this.tonerBaselinePageCount >= 0) {
                pagesUsedOnCartridge = Math.max(0, lifetimePageCount - this.tonerBaselinePageCount);
                estimatedRemainingPercent = Math.max(0, Math.min(100, Math.round(((yieldPages - pagesUsedOnCartridge) / yieldPages) * 100)));
                if (tonerStatus === "EMPTY") {
                    estimatedRemainingPercent = 0;
                }
                else if (tonerStatus === "LOW" && estimatedRemainingPercent > 15) {
                    estimatedRemainingPercent = 15;
                }
                blackPercent = estimatedRemainingPercent;
            }
            else if (tonerStatus === "EMPTY") {
                blackPercent = 0;
            }
            else if (tonerStatus === "LOW") {
                blackPercent = 10;
            }
            return {
                ...data,
                lifetimePageCount,
                tonerStatus,
                tonerLevels: {
                    blackPercent,
                    cyanPercent: data?.tonerLevels?.cyanPercent ?? null,
                    magentaPercent: data?.tonerLevels?.magentaPercent ?? null,
                    yellowPercent: data?.tonerLevels?.yellowPercent ?? null,
                },
                tonerTracker: {
                    baselinePageCount: this.tonerBaselinePageCount,
                    ratedYieldPages: yieldPages,
                    pagesUsedOnCartridge,
                    estimatedRemainingPercent,
                },
                activeJobs: Array.isArray(data.activeJobs)
                    ? data.activeJobs
                    : data.activeJobs
                        ? [data.activeJobs]
                        : [],
            };
        }
        catch (err) {
            return {
                printerName: target || "Spooler Query Error",
                connection: "DISCONNECTED",
                printerState: "ERROR",
                paperStatus: "NOT_SUPPORTED",
                tonerLevels: {
                    blackPercent: null,
                    cyanPercent: null,
                    magentaPercent: null,
                    yellowPercent: null,
                },
                isSimulator: false,
                updatedAt: Date.now(),
            };
        }
    }
    async getSpoolerQueue(printerName) {
        if (!this.isWindows)
            return [];
        try {
            const args = ["-Mode", "get-queue"];
            const target = printerName ?? this.selectedPrinter;
            if (target)
                args.push("-PrinterName", target);
            const out = await this.runSpoolerCmd(args);
            if (!out || out === "null")
                return [];
            const parsed = JSON.parse(out);
            return Array.isArray(parsed) ? parsed : [parsed];
        }
        catch (err) {
            this.emitLog("WARNING", `Spooler queue query warning: ${err.message}`);
            return [];
        }
    }
    async cancelSpoolerJob(printerName, spoolerJobId) {
        try {
            const out = await this.runSpoolerCmd([
                "-Mode",
                "cancel-job",
                "-PrinterName",
                printerName,
                "-SpoolerJobId",
                String(spoolerJobId),
            ]);
            const parsed = JSON.parse(out);
            if (parsed.success) {
                this.emitLog("WARNING", `Cancelled Windows Spooler job #${spoolerJobId} on "${printerName}"`);
            }
            return parsed;
        }
        catch (err) {
            return { success: false, error: err.message || "Failed to cancel print job" };
        }
    }
    async resetSpooler(printerName) {
        try {
            const target = printerName || this.selectedPrinter;
            const args = ["-Mode", "reset-spooler"];
            if (target)
                args.push("-PrinterName", target);
            const out = await this.runSpoolerCmd(args);
            const parsed = JSON.parse(out);
            this.emitLog("INFO", `Spooler reset checked (${parsed.clearedErrorJobs || 0} stuck jobs cleared) on "${parsed.printerName || target || "default"}"`);
            return parsed;
        }
        catch (err) {
            this.emitLog("ERROR", `Reset spooler failed: ${err.message}`);
            return { success: false, error: err.message };
        }
    }
    async printTestPageBW(machineId, machineName, printerName) {
        const target = printerName || this.selectedPrinter;
        this.emitLog("INFO", `Sending B&W diagnostic test page to "${target || "Default Printer"}"...`);
        try {
            const args = [
                "-Mode",
                "test-print-bw",
                "-MachineId",
                machineId || "UNPAIRED",
                "-MachineName",
                machineName || "PrintMart Kiosk",
                "-OutputDir",
                this.spoolOutputDir,
            ];
            if (target)
                args.push("-PrinterName", target);
            const out = await this.runSpoolerCmd(args, 30000);
            const parsed = JSON.parse(out);
            if (parsed.success) {
                const extra = parsed.savedOutputPath ? ` (Saved to ${parsed.savedOutputPath})` : "";
                this.emitLog("SUCCESS", `B&W Test Page spooled to "${parsed.printerName}"${parsed.spoolerJobId ? ` [Spooler Job #${parsed.spoolerJobId}]` : ""}${extra}`);
            }
            else {
                this.emitLog("ERROR", `Test print failed: ${parsed.error}`);
            }
            return parsed;
        }
        catch (err) {
            const msg = err.stderr || err.message || "Failed to spool test page";
            this.emitLog("ERROR", `Test print failed: ${msg}`);
            return { success: false, error: msg };
        }
    }
    /**
     * Sends a preloaded PDF or image file to the real Windows Print Spooler
     */
    async printDocument(filePath, options, onProgress) {
        if (!fs_1.default.existsSync(filePath)) {
            return { success: false, error: "Cached file does not exist on disk" };
        }
        const scriptPath = this.getSpoolerScriptPath();
        if (!fs_1.default.existsSync(scriptPath)) {
            return { success: false, error: `Spooler script missing at ${scriptPath}` };
        }
        const targetPrinter = options.printerName || this.selectedPrinter;
        const args = [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            scriptPath,
            "-Mode",
            "print-file",
            "-FilePath",
            filePath,
            "-Copies",
            String(Math.max(1, options.copies || 1)),
            "-Color",
            options.color ? "true" : "false",
            "-Duplex",
            options.duplex ? "true" : "false",
            "-OutputDir",
            this.spoolOutputDir,
        ];
        if (targetPrinter)
            args.push("-PrinterName", targetPrinter);
        if (options.jobId)
            args.push("-JobId", options.jobId);
        if (options.pageRange)
            args.push("-PageRange", options.pageRange);
        if (options.paperSize)
            args.push("-PaperSize", options.paperSize);
        this.emitLog("INFO", `Spooling job ${options.jobId || ""} to "${targetPrinter || "Default"}" (${options.color ? "Color" : "B&W"}, ${options.copies || 1}x, ${options.duplex ? "Duplex" : "Simplex"}, pages: ${options.pageRange || "all"})`);
        return new Promise((resolve) => {
            const child = (0, child_process_1.spawn)("powershell.exe", args, {
                windowsHide: true,
            });
            let stdoutBuffer = "";
            let stderrBuffer = "";
            let finalResult = null;
            let explicitError = null;
            let totalPages = 1;
            const handleLine = (rawLine) => {
                const line = rawLine.trim();
                if (!line)
                    return;
                if (line.startsWith("SPOOL_INFO:")) {
                    try {
                        const info = JSON.parse(line.slice("SPOOL_INFO:".length));
                        if (info.totalPages)
                            totalPages = info.totalPages;
                        onProgress({
                            printedPages: 0,
                            totalPages,
                            percent: 10,
                            phase: "SPOOLING",
                            printerName: info.printerName,
                        });
                    }
                    catch { }
                }
                else if (line.startsWith("SPOOL_PROGRESS:")) {
                    try {
                        const prog = JSON.parse(line.slice("SPOOL_PROGRESS:".length));
                        totalPages = prog.totalPages || totalPages;
                        onProgress({
                            printedPages: Number(prog.printedPages || 0),
                            totalPages,
                            percent: typeof prog.percent === "number" ? prog.percent : undefined,
                            phase: prog.phase || "PRINTING",
                            spoolerJobId: prog.spoolerJobId || null,
                            jobStatus: prog.jobStatus,
                            printerName: prog.printerName,
                        });
                    }
                    catch { }
                }
                else if (line.startsWith("SPOOL_RESULT:")) {
                    try {
                        finalResult = JSON.parse(line.slice("SPOOL_RESULT:".length));
                    }
                    catch { }
                }
                else if (line.startsWith("SPOOL_ERROR:")) {
                    explicitError = line.slice("SPOOL_ERROR:".length);
                }
            };
            child.stdout.on("data", (chunk) => {
                stdoutBuffer += chunk.toString();
                const lines = stdoutBuffer.split(/\r?\n/);
                stdoutBuffer = lines.pop() || "";
                for (const l of lines)
                    handleLine(l);
            });
            child.stderr.on("data", (chunk) => {
                stderrBuffer += chunk.toString();
            });
            child.on("close", (code) => {
                if (stdoutBuffer)
                    handleLine(stdoutBuffer);
                if (code === 0 && finalResult?.success) {
                    this.emitLog("SUCCESS", `Job ${options.jobId || ""} spooled (${finalResult.totalPages} pages x ${finalResult.copies}) to "${finalResult.printerName}"${finalResult.spoolerJobId ? ` [Spooler #${finalResult.spoolerJobId}]` : ""}`);
                    resolve({
                        success: true,
                        spoolerJobId: finalResult.spoolerJobId || null,
                        totalPages: finalResult.totalPages || totalPages,
                        printerName: finalResult.printerName,
                        savedOutputPath: finalResult.savedOutputPath || undefined,
                    });
                }
                else {
                    const errMsg = explicitError ||
                        stderrBuffer.trim() ||
                        `Windows spooler exited with code ${code}`;
                    this.emitLog("ERROR", `Job ${options.jobId || ""} spool failed: ${errMsg}`);
                    resolve({
                        success: false,
                        error: errMsg,
                    });
                }
            });
            child.on("error", (err) => {
                this.emitLog("ERROR", `Failed to invoke Windows spooler: ${err.message}`);
                resolve({
                    success: false,
                    error: err.message,
                });
            });
        });
    }
}
exports.PrinterService = PrinterService;
