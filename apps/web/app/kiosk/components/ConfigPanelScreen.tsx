"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ShieldCheck,
  Printer,
  ArrowLeft,
  RotateCw,
  AlertCircle,
  KeyRound,
  Activity,
  Sliders,
  RotateCcw,
  Trash2,
  ListChecks,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from "lucide-react";
import { database, ref, onValue, set, get } from "@/lib/firebase";
import { GuillocheAura } from "./GuillocheAura";
import { NoticeModal } from "./NoticeModal";

interface ConfigPanelScreenProps {
  machineId: string;
  machineName: string;
  onExit: () => void;
  onUpdateMachine: (newId: string, newName: string) => void;
  onUnpair?: () => void;
}

interface LogEntry {
  id: string;
  timestamp: string;
  level: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
  message: string;
}

export function ConfigPanelScreen({
  machineId,
  machineName,
  onExit,
  onUpdateMachine,
  onUnpair,
}: ConfigPanelScreenProps) {
  const [activeTab, setActiveTab] = useState<"identity" | "hardware" | "jobs" | "logs">("hardware");

  const hasElectron = typeof window !== "undefined" && Boolean((window as any).kioskApi);

  const [currentId, setCurrentId] = useState<string>(machineId);
  const [nameInput, setNameInput] = useState<string>(machineName);
  const [locationInput, setLocationInput] = useState<string>("Not Assigned");
  const [autoPairPolicy, setAutoPairPolicy] = useState<boolean>(true);
  const [pairCodeInput, setPairCodeInput] = useState<string>("");

  const [modalNotice, setModalNotice] = useState<{
    isOpen: boolean;
    type: "error" | "success" | "info";
    title: string;
    message: string;
  }>({
    isOpen: false,
    type: "info",
    title: "Notice",
    message: "",
  });

  // Real Printer Telemetry (Zero fake readings)
  const [printerData, setPrinterData] = useState<any>({
    connection: "DISCONNECTED",
    printerName: hasElectron ? "Detecting Windows Printer..." : "No Electron Spooler Attached",
    driverName: "",
    portName: "",
    isVirtual: false,
    spoolerServiceRunning: null,
    printerState: "UNKNOWN",
    paperStatus: "NOT_SUPPORTED",
    supportsColor: false,
    supportsDuplex: false,
    tonerLevels: {
      blackPercent: null,
      cyanPercent: null,
      magentaPercent: null,
      yellowPercent: null,
    },
    spoolerQueueCount: 0,
    activeJobs: [],
    updatedAt: null,
  });

  const [installedPrinters, setInstalledPrinters] = useState<any[]>([]);
  const [spoolerQueue, setSpoolerQueue] = useState<any[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState<boolean>(false);
  const [testPrinting, setTestPrinting] = useState<boolean>(false);

  // Real PrintMart Print Jobs
  const [printJobs, setPrintJobs] = useState<any[]>([]);
  const [jobFilter, setJobFilter] = useState<"all" | "kiosk" | "paid" | "completed">("all");

  // Real Diagnostic Logs
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: "init_0",
      timestamp: new Date().toLocaleTimeString(),
      level: "INFO",
      message: hasElectron
        ? `Diagnostics initialized in Electron Kiosk Terminal (ID: ${machineId || "UNPAIRED"})`
        : `Diagnostics initialized in Web Preview (ID: ${machineId || "UNPAIRED"})`,
    },
  ]);

  const addLog = useCallback((level: "INFO" | "SUCCESS" | "WARNING" | "ERROR", message: string) => {
    const newEntry: LogEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString(),
      level,
      message,
    };
    setLogs((prev) => [newEntry, ...prev].slice(0, 150));
  }, []);

  const refreshHardwareTelemetry = useCallback(async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi) return;

    setLoadingPrinters(true);
    try {
      const [printers, telemetry, queue] = await Promise.all([
        kioskApi.getPrinters?.() || [],
        kioskApi.getPrinterStatus?.(),
        kioskApi.getSpoolerQueue?.() || [],
      ]);

      if (Array.isArray(printers)) setInstalledPrinters(printers);
      if (telemetry) setPrinterData(telemetry);
      if (Array.isArray(queue)) setSpoolerQueue(queue);
    } catch (err: any) {
      addLog("ERROR", `Hardware query failed: ${err.message}`);
    } finally {
      setLoadingPrinters(false);
    }
  }, [addLog]);

  useEffect(() => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi) return;
    refreshHardwareTelemetry();
    const unsubLog = kioskApi.onSpoolerLog?.((entry: LogEntry) => {
      setLogs((prev) => [entry, ...prev].slice(0, 150));
    });
    const unsubTel = kioskApi.onPrinterTelemetry?.((tel: any) => {
      if (tel) {
        setPrinterData(tel);
        if (Array.isArray(tel.activeJobs)) setSpoolerQueue(tel.activeJobs);
      }
    });
    return () => {
      if (typeof unsubLog === "function") unsubLog();
      if (typeof unsubTel === "function") unsubTel();
    };
  }, [refreshHardwareTelemetry]);

  useEffect(() => {
    const jobsRef = ref(database, "printJobs");
    const unsubJobs = onValue(jobsRef, (snap) => {
      if (snap.exists()) {
        const val = snap.val();
        const list = Object.entries(val)
          .map(([id, j]: [string, any]) => ({ ...j, jobId: j.jobId || id }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setPrintJobs(list);
      } else {
        setPrintJobs([]);
      }
    });

    let unsubMach = () => {};
    let unsubPrinter = () => {};

    if (currentId) {
      unsubMach = onValue(ref(database, `machines/${currentId}`), (snap) => {
        if (snap.exists()) {
          const val = snap.val();
          if (val.name) setNameInput(val.name);
          if (val.location) setLocationInput(val.location);
          if (val.autoPairEnabled !== undefined) setAutoPairPolicy(val.autoPairEnabled !== false);
        }
      });

      if (!hasElectron) {
        unsubPrinter = onValue(ref(database, `machinePrinterStatus/${currentId}`), (snap) => {
          if (snap.exists()) {
            const val = snap.val();
            setPrinterData((prev: any) => ({ ...prev, ...val }));
            if (Array.isArray(val.activeJobs)) setSpoolerQueue(val.activeJobs);
          }
        });
      }
    }

    return () => {
      unsubJobs();
      unsubMach();
      unsubPrinter();
    };
  }, [currentId, hasElectron]);

  const handleSelectPrinter = async (printerName: string) => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.setSelectedPrinter) return;
    setLoadingPrinters(true);
    try {
      const tel = await kioskApi.setSelectedPrinter(printerName);
      if (tel) setPrinterData(tel);
      await refreshHardwareTelemetry();
      setModalNotice({
        isOpen: true,
        type: "success",
        title: "Printer Connected",
        message: `Kiosk Spooler bound to "${printerName}".`,
      });
    } finally {
      setLoadingPrinters(false);
    }
  };

  const handleTestPrint = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.runTestPrint) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Electron Kiosk Required",
        message: "Real Black & White test printing is only supported inside the Electron Kiosk Desktop App connected to Windows Print Spooler.",
      });
      return;
    }

    setTestPrinting(true);
    try {
      const res = await kioskApi.runTestPrint(nameInput || machineName);
      await refreshHardwareTelemetry();
      if (res?.success) {
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "B&W Test Page Spooled",
          message: `Black & White test page sent to "${res.printerName}"${res.spoolerJobId ? ` (Spooler Job #${res.spoolerJobId})` : ""}.`,
        });
      } else {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Test Print Failed",
          message: res?.error || "Printer rejected the test print job.",
        });
      }
    } finally {
      setTestPrinting(false);
    }
  };

  const handleResetPrinter = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.resetSpooler) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Electron Kiosk Required",
        message: "Spooler control requires the Electron Kiosk Desktop App.",
      });
      return;
    }
    const res = await kioskApi.resetSpooler();
    if (res?.telemetry) setPrinterData(res.telemetry);
    await refreshHardwareTelemetry();
    setModalNotice({
      isOpen: true,
      type: "success",
      title: "Spooler Refreshed",
      message: `Windows Print Spooler verified (${res?.clearedErrorJobs || 0} stuck jobs cleared).`,
    });
  };

  const handlePairWithCode = async () => {
    const code = pairCodeInput.trim();
    if (!code) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Code Required",
        message: "Please enter the 6-digit Pair Code from Admin Vending Machines.",
      });
      return;
    }

    try {
      const snap = await get(ref(database, "machines"));
      if (!snap.exists()) {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "No Machines Found",
          message: "No vending machines registered in database.",
        });
        return;
      }

      const allMachines = snap.val();
      let matchedMachine: any = null;
      for (const [id, m] of Object.entries(allMachines)) {
        const mach = m as any;
        if (mach.pairCode === code || id === code || mach.machineId === code) {
          matchedMachine = { ...mach, machineId: id };
          break;
        }
      }

      if (matchedMachine) {
        setCurrentId(matchedMachine.machineId);
        setNameInput(matchedMachine.name || "Kiosk Machine");
        setLocationInput(matchedMachine.location || "Campus");
        onUpdateMachine(matchedMachine.machineId, matchedMachine.name || "Kiosk Machine");
        if (typeof window !== "undefined") {
          localStorage.setItem("kiosk_pair_code", matchedMachine.pairCode || code);
          localStorage.setItem("kiosk_machine_id", matchedMachine.machineId);
          localStorage.setItem("kiosk_machine_name", matchedMachine.name || "Kiosk Machine");
        }
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Paired Successfully",
          message: `Paired with "${matchedMachine.name}" (${matchedMachine.machineId}).`,
        });
        addLog("SUCCESS", `Paired with machine: ${matchedMachine.name}`);
        setPairCodeInput("");
      } else {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Invalid Pair Code",
          message: "Code does not match any registered machine.",
        });
        addLog("WARNING", `Failed pairing attempt with code: ${code}`);
      }
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Connection Error",
        message: err.message,
      });
    }
  };

  const handleClearOverlay = async () => {
    try {
      if (currentId) {
        await set(ref(database, `overlays/machines/${currentId}`), {
          active: false,
          updatedAt: Date.now(),
        });
      }
      await set(ref(database, "overlays/global"), {
        active: false,
        updatedAt: Date.now(),
      });
      setModalNotice({
        isOpen: true,
        type: "success",
        title: "Overlay Removed",
        message: "Remote overlay cleared.",
      });
      addLog("SUCCESS", "Remote overlay removed.");
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Clear Failed",
        message: err.message || "Failed to remove overlay",
      });
    }
  };

  const isPrinterOnline = printerData.connection === "ONLINE" &&
    printerData.printerState !== "ERROR" &&
    printerData.printerState !== "OUT_OF_PAPER" &&
    printerData.printerState !== "PAPER_JAM";

  const filteredJobs = printJobs.filter((j) => {
    if (jobFilter === "kiosk") return j.machineId === currentId;
    if (jobFilter === "paid") return j.payment?.status === "PAID" && j.printing?.status !== "COMPLETED";
    if (jobFilter === "completed") return j.printing?.status === "COMPLETED" || j.printing?.status === "FAILED";
    return true;
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#fbf9f3] text-neutral-900 selection:bg-yellow-200 selection:text-neutral-900 relative overflow-x-hidden select-none font-sans">
      <header className="sticky top-0 z-50 bg-gradient-to-b from-[#f7d968] via-[#f8dc72] to-[#fae07c] backdrop-blur-md border-b border-amber-300/30 px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-neutral-900 text-white flex items-center justify-center shadow-xs shrink-0 border-0">
            <ShieldCheck className="w-4 h-4 text-amber-300" />
          </div>
          <div className="flex flex-col">
            <span className="font-extrabold text-base sm:text-lg text-neutral-950 tracking-tight leading-tight">
              Print<span className="text-[#0c831f]">Mart</span> Diagnostics
            </span>
            <span className="text-[10px] font-semibold text-neutral-700 leading-none">
              {hasElectron ? "Electron Spooler Connected" : "Live Cloud Telemetry"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-2 bg-white/75 px-3 py-1 rounded-full text-xs font-semibold text-neutral-800 shadow-2xs">
            <span
              className={`w-2 h-2 rounded-full ${
                isPrinterOnline ? "bg-[#0c831f] animate-pulse" : "bg-rose-500"
              }`}
            />
            <span>{printerData.connection || "DISCONNECTED"}</span>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold text-xs rounded-xl shadow-xs transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer border-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-amber-300" />
            <span>Return to Kiosk</span>
          </button>
        </div>
      </header>

      <GuillocheAura />

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 z-10 relative space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
              Terminal Configuration &amp; Real Spooler Diagnostics
            </h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Terminal: <strong className="text-neutral-800">{nameInput}</strong> • ID:{" "}
              <code className="font-mono bg-neutral-100 px-1.5 py-0.5 rounded text-[11px]">
                {currentId || "UNPAIRED"}
              </code>
            </p>
          </div>
        </div>

        <div className="bg-neutral-200/70 p-1 rounded-2xl flex gap-1 border-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("hardware")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border-0 whitespace-nowrap ${
              activeTab === "hardware" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            <Printer className="w-4 h-4 text-[#0c831f]" />
            <span>Printer &amp; Spooler</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("jobs")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border-0 whitespace-nowrap ${
              activeTab === "jobs" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            <ListChecks className="w-4 h-4 text-[#0c831f]" />
            <span>Print Jobs ({printJobs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("identity")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border-0 whitespace-nowrap ${
              activeTab === "identity" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            <Sliders className="w-4 h-4 text-[#0c831f]" />
            <span>Identity &amp; Pairing</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border-0 whitespace-nowrap ${
              activeTab === "logs" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            <Activity className="w-4 h-4 text-[#0c831f]" />
            <span>Logs ({logs.length})</span>
          </button>
        </div>

        {/* ════ TAB 1: REAL PRINTER CONNECTION & TELEMETRY ════ */}
        {activeTab === "hardware" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900">
                    Printer Connection &amp; Spooler Status
                  </h2>
                  <p className="text-xs text-neutral-600 mt-0.5 font-medium">
                    Active Printer: <strong className="text-neutral-900">{printerData.printerName}</strong>
                  </p>
                  {printerData.driverName && (
                    <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                      Driver: {printerData.driverName} • Port: {printerData.portName || "N/A"}
                    </p>
                  )}
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase px-3 py-1.5 rounded-full self-start sm:self-auto ${
                    isPrinterOnline ? "bg-emerald-50 text-[#0c831f]" : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {isPrinterOnline ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                  <span>
                    {printerData.connection} • {printerData.printerState}
                  </span>
                </span>
              </div>

              {!hasElectron && (
                <div className="p-3.5 rounded-xl bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Opened in browser mode. Use the <strong>PrintMart Electron Kiosk App</strong> for direct Windows Print Spooler connection and B&amp;W test printing. Showing real synced telemetry from the paired Electron agent below.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Connection Status
                  </span>
                  <span className={`text-sm font-extrabold block ${printerData.connection === "ONLINE" ? "text-[#0c831f]" : "text-rose-600"}`}>
                    {printerData.connection || "DISCONNECTED"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Paper Empty
                  </span>
                  <span
                    className={`text-sm font-extrabold block ${
                      printerData.paperEmpty === true || printerData.paperStatus === "EMPTY"
                        ? "text-rose-600"
                        : printerData.paperEmpty === false || printerData.paperStatus === "OK"
                        ? "text-[#0c831f]"
                        : "text-neutral-600"
                    }`}
                  >
                    {printerData.paperEmpty === true || printerData.paperStatus === "EMPTY"
                      ? "YES (No Paper)"
                      : printerData.paperEmpty === false || printerData.paperStatus === "OK"
                      ? "NO (Loaded)"
                      : "Not Reported"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Toner / Ink Status
                  </span>
                  <span
                    className={`text-sm font-extrabold block ${
                      printerData.tonerStatus === "EMPTY"
                        ? "text-rose-600"
                        : printerData.tonerStatus === "LOW" || printerData.printerState === "TONER_LOW"
                        ? "text-amber-600"
                        : printerData.tonerStatus === "OK"
                        ? "text-[#0c831f]"
                        : "text-neutral-700"
                    }`}
                  >
                    {printerData.tonerStatus === "EMPTY"
                      ? "REPLACE TONER"
                      : printerData.tonerStatus === "LOW" || printerData.printerState === "TONER_LOW"
                      ? "LOW TONER ALERT"
                      : printerData.tonerLevels?.blackPercent != null
                      ? `${printerData.tonerLevels.blackPercent}% Left`
                      : printerData.tonerStatus === "OK"
                      ? "OK (No Low Alert)"
                      : "Not Reported"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Printer LCD Display
                  </span>
                  <span className="text-sm font-extrabold text-neutral-900 block truncate">
                    {printerData.hardwareDisplay || printerData.printerState || "UNKNOWN"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Lifetime Page Count
                  </span>
                  <span className="text-sm font-extrabold text-neutral-900 block">
                    {typeof printerData.lifetimePageCount === "number"
                      ? `${printerData.lifetimePageCount.toLocaleString()} pages`
                      : "N/A"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    OS Spooler Queue
                  </span>
                  <span className="text-sm font-extrabold text-neutral-900 block">
                    {spoolerQueue.length} Active {spoolerQueue.length === 1 ? "Job" : "Jobs"}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleTestPrint}
                  disabled={testPrinting || !hasElectron}
                  className="py-2.5 px-5 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold rounded-xl text-xs sm:text-sm flex items-center gap-2 shadow-xs transition-all active:scale-98 disabled:opacity-50 cursor-pointer border-0"
                >
                  <Printer className="w-4 h-4" />
                  <span>{testPrinting ? "Spooling B&W Test Page..." : "Test Print Page (Black & White)"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetPrinter}
                  disabled={!hasElectron}
                  className="py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 disabled:opacity-50 cursor-pointer border-0"
                >
                  <RotateCcw className="w-4 h-4 text-neutral-600" />
                  <span>Reset Spooler</span>
                </button>

                {hasElectron && (
                  <button
                    type="button"
                    onClick={refreshHardwareTelemetry}
                    className="py-2.5 px-4 bg-neutral-900 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 ml-auto cursor-pointer border-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingPrinters ? "animate-spin" : ""}`} />
                    <span>Refresh</span>
                  </button>
                )}
              </div>
            </div>

            {hasElectron && installedPrinters.length > 0 && (
              <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
                <h3 className="font-bold text-sm text-neutral-900">
                  Detected Windows Printers ({installedPrinters.length})
                </h3>
                <div className="space-y-2">
                  {installedPrinters.map((pr) => {
                    const isSelected = pr.name === printerData.printerName;
                    return (
                      <div key={pr.name} className="p-3 rounded-xl bg-neutral-50 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-neutral-900 block truncate">{pr.name}</span>
                          <span className="text-[11px] text-neutral-500 font-mono">
                            {pr.connection} ({pr.printerState}) • Port: {pr.portName}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectPrinter(pr.name)}
                          disabled={isSelected}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border-0 ${
                            isSelected ? "bg-[#0c831f] text-white" : "bg-neutral-900 text-white"
                          }`}
                        >
                          {isSelected ? "Active" : "Connect"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ════ TAB 2: REAL PRINT JOBS ════ */}
        {activeTab === "jobs" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-neutral-900">Real Print Jobs ({filteredJobs.length})</h2>
                  <p className="text-xs text-neutral-500">Live PrintMart jobs synced from Firebase RTDB</p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: "all", label: "All" },
                    { id: "kiosk", label: "This Kiosk" },
                    { id: "paid", label: "Paid / Pending" },
                    { id: "completed", label: "Completed / Failed" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setJobFilter(f.id as any)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border-0 ${
                        jobFilter === f.id ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredJobs.length === 0 ? (
                <div className="p-6 rounded-xl bg-neutral-50 text-center text-xs text-neutral-500">
                  No real print jobs matching this filter.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredJobs.map((job) => {
                    const pStatus = job.printing?.status || "QUEUED";
                    const payStatus = job.payment?.status || "PENDING";
                    const isColor = String(job.configuration?.colorMode || "").toLowerCase() === "color";
                    return (
                      <div key={job.jobId} className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <code className="text-[11px] font-mono font-bold bg-neutral-200/70 px-1.5 py-0.5 rounded">
                            {job.jobId}
                          </code>
                          <span className="text-xs font-bold text-neutral-900 truncate">{job.documentName}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-[#0c831f]">
                            {payStatus}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                            {pStatus}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-600">
                          {isColor ? "Color" : "B&W"} • {job.configuration?.totalPagesToPrint || 1} pages × {job.configuration?.copies || 1} copies
                          {job.printing?.spoolerJobId ? ` • Spooler #${job.printing.spoolerJobId}` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ════ TAB 3: IDENTITY & PAIRING ════ */}
        {activeTab === "identity" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0c831f]" />
                    Vending Machine Identity
                  </h2>
                </div>
                <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg">
                  Controlled by Admin
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase block">Machine Name</span>
                  <p className="text-sm font-extrabold text-neutral-900">{nameInput || machineName}</p>
                </div>
                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase block">Location</span>
                  <p className="text-sm font-semibold text-neutral-800">{locationInput}</p>
                </div>
                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase block">Machine ID</span>
                  <p className="text-xs font-mono font-bold text-neutral-800">{currentId || "UNPAIRED"}</p>
                </div>
                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase block">Auto-Pair</span>
                  <p className="text-xs font-bold text-emerald-700">{autoPairPolicy ? "Enabled" : "Strict Pair Code"}</p>
                </div>
              </div>
              {onUnpair && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm("Unpair this terminal?")) {
                      localStorage.removeItem("kiosk_pair_code");
                      localStorage.removeItem("kiosk_machine_id");
                      localStorage.removeItem("kiosk_machine_name");
                      onUnpair();
                    }
                  }}
                  className="py-2 px-3.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer border-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Unpair Terminal</span>
                </button>
              )}
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0c831f]" />
                <h2 className="font-bold text-base text-neutral-900">Pair Terminal with Admin Code</h2>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 max-w-md">
                <input
                  type="text"
                  value={pairCodeInput}
                  onChange={(e) => setPairCodeInput(e.target.value.trim())}
                  placeholder="Enter 6-Digit Pair Code"
                  className="flex-1 text-xs sm:text-sm font-mono font-bold tracking-widest px-3.5 py-2.5 rounded-xl bg-neutral-100 border-0 focus:outline-none focus:ring-2 focus:ring-[#0c831f]"
                />
                <button
                  type="button"
                  onClick={handlePairWithCode}
                  className="py-2.5 px-5 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold rounded-xl text-xs cursor-pointer border-0"
                >
                  Verify &amp; Pair
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
              <button
                type="button"
                onClick={handleClearOverlay}
                className="w-full py-2.5 px-4 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl cursor-pointer border-0 flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Clear Active Overlay from Kiosk</span>
              </button>
            </div>
          </div>
        )}

        {/* ════ TAB 4: LOGS ════ */}
        {activeTab === "logs" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex items-center justify-between pb-1">
                <h2 className="font-bold text-base text-neutral-900">Real-Time Spooler Logs</h2>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-xs font-semibold text-neutral-600 bg-neutral-100 px-3 py-1.5 rounded-lg border-0 cursor-pointer"
                >
                  Clear Logs
                </button>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {logs.map((log) => (
                  <div key={log.id} className="p-3 rounded-xl bg-neutral-50 flex items-start gap-3 text-xs">
                    <span className="text-neutral-400 shrink-0 font-mono text-[11px]">{log.timestamp}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] shrink-0 font-mono bg-neutral-200 text-neutral-700">
                      {log.level}
                    </span>
                    <span className="text-neutral-800 flex-1 font-mono break-all">{log.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <NoticeModal
        isOpen={modalNotice.isOpen}
        type={modalNotice.type}
        title={modalNotice.title}
        message={modalNotice.message}
        onClose={() => setModalNotice((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}
