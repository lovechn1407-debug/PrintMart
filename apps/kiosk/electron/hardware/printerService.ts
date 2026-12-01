import { execFile, spawn } from "child_process";
import util from "util";
import fs from "fs";
import path from "path";
import os from "os";
import { app } from "electron";
import { MachinePrinterStatus } from "@printmart/shared";

const execFileAsync = util.promisify(execFile);

export interface InstalledPrinterInfo {
  name: string;
  driverName: string;
  portName: string;
  isDefault: boolean;
  isVirtual: boolean;
  connection: "ONLINE" | "OFFLINE" | "DISCONNECTED";
  printerState: string;
  paperStatus: string;
  paperEmpty?: boolean | null;
  tonerStatus?: "OK" | "LOW" | "EMPTY" | "UNKNOWN";
  hardwareDisplay?: string | null;
  usbConnected?: boolean | null;
  workOffline: boolean;
  supportsColor: boolean;
  supportsDuplex: boolean;
  spoolerJobCount: number;
}

export interface SpoolerJobInfo {
  id: number;
  printerName: string;
  documentName: string;
  jobStatus: string;
  pagesPrinted: number;
  totalPages: number;
  sizeBytes: number;
  userName: string;
  submittedTime: string;
}

export interface ExtendedPrinterTelemetry extends MachinePrinterStatus {
  driverName?: string;
  portName?: string;
  isDefault?: boolean;
  isVirtual?: boolean;
  spoolerServiceRunning?: boolean;
  supportsColor?: boolean;
  supportsDuplex?: boolean;
  spoolerQueueCount?: number;
  activeJobs?: SpoolerJobInfo[];
}

export interface PrintOptions {
  jobId?: string;
  printerName?: string;
  copies: number;
  color: boolean;
  duplex: boolean;
  pageRange?: string;
  paperSize?: string;
}

export interface PrintProgressEvent {
  printedPages: number;
  totalPages: number;
  percent?: number;
  phase?: "SPOOLING" | "PRINTING" | "COMPLETED";
  spoolerJobId?: number | null;
  jobStatus?: string;
  printerName?: string;
}

export class PrinterService {
  private selectedPrinter: string = "";
  private isWindows: boolean = process.platform === "win32";
  private spoolOutputDir: string;
  private tonerBaselinePageCount: number | null = null;
  private tonerRatedYieldPages: number = 2600;
  private onLog?: (level: "INFO" | "SUCCESS" | "WARNING" | "ERROR", message: string) => void;

  constructor(
    initialPrinterName?: string,
    tonerBaselinePageCount: number | null = null,
    tonerRatedYieldPages: number = 2600
  ) {
    if (initialPrinterName) {
      this.selectedPrinter = initialPrinterName;
    }
    this.tonerBaselinePageCount =
      typeof tonerBaselinePageCount === "number" ? tonerBaselinePageCount : null;
    this.tonerRatedYieldPages =
      typeof tonerRatedYieldPages === "number" && tonerRatedYieldPages >= 100
        ? tonerRatedYieldPages
        : 2600;
    const baseDir = app ? app.getPath("userData") : path.join(os.tmpdir(), "printmart_kiosk");
    this.spoolOutputDir = path.join(baseDir, "spool_output");
    if (!fs.existsSync(this.spoolOutputDir)) {
      fs.mkdirSync(this.spoolOutputDir, { recursive: true });
    }
  }

  setTonerConfig(baselinePageCount: number | null, ratedYieldPages?: number) {
    this.tonerBaselinePageCount =
      typeof baselinePageCount === "number" && baselinePageCount >= 0
        ? baselinePageCount
        : null;
    if (typeof ratedYieldPages === "number" && ratedYieldPages >= 100) {
      this.tonerRatedYieldPages = ratedYieldPages;
    }
  }

  setLogCallback(cb: (level: "INFO" | "SUCCESS" | "WARNING" | "ERROR", message: string) => void) {
    this.onLog = cb;
  }

  private emitLog(level: "INFO" | "SUCCESS" | "WARNING" | "ERROR", message: string) {
    if (this.onLog) this.onLog(level, message);
  }

  setSelectedPrinter(printerName: string) {
    this.selectedPrinter = printerName.trim();
  }

  getSelectedPrinter(): string {
    return this.selectedPrinter;
  }

  private getSpoolerScriptPath(): string {
    const localInDir = path.join(__dirname, "spooler.ps1");
    const unpackedPath = localInDir.replace(/app\.asar([\\/])/i, "app.asar.unpacked$1");

    const diskCandidates = [
      unpackedPath,
      path.resolve(process.cwd(), "dist-electron/hardware/spooler.ps1"),
      path.resolve(process.cwd(), "electron/hardware/spooler.ps1"),
      localInDir,
    ];

    for (const candidate of diskCandidates) {
      // Never pass a virtual path inside app.asar directly to powershell.exe
      if (/app\.asar[\\/]/i.test(candidate)) continue;
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }

    // Fallback: extract from ASAR archive via Electron's fs to a real temp file on disk
    if (fs.existsSync(localInDir)) {
      const extractedPath = path.join(this.spoolOutputDir, "spooler.ps1");
      try {
        const content = fs.readFileSync(localInDir);
        fs.writeFileSync(extractedPath, content);
        return extractedPath;
      } catch {}
    }

    return unpackedPath;
  }

  private async runSpoolerCmd(args: string[], timeoutMs = 20000): Promise<string> {
    if (!this.isWindows) {
      throw new Error("Windows Print Spooler is only available on Windows OS");
    }
    const scriptPath = this.getSpoolerScriptPath();
    if (!fs.existsSync(scriptPath)) {
      throw new Error(`Spooler script missing at ${scriptPath}`);
    }
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args],
      {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
      }
    );
    return (stdout || "").trim();
  }

  async getInstalledPrinters(): Promise<InstalledPrinterInfo[]> {
    if (!this.isWindows) {
      return [];
    }
    try {
      const out = await this.runSpoolerCmd(["-Mode", "list-printers"]);
      if (!out) return [];
      const parsed = JSON.parse(out);
      const list: InstalledPrinterInfo[] = Array.isArray(parsed) ? parsed : [parsed];

      if (!this.selectedPrinter && list.length > 0) {
        const physicalDefault = list.find((p) => p.isDefault && !p.isVirtual);
        const anyPhysical = list.find((p) => !p.isVirtual);
        const winDefault = list.find((p) => p.isDefault);
        this.selectedPrinter = (physicalDefault || anyPhysical || winDefault || list[0]).name;
      }
      return list;
    } catch (err: any) {
      this.emitLog("ERROR", `Failed to list Windows printers: ${err.message}`);
      return [];
    }
  }

  async getPrinterTelemetry(printerName?: string): Promise<ExtendedPrinterTelemetry> {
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
      if (target) args.push("-PrinterName", target);
      const out = await this.runSpoolerCmd(args);
      const data = JSON.parse(out);
      if (data.printerName && !this.selectedPrinter && data.printerName !== "No Printer Connected") {
        this.selectedPrinter = data.printerName;
      }

      const lifetimePageCount: number | null =
        typeof data.lifetimePageCount === "number" && data.lifetimePageCount >= 0
          ? data.lifetimePageCount
          : null;
      const tonerStatus: "OK" | "LOW" | "EMPTY" | "UNKNOWN" =
        data.tonerStatus === "OK" || data.tonerStatus === "LOW" || data.tonerStatus === "EMPTY"
          ? data.tonerStatus
          : "UNKNOWN";

      const yieldPages = Math.max(100, this.tonerRatedYieldPages || 2600);
      let pagesUsedOnCartridge: number | null = null;
      let estimatedRemainingPercent: number | null = null;
      let blackPercent: number | null =
        typeof data?.tonerLevels?.blackPercent === "number"
          ? data.tonerLevels.blackPercent
          : null;

      if (
        lifetimePageCount !== null &&
        this.tonerBaselinePageCount !== null &&
        this.tonerBaselinePageCount >= 0
      ) {
        pagesUsedOnCartridge = Math.max(0, lifetimePageCount - this.tonerBaselinePageCount);
        estimatedRemainingPercent = Math.max(
          0,
          Math.min(100, Math.round(((yieldPages - pagesUsedOnCartridge) / yieldPages) * 100))
        );
        if (tonerStatus === "EMPTY") {
          estimatedRemainingPercent = 0;
        } else if (tonerStatus === "LOW" && estimatedRemainingPercent > 15) {
          estimatedRemainingPercent = 15;
        }
        blackPercent = estimatedRemainingPercent;
      } else if (tonerStatus === "EMPTY") {
        blackPercent = 0;
      } else if (tonerStatus === "LOW") {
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
    } catch (err: any) {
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

  async getSpoolerQueue(printerName?: string): Promise<SpoolerJobInfo[]> {
    if (!this.isWindows) return [];
    try {
      const args = ["-Mode", "get-queue"];
      const target = printerName ?? this.selectedPrinter;
      if (target) args.push("-PrinterName", target);
      const out = await this.runSpoolerCmd(args);
      if (!out || out === "null") return [];
      const parsed = JSON.parse(out);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch (err: any) {
      this.emitLog("WARNING", `Spooler queue query warning: ${err.message}`);
      return [];
    }
  }

  async cancelSpoolerJob(printerName: string, spoolerJobId: number): Promise<{ success: boolean; error?: string }> {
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
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to cancel print job" };
    }
  }

  async resetSpooler(printerName?: string): Promise<{ success: boolean; clearedErrorJobs?: number; error?: string }> {
    try {
      const target = printerName || this.selectedPrinter;
      const args = ["-Mode", "reset-spooler"];
      if (target) args.push("-PrinterName", target);
      const out = await this.runSpoolerCmd(args);
      const parsed = JSON.parse(out);
      this.emitLog(
        "INFO",
        `Spooler reset checked (${parsed.clearedErrorJobs || 0} stuck jobs cleared) on "${parsed.printerName || target || "default"}"`
      );
      return parsed;
    } catch (err: any) {
      this.emitLog("ERROR", `Reset spooler failed: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  async printTestPageBW(
    machineId: string,
    machineName: string,
    printerName?: string
  ): Promise<{
    success: boolean;
    printerName?: string;
    spoolerJobId?: number | null;
    savedOutputPath?: string;
    isVirtual?: boolean;
    error?: string;
  }> {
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
      if (target) args.push("-PrinterName", target);
      const out = await this.runSpoolerCmd(args, 30000);
      const parsed = JSON.parse(out);
      if (parsed.success) {
        const extra = parsed.savedOutputPath ? ` (Saved to ${parsed.savedOutputPath})` : "";
        this.emitLog(
          "SUCCESS",
          `B&W Test Page spooled to "${parsed.printerName}"${parsed.spoolerJobId ? ` [Spooler Job #${parsed.spoolerJobId}]` : ""}${extra}`
        );
      } else {
        this.emitLog("ERROR", `Test print failed: ${parsed.error}`);
      }
      return parsed;
    } catch (err: any) {
      const msg = err.stderr || err.message || "Failed to spool test page";
      this.emitLog("ERROR", `Test print failed: ${msg}`);
      return { success: false, error: msg };
    }
  }

  /**
   * Sends a preloaded PDF or image file to the real Windows Print Spooler
   */
  async printDocument(
    filePath: string,
    options: PrintOptions,
    onProgress: (progress: PrintProgressEvent) => void
  ): Promise<{
    success: boolean;
    spoolerJobId?: number | null;
    totalPages?: number;
    printerName?: string;
    savedOutputPath?: string;
    error?: string;
  }> {
    if (!fs.existsSync(filePath)) {
      return { success: false, error: "Cached file does not exist on disk" };
    }

    const scriptPath = this.getSpoolerScriptPath();
    if (!fs.existsSync(scriptPath)) {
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

    if (targetPrinter) args.push("-PrinterName", targetPrinter);
    if (options.jobId) args.push("-JobId", options.jobId);
    if (options.pageRange) args.push("-PageRange", options.pageRange);
    if (options.paperSize) args.push("-PaperSize", options.paperSize);

    this.emitLog(
      "INFO",
      `Spooling job ${options.jobId || ""} to "${targetPrinter || "Default"}" (${options.color ? "Color" : "B&W"}, ${options.copies || 1}x, ${options.duplex ? "Duplex" : "Simplex"}, pages: ${options.pageRange || "all"})`
    );

    return new Promise((resolve) => {
      const child = spawn("powershell.exe", args, {
        windowsHide: true,
      });

      let stdoutBuffer = "";
      let stderrBuffer = "";
      let finalResult: any = null;
      let explicitError: string | null = null;
      let totalPages = 1;

      const handleLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line) return;

        if (line.startsWith("SPOOL_INFO:")) {
          try {
            const info = JSON.parse(line.slice("SPOOL_INFO:".length));
            if (info.totalPages) totalPages = info.totalPages;
            onProgress({
              printedPages: 0,
              totalPages,
              percent: 10,
              phase: "SPOOLING",
              printerName: info.printerName,
            });
          } catch {}
        } else if (line.startsWith("SPOOL_PROGRESS:")) {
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
          } catch {}
        } else if (line.startsWith("SPOOL_RESULT:")) {
          try {
            finalResult = JSON.parse(line.slice("SPOOL_RESULT:".length));
          } catch {}
        } else if (line.startsWith("SPOOL_ERROR:")) {
          explicitError = line.slice("SPOOL_ERROR:".length);
        }
      };

      child.stdout.on("data", (chunk) => {
        stdoutBuffer += chunk.toString();
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() || "";
        for (const l of lines) handleLine(l);
      });

      child.stderr.on("data", (chunk) => {
        stderrBuffer += chunk.toString();
      });

      child.on("close", (code) => {
        if (stdoutBuffer) handleLine(stdoutBuffer);

        if (code === 0 && finalResult?.success) {
          this.emitLog(
            "SUCCESS",
            `Job ${options.jobId || ""} spooled (${finalResult.totalPages} pages x ${finalResult.copies}) to "${finalResult.printerName}"${finalResult.spoolerJobId ? ` [Spooler #${finalResult.spoolerJobId}]` : ""}`
          );
          resolve({
            success: true,
            spoolerJobId: finalResult.spoolerJobId || null,
            totalPages: finalResult.totalPages || totalPages,
            printerName: finalResult.printerName,
            savedOutputPath: finalResult.savedOutputPath || undefined,
          });
        } else {
          const errMsg =
            explicitError ||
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
