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
  Server,
  Play,
  RefreshCw,
  Wifi,
  Maximize2,
  Minimize2,
  Lock,
  Unlock,
  LogOut,
  Pin,
  Download,
  FolderOpen,
  FileCode2,
} from "lucide-react";
import { database, ref, onValue, set, get } from "../firebase";
import { GuillocheAura } from "../components/GuillocheAura";
import { NoticeModal } from "../components/NoticeModal";

interface ConfigPanelScreenProps {
  machineId: string;
  machineName: string;
  masterCode?: string;
  onExit: () => void;
  onUpdateMachine: (newId: string, newName: string) => void;
  onUnpair?: () => void;
  onTriggerPrintJob?: (jobDetails: any) => void;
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
  masterCode = "998877",
  onExit,
  onUpdateMachine,
  onUnpair,
  onTriggerPrintJob,
}: ConfigPanelScreenProps) {
  const [activeTab, setActiveTab] = useState<"identity" | "hardware" | "lockdown" | "jobs" | "logs">("hardware");

  // Kiosk Lockdown & Wi-Fi Auto-Connect State
  const [lockdownState, setLockdownState] = useState({
    kioskMode: true,
    fullscreen: true,
    alwaysOnTop: true,
    blockShortcuts: true,
    blockContextMenu: true,
  });
  const [wifiStatus, setWifiStatus] = useState<{
    supported?: boolean;
    connected?: boolean;
    ssid?: string;
    signal?: string;
    state?: string;
    autoConnectEnabled?: boolean;
    configuredSsid?: string;
  }>({});
  const [wifiSsidInput, setWifiSsidInput] = useState<string>("");
  const [wifiPasswordInput, setWifiPasswordInput] = useState<string>("");
  const [wifiAutoEnabled, setWifiAutoEnabled] = useState<boolean>(false);
  const [savingWifi, setSavingWifi] = useState<boolean>(false);
  const [connectingWifi, setConnectingWifi] = useState<boolean>(false);

  // Auto-Detected Windows Setup Script (.ps1) State
  const [scriptExePath, setScriptExePath] = useState<string>("");
  const [scriptUsername, setScriptUsername] = useState<string>("");
  const [scriptIsPackaged, setScriptIsPackaged] = useState<boolean>(false);
  const [scriptOpts, setScriptOpts] = useState({
    includeWifi: true,
    includeAutoStart: true,
    includeUpdates: true,
    includeNotifications: true,
    includeBackgroundApps: true,
    includePower: true,
  });
  const [downloadingScript, setDownloadingScript] = useState<boolean>(false);
  const [downloadingRestore, setDownloadingRestore] = useState<boolean>(false);
  const [lastSavedScriptPath, setLastSavedScriptPath] = useState<string>("");

  const exitCodePreview = /^\d+$/.test(String(masterCode || "").trim())
    ? String(Number(String(masterCode).trim()) + 1).padStart(String(masterCode).trim().length, "0")
    : "998878";

  const hasElectron = typeof window !== "undefined" && Boolean((window as any).kioskApi);

  // Machine Identity State
  const [currentId, setCurrentId] = useState<string>(machineId);
  const [nameInput, setNameInput] = useState<string>(machineName);
  const [locationInput, setLocationInput] = useState<string>("Not Assigned");
  const [autoPairPolicy, setAutoPairPolicy] = useState<boolean>(true);
  const [pairCodeInput, setPairCodeInput] = useState<string>("");
  const [serverUrlInput, setServerUrlInput] = useState<string>("");
  const [savingServerUrl, setSavingServerUrl] = useState<boolean>(false);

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

  // Real Printer Telemetry & Installed Printers State (No fake defaults)
  const [printerData, setPrinterData] = useState<any>({
    connection: "DISCONNECTED",
    printerName: hasElectron ? "Detecting Windows Printer..." : "Browser Preview (No Spooler)",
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
    isSimulator: false,
    updatedAt: null,
  });

  const [installedPrinters, setInstalledPrinters] = useState<any[]>([]);
  const [spoolerQueue, setSpoolerQueue] = useState<any[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState<boolean>(false);
  const [testPrinting, setTestPrinting] = useState<boolean>(false);
  const [resettingSpooler, setResettingSpooler] = useState<boolean>(false);
  const [tonerYieldInput, setTonerYieldInput] = useState<string>("2600");
  const [resettingToner, setResettingToner] = useState<boolean>(false);

  // Real PrintMart Jobs from Firebase RTDB
  const [printJobs, setPrintJobs] = useState<any[]>([]);
  const [jobFilter, setJobFilter] = useState<"all" | "kiosk" | "paid" | "completed">("all");

  // Real Diagnostic Logs State
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: "init_0",
      timestamp: new Date().toLocaleTimeString(),
      level: "INFO",
      message: hasElectron
        ? `Diagnostics opened on Electron Desktop Terminal (ID: ${machineId || "UNPAIRED"})`
        : `Diagnostics opened in Web Browser mode (ID: ${machineId || "UNPAIRED"})`,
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

  // Load real Electron config, printers, spooler queue, and live logs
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

    kioskApi.getConfig?.().then((cfg: any) => {
      if (cfg?.serverUrl) setServerUrlInput(cfg.serverUrl);
    }).catch(() => {});

    kioskApi.getLockdownState?.().then((st: any) => {
      if (st) setLockdownState(st);
    }).catch(() => {});

    kioskApi.getWifiStatus?.().then((wf: any) => {
      if (wf) {
        setWifiStatus(wf);
        setWifiAutoEnabled(Boolean(wf.autoConnectEnabled));
        setWifiSsidInput(wf.configuredSsid || wf.ssid || "");
      }
    }).catch(() => {});

    kioskApi.getSetupScriptDefaults?.().then((defs: any) => {
      if (defs) {
        setScriptExePath(defs.exePath || "");
        setScriptUsername(defs.username || "");
        setScriptIsPackaged(Boolean(defs.isPackaged));
        if (defs.wifiSsid) {
          setWifiSsidInput((prev) => prev || defs.wifiSsid);
        }
      }
    }).catch(() => {});

    const unsubLock = kioskApi.onLockdownState?.((st: any) => {
      if (st) setLockdownState(st);
    });

    kioskApi.getLogs?.().then((buffered: LogEntry[]) => {
      if (Array.isArray(buffered) && buffered.length > 0) {
        setLogs(buffered);
      }
    }).catch(() => {});

    refreshHardwareTelemetry();

    const unsubLog = kioskApi.onSpoolerLog?.((entry: LogEntry) => {
      setLogs((prev) => [entry, ...prev].slice(0, 150));
    });

    const unsubTel = kioskApi.onPrinterTelemetry?.((tel: any) => {
      if (tel) {
        setPrinterData(tel);
        if (tel.tonerTracker?.ratedYieldPages) {
          setTonerYieldInput((prev) => prev || String(tel.tonerTracker.ratedYieldPages));
        }
        if (Array.isArray(tel.activeJobs)) {
          setSpoolerQueue(tel.activeJobs);
        }
      }
    });

    return () => {
      if (typeof unsubLock === "function") unsubLock();
      if (typeof unsubLog === "function") unsubLog();
      if (typeof unsubTel === "function") unsubTel();
    };
  }, [refreshHardwareTelemetry]);

  // Load Machine Info & Real Print Jobs from Firebase RTDB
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
            setPrinterData((prev: any) => ({ ...prev, ...snap.val() }));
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

  // Select Active Windows Printer in Electron Spooler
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
        message: `Kiosk Spooler is now bound to "${printerName}".`,
      });
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Selection Failed",
        message: err.message || "Could not bind selected printer.",
      });
    } finally {
      setLoadingPrinters(false);
    }
  };

  // Run REAL Black & White Test Print via Electron Windows Spooler
  const handleTestPrint = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.runTestPrint) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Desktop Spooler Required",
        message: "Real Windows Print Spooler test printing is only supported inside the PrintMart Electron Kiosk App.",
      });
      return;
    }

    setTestPrinting(true);
    try {
      const res = await kioskApi.runTestPrint(nameInput || machineName);
      await refreshHardwareTelemetry();
      if (res?.success) {
        const extra = res.savedOutputPath
          ? `\n\nVirtual port detected (${res.printerName}). Output saved to:\n${res.savedOutputPath}`
          : "";
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "B&W Test Page Spooled",
          message: `Black & White diagnostic test page sent to "${res.printerName}"${res.spoolerJobId ? ` (Spooler Job #${res.spoolerJobId})` : ""}.${extra}`,
        });
      } else {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Test Print Failed",
          message: res?.error || "Printer rejected the test print job.",
        });
      }
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Spooler Error",
        message: err.message || "Failed to send test print.",
      });
    } finally {
      setTestPrinting(false);
    }
  };

  // Reset Real Windows Print Spooler
  const handleResetPrinter = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.resetSpooler) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Desktop Spooler Required",
        message: "Spooler control requires the PrintMart Electron Kiosk App.",
      });
      return;
    }
    setResettingSpooler(true);
    try {
      const res = await kioskApi.resetSpooler();
      if (res?.telemetry) setPrinterData(res.telemetry);
      await refreshHardwareTelemetry();
      setModalNotice({
        isOpen: true,
        type: "success",
        title: "Spooler Refreshed",
        message: `Checked Windows Print Spooler (${res?.clearedErrorJobs || 0} stuck/error jobs cleared). Current state: ${res?.telemetry?.printerState || "READY"}.`,
      });
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Reset Failed",
        message: err.message || "Failed to reset spooler.",
      });
    } finally {
      setResettingSpooler(false);
    }
  };

  // Reset / Start New Toner Cartridge Counter Using Real Hardware Page Count
  const handleResetTonerCounter = async (keepBaseline = false) => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.resetTonerCounter) return;
    const yieldVal = Math.max(100, Math.min(50000, Number(tonerYieldInput) || 2600));
    setResettingToner(true);
    try {
      const res = await kioskApi.resetTonerCounter(yieldVal, keepBaseline);
      if (res?.telemetry) setPrinterData(res.telemetry);
      await refreshHardwareTelemetry();
      setModalNotice({
        isOpen: true,
        type: "success",
        title: keepBaseline ? "Cartridge Yield Updated" : "New Cartridge Tracked (100%)",
        message: keepBaseline
          ? `Rated yield updated to ${yieldVal.toLocaleString()} pages.`
          : `Cartridge counter reset to 100% starting from hardware page #${
              res?.telemetry?.tonerTracker?.baselinePageCount?.toLocaleString() ?? "0"
            }.`,
      });
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Toner Tracker Error",
        message: err.message || "Failed to update toner tracker.",
      });
    } finally {
      setResettingToner(false);
    }
  };

  // Cancel Real Windows Spooler Queue Job
  const handleCancelSpoolerJob = async (printerName: string, jobId: number) => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.cancelSpoolerJob) return;
    const res = await kioskApi.cancelSpoolerJob(printerName, jobId);
    if (!res?.success) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Cancel Failed",
        message: res?.error || "Could not cancel spooler job.",
      });
    }
    await refreshHardwareTelemetry();
  };

  const handleUpdateLockdown = async (patch: Record<string, any>) => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.setLockdownState) return;
    const res = await kioskApi.setLockdownState(patch);
    if (res?.state) setLockdownState(res.state);
  };

  const handleExitFullscreenNow = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.exitKioskMode) return;
    const res = await kioskApi.exitKioskMode();
    if (res?.state) setLockdownState(res.state);
    setModalNotice({
      isOpen: true,
      type: "info",
      title: "Kiosk Fullscreen Exited",
      message: "Fullscreen and Always-on-Top are now disabled so you can use Windows taskbar & apps. Lockdown re-enables automatically on next restart.",
    });
  };

  const handleReLockNow = async () => {
    await handleUpdateLockdown({
      kioskMode: true,
      fullscreen: true,
      alwaysOnTop: true,
      blockShortcuts: true,
      blockContextMenu: true,
      persist: true,
    });
    setModalNotice({
      isOpen: true,
      type: "success",
      title: "Kiosk Lockdown Enabled",
      message: "Fullscreen, Permanent Always-on-Top, and shortcut blocks are active.",
    });
  };

  const handleQuitApp = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.quitApp) return;
    if (!confirm("Close the PrintMart Kiosk app and return to Windows?")) return;
    await kioskApi.quitApp();
  };

  const handleSaveWifiConfig = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.saveWifiConfig) return;
    setSavingWifi(true);
    try {
      const res = await kioskApi.saveWifiConfig({
        enabled: wifiAutoEnabled,
        ssid: wifiSsidInput.trim(),
        password: wifiPasswordInput || undefined,
      });
      if (!res?.success) {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Wi-Fi Profile Error",
          message: res?.error || "Could not save Wi-Fi profile.",
        });
      } else {
        if (res.wifi) setWifiStatus(res.wifi);
        setWifiPasswordInput("");
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Wi-Fi Auto-Connect Saved",
          message: wifiAutoEnabled
            ? `Windows profile & watchdog enabled for "${wifiSsidInput.trim()}".`
            : "Wi-Fi auto-connect watchdog disabled.",
        });
      }
    } finally {
      setSavingWifi(false);
    }
  };

  const handleConnectWifiNow = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.connectWifiNow) return;
    setConnectingWifi(true);
    try {
      const res = await kioskApi.connectWifiNow(wifiSsidInput.trim());
      if (res?.wifi) setWifiStatus(res.wifi);
      setModalNotice({
        isOpen: true,
        type: res?.success ? "success" : "error",
        title: res?.success ? "Wi-Fi Connecting" : "Wi-Fi Connect Failed",
        message: res?.success
          ? `Connect command sent for "${wifiSsidInput.trim() || wifiStatus.configuredSsid}".`
          : res?.error || "Could not connect to Wi-Fi.",
      });
    } finally {
      setConnectingWifi(false);
    }
  };

  const handleDownloadSetupScript = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.downloadSetupScript) {
      setModalNotice({
        isOpen: true,
        type: "info",
        title: "Electron App Required",
        message: "Open Staff Mode inside the Electron Kiosk app to auto-detect paths and download the configured .ps1 script.",
      });
      return;
    }
    setDownloadingScript(true);
    try {
      const res = await kioskApi.downloadSetupScript({
        exePath: scriptExePath.trim(),
        username: scriptUsername.trim(),
        includeWifi: scriptOpts.includeWifi,
        wifiSsid: wifiSsidInput.trim(),
        wifiPassword: wifiPasswordInput,
        includeAutoStart: scriptOpts.includeAutoStart,
        includeUpdates: scriptOpts.includeUpdates,
        includeNotifications: scriptOpts.includeNotifications,
        includeBackgroundApps: scriptOpts.includeBackgroundApps,
        includePower: scriptOpts.includePower,
      });
      if (!res?.success) {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Download Failed",
          message: res?.error || "Could not save setup-kiosk-windows.ps1",
        });
      } else {
        setLastSavedScriptPath(res.filePath || "");
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Setup Script Downloaded!",
          message: `Saved to: ${res.filePath}\n\nRight-click the file → Run with PowerShell on the kiosk PC. It will automatically ask for Administrator (Yes/No) with zero CMD prompts!`,
        });
      }
    } finally {
      setDownloadingScript(false);
    }
  };

  const handleDownloadRestoreScript = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.downloadRestoreScript) return;
    setDownloadingRestore(true);
    try {
      const res = await kioskApi.downloadRestoreScript();
      if (res?.success) {
        setLastSavedScriptPath(res.filePath || "");
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Restore Script Downloaded!",
          message: `Saved to: ${res.filePath}\n\nRight-click → Run with PowerShell anytime to undo all kiosk Windows changes (asks for Administrator automatically).`,
        });
      } else {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Download Failed",
          message: res?.error || "Could not save restore-windows.ps1",
        });
      }
    } finally {
      setDownloadingRestore(false);
    }
  };

  // Save Backend Server URL in Electron
  const handleSaveServerUrl = async () => {
    const kioskApi = (window as any).kioskApi;
    if (!kioskApi?.setServerUrl || !serverUrlInput.trim()) return;
    setSavingServerUrl(true);
    try {
      const res = await kioskApi.setServerUrl(serverUrlInput.trim());
      if (res?.success) {
        setServerUrlInput(res.serverUrl);
        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Server URL Updated",
          message: `Electron agent connected to ${res.serverUrl}`,
        });
      }
    } finally {
      setSavingServerUrl(false);
    }
  };

  // Pair Terminal with Pair Code generated from Admin Panel
  const handlePairWithCode = async () => {
    const code = pairCodeInput.trim();
    if (!code) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Code Required",
        message: "Please enter the 6-digit Pair Code from the Admin Vending Machines panel.",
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
          message: "No vending machines found in the database.",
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
        localStorage.setItem("kiosk_pair_code", matchedMachine.pairCode || code);
        localStorage.setItem("kiosk_machine_id", matchedMachine.machineId);
        localStorage.setItem("kiosk_machine_name", matchedMachine.name || "Kiosk Machine");

        setModalNotice({
          isOpen: true,
          type: "success",
          title: "Paired Successfully",
          message: `This terminal is now paired with "${matchedMachine.name}" (${matchedMachine.machineId}).`,
        });
        addLog("SUCCESS", `Kiosk paired with machine: ${matchedMachine.name} (${matchedMachine.machineId})`);
        setPairCodeInput("");
      } else {
        setModalNotice({
          isOpen: true,
          type: "error",
          title: "Invalid Pair Code",
          message: "The entered code does not match any registered machine.",
        });
        addLog("WARNING", `Failed pairing attempt with code: ${code}`);
      }
    } catch (err: any) {
      setModalNotice({
        isOpen: true,
        type: "error",
        title: "Connection Error",
        message: `Error connecting to database: ${err.message}`,
      });
      addLog("ERROR", `Pairing error: ${err.message}`);
    }
  };

  // Clear / Remove Remote Overlay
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
        message: "Remote overlay has been removed.",
      });
      addLog("SUCCESS", "Remote overlay removed by staff.");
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
      {/* ── Signature Honey-Golden Header ── */}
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
              {hasElectron ? "Electron Spooler Connected" : "Web Preview Mode"}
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

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 z-10 relative space-y-5 overflow-y-auto">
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

        {/* ── Segmented Tabs ── */}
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
            onClick={() => setActiveTab("lockdown")}
            className={`flex-1 py-2 px-3 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer border-0 whitespace-nowrap ${
              activeTab === "lockdown" ? "bg-white text-neutral-900 shadow-xs" : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            <Lock className="w-4 h-4 text-[#0c831f]" />
            <span>Kiosk &amp; Wi-Fi</span>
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

        {/* ════ TAB 1: REAL PRINTER & SPOOLER TELEMETRY ════ */}
        {activeTab === "hardware" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* Live Printer Connection Card */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-100">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-base text-neutral-900">
                      Windows Print Spooler Connection
                    </h2>
                    {printerData.isVirtual && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                        Virtual Port
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-600 mt-0.5 font-medium">
                    Active Printer: <strong className="text-neutral-900">{printerData.printerName}</strong>
                  </p>
                  {printerData.driverName && (
                    <p className="text-[11px] text-neutral-400 font-mono mt-0.5">
                      Driver: {printerData.driverName} • Port: {printerData.portName || "N/A"}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase px-3 py-1.5 rounded-full ${
                      isPrinterOnline
                        ? "bg-emerald-50 text-[#0c831f]"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {isPrinterOnline ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {printerData.connection} • {printerData.printerState}
                    </span>
                  </span>
                </div>
              </div>

              {!hasElectron && (
                <div className="p-3.5 rounded-xl bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Running in browser preview mode. Launch the <strong>PrintMart Electron Kiosk Desktop App</strong> on Windows to connect directly to physical USB/Network printers and the Windows Print Spooler.
                  </span>
                </div>
              )}

              {/* Real Telemetry Readings Grid (USBPRINT + PJL Hardware + Spooler) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Connection Status
                  </span>
                  <span
                    className={`text-sm font-extrabold block ${
                      printerData.connection === "ONLINE" ? "text-[#0c831f]" : "text-rose-600"
                    }`}
                  >
                    {printerData.connection || "DISCONNECTED"}
                  </span>
                  {printerData.usbConnected !== null && printerData.usbConnected !== undefined && (
                    <span className="text-[10px] font-medium text-neutral-500 block">
                      {printerData.usbConnected ? "USB Hardware Linked" : "USB Unplugged"}
                    </span>
                  )}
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
                  {printerData.trayPaperSize && (
                    <span className="text-[10px] font-medium text-neutral-500 block">
                      Tray Size: {printerData.trayPaperSize}
                    </span>
                  )}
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
                  <span className="text-[10px] font-medium text-neutral-500 block">
                    {printerData.tonerTracker?.pagesUsedOnCartridge != null
                      ? `${printerData.tonerTracker.pagesUsedOnCartridge.toLocaleString()} / ${printerData.tonerTracker.ratedYieldPages.toLocaleString()} pgs used`
                      : "Optical sensor (set baseline below)"}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Printer LCD Display
                  </span>
                  <span className="text-sm font-extrabold text-neutral-900 block truncate">
                    {printerData.hardwareDisplay || printerData.printerState || "UNKNOWN"}
                  </span>
                  {printerData.hardwareCode != null && (
                    <span className="text-[10px] font-mono text-neutral-500 block">
                      PJL Code: {printerData.hardwareCode}
                    </span>
                  )}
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
                  {printerData.modelFirmware && (
                    <span className="text-[10px] font-mono text-neutral-500 block truncate">
                      {printerData.modelFirmware}
                    </span>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-neutral-50 space-y-1">
                  <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                    OS Spooler Queue
                  </span>
                  <span className="text-sm font-extrabold text-neutral-900 block">
                    {spoolerQueue.length} Active {spoolerQueue.length === 1 ? "Job" : "Jobs"}
                  </span>
                  <span className="text-[10px] font-medium text-neutral-500 block">
                    Service: {printerData.spoolerServiceRunning === true ? "Running" : printerData.spoolerServiceRunning === false ? "Stopped" : "N/A"}
                  </span>
                </div>
              </div>

              {/* Cartridge Yield Tracker (Derived from Real PJL Lifetime Counter) */}
              {hasElectron && (
                <div className="p-3.5 rounded-xl bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-neutral-900 block">
                      Toner Cartridge Page Tracker
                    </span>
                    <span className="text-[11px] text-neutral-500 block">
                      {printerData.tonerTracker?.baselinePageCount != null
                        ? `Baseline: page #${printerData.tonerTracker.baselinePageCount.toLocaleString()} • Used: ${(
                            printerData.tonerTracker.pagesUsedOnCartridge ?? 0
                          ).toLocaleString()} / ${printerData.tonerTracker.ratedYieldPages.toLocaleString()} pages`
                        : "Hardware exposes binary Low/Empty sensor. Click New Cartridge Reset when installing a cartridge to calculate live % from printer page count."}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min={100}
                      max={50000}
                      value={tonerYieldInput}
                      onChange={(e) => setTonerYieldInput(e.target.value)}
                      className="w-20 px-2.5 py-1.5 rounded-lg bg-white text-xs font-mono font-bold text-neutral-900 focus:outline-none border-0"
                      title="Rated cartridge yield pages (e.g. 2600 for TN-2365)"
                    />
                    <button
                      type="button"
                      onClick={() => handleResetTonerCounter(false)}
                      disabled={resettingToner}
                      className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer border-0 disabled:opacity-50"
                    >
                      {resettingToner ? "Saving..." : "New Cartridge Reset"}
                    </button>
                  </div>
                </div>
              )}

              {/* Driver Capabilities Row */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 font-semibold">
                  Color Mode: {printerData.supportsColor ? "Color + B&W" : "Monochrome (B&W)"}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 font-semibold">
                  Duplex: {printerData.supportsDuplex ? "Supported" : "Single-Sided"}
                </span>
                {printerData.trayPaperSize && (
                  <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 font-semibold">
                    Paper: {printerData.trayPaperSize}
                  </span>
                )}
                {printerData.updatedAt && (
                  <span className="px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-500 font-mono text-[11px] ml-auto">
                    Updated: {new Date(printerData.updatedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>

              {/* Hardware Actions */}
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
                  disabled={resettingSpooler || !hasElectron}
                  className="py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer border-0"
                >
                  <RotateCcw className="w-4 h-4 text-neutral-600" />
                  <span>{resettingSpooler ? "Resetting..." : "Reset Spooler"}</span>
                </button>

                <button
                  type="button"
                  onClick={refreshHardwareTelemetry}
                  disabled={loadingPrinters || !hasElectron}
                  className="py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer border-0 ml-auto"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingPrinters ? "animate-spin" : ""}`} />
                  <span>Refresh Status</span>
                </button>
              </div>
            </div>

            {/* Connected Windows Printers Discovery List */}
            {hasElectron && (
              <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-neutral-900">
                      Detected Windows Printers ({installedPrinters.length})
                    </h3>
                    <p className="text-xs text-neutral-500">
                      Select the physical printer connected to this kiosk terminal
                    </p>
                  </div>
                </div>

                {installedPrinters.length === 0 ? (
                  <div className="p-4 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                    No printers detected in Windows Print Spooler. Connect a printer via USB or network and click Refresh Status.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {installedPrinters.map((pr) => {
                      const isSelected = pr.name === printerData.printerName;
                      const online = pr.connection === "ONLINE";
                      return (
                        <div
                          key={pr.name}
                          className={`p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                            isSelected
                              ? "bg-emerald-50/70 ring-1 ring-[#0c831f]/40"
                              : "bg-neutral-50 hover:bg-neutral-100/80"
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-neutral-900 truncate">
                                {pr.name}
                              </span>
                              {pr.isDefault && (
                                <span className="text-[10px] font-bold bg-neutral-200 text-neutral-700 px-1.5 py-0.5 rounded">
                                  OS Default
                                </span>
                              )}
                              {pr.isVirtual && (
                                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                                  Virtual
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  online ? "bg-emerald-100 text-[#0c831f]" : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {pr.connection} ({pr.printerState})
                              </span>
                              {pr.paperEmpty === true && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                  No Paper
                                </span>
                              )}
                              {pr.paperEmpty === false && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#0c831f]">
                                  Paper OK
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-neutral-500 font-mono truncate">
                              Port: {pr.portName} • Driver: {pr.driverName} • {pr.supportsDuplex ? "Duplex" : "Simplex"}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSelectPrinter(pr.name)}
                            disabled={isSelected || loadingPrinters}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer border-0 transition-all ${
                              isSelected
                                ? "bg-[#0c831f] text-white cursor-default"
                                : "bg-neutral-900 hover:bg-neutral-800 text-white active:scale-95"
                            }`}
                          >
                            {isSelected ? "Active Printer" : "Connect Printer"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ════ TAB 2: REAL PRINT JOBS & WINDOWS SPOOLER QUEUE ════ */}
        {activeTab === "jobs" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* Live Windows OS Spooler Queue */}
            {hasElectron && (
              <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-bold text-sm sm:text-base text-neutral-900">
                      Windows OS Print Spooler Queue ({spoolerQueue.length})
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Real jobs currently queued or printing in Windows Print Spooler
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={refreshHardwareTelemetry}
                    className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer border-0"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${loadingPrinters ? "animate-spin" : ""}`} />
                    <span>Refresh Queue</span>
                  </button>
                </div>

                {spoolerQueue.length === 0 ? (
                  <div className="p-4 rounded-xl bg-neutral-50 text-xs text-neutral-500 text-center">
                    Windows Print Spooler queue is empty (no pending OS jobs).
                  </div>
                ) : (
                  <div className="space-y-2">
                    {spoolerQueue.map((qj) => (
                      <div
                        key={`${qj.printerName}-${qj.id}`}
                        className="p-3 rounded-xl bg-neutral-50 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-neutral-800">#{qj.id}</span>
                            <span className="font-bold text-neutral-900 truncate">{qj.documentName}</span>
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              {qj.jobStatus || "Spooling"}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500 font-mono">
                            Printer: {qj.printerName} • Pages: {qj.pagesPrinted}/{qj.totalPages}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCancelSpoolerJob(qj.printerName, qj.id)}
                          className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] cursor-pointer border-0 shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Real PrintMart Print Jobs */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-neutral-900">
                    Real Print Jobs ({filteredJobs.length})
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Live jobs from PrintMart Cloud synced in real time
                  </p>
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border-0 transition-colors ${
                        jobFilter === f.id
                          ? "bg-neutral-900 text-white"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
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
                    const isPaid = payStatus === "PAID";
                    const isDone = pStatus === "COMPLETED";
                    const isFailed = pStatus === "FAILED";
                    const isColor = String(job.configuration?.colorMode || "").toLowerCase() === "color";

                    return (
                      <div
                        key={job.jobId}
                        className="p-3.5 rounded-xl bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <code className="text-[11px] font-mono font-bold text-neutral-800 bg-neutral-200/70 px-1.5 py-0.5 rounded">
                              {job.jobId}
                            </code>
                            <span className="text-xs font-bold text-neutral-900 truncate max-w-[240px]">
                              {job.documentName || "Document.pdf"}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isPaid ? "bg-emerald-100 text-[#0c831f]" : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {payStatus}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isDone
                                  ? "bg-emerald-100 text-[#0c831f]"
                                  : isFailed
                                  ? "bg-rose-100 text-rose-700"
                                  : "bg-sky-100 text-sky-800"
                              }`}
                            >
                              {pStatus}
                            </span>
                          </div>

                          <p className="text-[11px] text-neutral-600">
                            {isColor ? "Color" : "B&W"} •{" "}
                            {job.configuration?.simplexDuplex === "duplex" ? "Duplex" : "Simplex"} •{" "}
                            {job.configuration?.totalPagesToPrint || 1} pages × {job.configuration?.copies || 1} copies
                            {job.printing?.spoolerJobId ? ` • Spooler #${job.printing.spoolerJobId}` : ""}
                            {job.machineId ? ` • Machine: ${job.machineId}` : ""}
                          </p>

                          {job.printing?.failureReason && (
                            <p className="text-[11px] text-rose-600 font-semibold">
                              Error: {job.printing.failureReason}
                            </p>
                          )}

                          <p className="text-[10px] text-neutral-400 font-mono">
                            Customer: {job.customerName || job.userId} • Created:{" "}
                            {job.createdAt ? new Date(job.createdAt).toLocaleString() : "N/A"}
                          </p>
                        </div>

                        {hasElectron && isPaid && onTriggerPrintJob && (
                          <button
                            type="button"
                            onClick={() => {
                              const docs =
                                Array.isArray(job.documents) && job.documents.length > 0
                                  ? job.documents
                                  : [
                                      {
                                        documentId: job.documentId,
                                        documentName: job.documentName || "Document.pdf",
                                        pageCount: job.configuration?.totalPagesToPrint || 1,
                                      },
                                    ];
                              onTriggerPrintJob({
                                jobId: job.jobId,
                                documentId: job.documentId,
                                documentName: job.documentName,
                                documents: docs,
                                configuration: job.configuration,
                              });
                            }}
                            className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-bold rounded-xl flex items-center gap-1.5 cursor-pointer border-0 shrink-0 active:scale-95"
                          >
                            <Play className="w-3 h-3 text-emerald-400" />
                            <span>{isDone ? "Reprint" : "Spool & Print"}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ════ TAB 3: MACHINE IDENTITY & PAIRING ════ */}
        {activeTab === "identity" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0c831f]" />
                    Vending Machine Identity
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Terminal name, location, and parameters are controlled by Admin Panel
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg">
                  Controlled by Admin
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Vending Machine Name
                  </span>
                  <p className="text-sm font-extrabold text-neutral-900">{nameInput || machineName}</p>
                </div>

                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Physical Campus Location
                  </span>
                  <p className="text-sm font-semibold text-neutral-800">{locationInput}</p>
                </div>

                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Assigned Machine ID
                  </span>
                  <p className="text-xs font-mono font-bold text-neutral-800">{currentId || "UNPAIRED"}</p>
                </div>

                <div className="bg-neutral-50 p-3.5 rounded-xl space-y-1">
                  <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
                    Startup Pairing Mode
                  </span>
                  <p className={`text-xs font-bold ${autoPairPolicy ? "text-emerald-700" : "text-amber-700"}`}>
                    {autoPairPolicy ? "Auto-Pair Enabled" : "Strict: Pair Code on Startup"}
                  </p>
                </div>
              </div>

              {onUnpair && (
                <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                  <span className="text-xs text-neutral-500">Unlink this terminal from current machine?</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm("Are you sure you want to unpair this terminal?")) {
                        localStorage.removeItem("kiosk_pair_code");
                        localStorage.removeItem("kiosk_machine_id");
                        localStorage.removeItem("kiosk_machine_name");
                        onUnpair();
                      }
                    }}
                    className="py-2 px-3.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer border-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Unpair Terminal</span>
                  </button>
                </div>
              )}
            </div>

            {/* Electron Server Endpoint Configuration */}
            {hasElectron && (
              <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-[#0c831f]" />
                  <h2 className="font-bold text-base text-neutral-900">Backend Server Endpoint</h2>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={serverUrlInput}
                    onChange={(e) => setServerUrlInput(e.target.value)}
                    placeholder="https://itsprintmart.vercel.app or http://localhost:3000"
                    className="flex-1 text-xs font-mono px-3.5 py-2.5 rounded-xl bg-neutral-100 border-0 focus:outline-none focus:ring-2 focus:ring-[#0c831f] focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleSaveServerUrl}
                    disabled={savingServerUrl}
                    className="py-2.5 px-4 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold rounded-xl text-xs cursor-pointer border-0 shrink-0"
                  >
                    {savingServerUrl ? "Saving..." : "Save Endpoint"}
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-neutral-500">Presets:</span>
                  <button
                    type="button"
                    onClick={() => setServerUrlInput("http://localhost:3000")}
                    className="px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-mono cursor-pointer border-0"
                  >
                    http://localhost:3000
                  </button>
                  <button
                    type="button"
                    onClick={() => setServerUrlInput("https://itsprintmart.vercel.app")}
                    className="px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-mono cursor-pointer border-0"
                  >
                    https://itsprintmart.vercel.app
                  </button>
                </div>
              </div>
            )}

            {/* Pair Code Card */}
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
                  className="flex-1 text-xs sm:text-sm font-mono font-bold tracking-widest px-3.5 py-2.5 rounded-xl bg-neutral-100 border-0 focus:outline-none focus:ring-2 focus:ring-[#0c831f] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={handlePairWithCode}
                  className="py-2.5 px-5 bg-neutral-900 hover:bg-neutral-800 text-white font-semibold rounded-xl text-xs sm:text-sm cursor-pointer shrink-0 border-0"
                >
                  Verify &amp; Pair
                </button>
              </div>
            </div>

            {/* Remote Overlay Clearance */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-3">
              <h3 className="font-bold text-sm text-neutral-900">Display Overlay &amp; Service Mode</h3>
              <button
                type="button"
                onClick={handleClearOverlay}
                className="w-full py-2.5 px-4 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl transition-all cursor-pointer border-0 flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Clear / Remove Active Overlay from Kiosk</span>
              </button>
            </div>
          </div>
        )}

        {/* ════ TAB 4: REAL EVENT & SPOOLER LOGS ════ */}
        {activeTab === "logs" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex items-center justify-between pb-1">
                <div>
                  <h2 className="font-bold text-base text-neutral-900">
                    Real-Time Spooler &amp; Terminal Logs
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Live events streamed directly from Windows Print Spooler &amp; Kiosk Agent
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  className="text-xs font-semibold text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 px-3 py-1.5 rounded-lg border-0 cursor-pointer"
                >
                  Clear Logs
                </button>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {logs.map((log) => {
                  let badgeClass = "bg-neutral-200 text-neutral-700";
                  if (log.level === "SUCCESS") badgeClass = "bg-emerald-100 text-emerald-800 font-semibold";
                  if (log.level === "WARNING") badgeClass = "bg-amber-100 text-amber-800 font-semibold";
                  if (log.level === "ERROR") badgeClass = "bg-rose-100 text-rose-800 font-semibold";

                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-neutral-50 border-0 flex items-start gap-3 text-xs"
                    >
                      <span className="text-neutral-400 shrink-0 font-mono text-[11px] font-medium">
                        {log.timestamp}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] shrink-0 font-mono ${badgeClass}`}>
                        {log.level}
                      </span>
                      <span className="text-neutral-800 flex-1 font-mono break-all">{log.message}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {/* ════ TAB: KIOSK LOCKDOWN & WI-FI AUTO-CONNECT ════ */}
        {activeTab === "lockdown" && (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* Kiosk Mode Controls */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0c831f]" />
                    <span>Kiosk Fullscreen &amp; Always-on-Top Controls</span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Quick Exit Pass (Master PIN + 1):{" "}
                    <code className="font-mono font-bold text-[#0c831f] bg-emerald-50 px-1.5 py-0.5 rounded">
                      {exitCodePreview}
                    </code>{" "}
                    — exits fullscreen &amp; disables always-on-top temporarily.
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full self-start sm:self-auto ${
                    lockdownState.kioskMode && lockdownState.alwaysOnTop
                      ? "bg-emerald-50 text-[#0c831f]"
                      : "bg-amber-50 text-amber-800"
                  }`}
                >
                  {lockdownState.kioskMode && lockdownState.alwaysOnTop ? "LOCKED" : "UNLOCKED"}
                </span>
              </div>

              {!hasElectron && (
                <div className="p-3 rounded-xl bg-amber-50 text-amber-900 text-xs font-medium">
                  Running in Web Browser preview. Launch the Electron Kiosk desktop app to control fullscreen, always-on-top, and Wi-Fi.
                </div>
              )}

              {/* Quick Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={!hasElectron}
                  onClick={handleExitFullscreenNow}
                  className="h-10 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
                >
                  <Minimize2 className="w-4 h-4" />
                  <span>Exit Fullscreen</span>
                </button>

                <button
                  type="button"
                  disabled={!hasElectron}
                  onClick={handleReLockNow}
                  className="h-10 px-4 rounded-xl bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" />
                  <span>Re-Lock Kiosk Now</span>
                </button>

                <button
                  type="button"
                  disabled={!hasElectron}
                  onClick={handleQuitApp}
                  className="h-10 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Quit App to Windows</span>
                </button>
              </div>

              {/* Individual Toggles */}
              <div className="divide-y divide-neutral-100 pt-1">
                {[
                  {
                    key: "fullscreen",
                    label: "Fullscreen / Kiosk Mode",
                    desc: "Fills the entire monitor and hides window borders & taskbar.",
                    icon: Maximize2,
                    value: lockdownState.kioskMode || lockdownState.fullscreen,
                    onToggle: () => {
                      const next = !(lockdownState.kioskMode || lockdownState.fullscreen);
                      handleUpdateLockdown({ kioskMode: next, fullscreen: next });
                    },
                  },
                  {
                    key: "alwaysOnTop",
                    label: "Permanent Always-on-Top",
                    desc: "Forces kiosk to stay in front of all popups & windows (screen-saver Z-level).",
                    icon: Pin,
                    value: lockdownState.alwaysOnTop,
                    onToggle: () => handleUpdateLockdown({ alwaysOnTop: !lockdownState.alwaysOnTop }),
                  },
                  {
                    key: "blockShortcuts",
                    label: "Block Shortcuts & DevTools",
                    desc: "Disables Alt+F4, F11, F12, Ctrl+R, Ctrl+W, Ctrl+N, and Ctrl+Shift+I.",
                    icon: Unlock,
                    value: lockdownState.blockShortcuts,
                    onToggle: () => handleUpdateLockdown({ blockShortcuts: !lockdownState.blockShortcuts }),
                  },
                  {
                    key: "blockContextMenu",
                    label: "Disable Right-Click Menu",
                    desc: "Prevents browser/touch long-press context menus.",
                    icon: ShieldCheck,
                    value: lockdownState.blockContextMenu,
                    onToggle: () => handleUpdateLockdown({ blockContextMenu: !lockdownState.blockContextMenu }),
                  },
                ].map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.key} className="py-3 flex items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-700 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-bold text-neutral-900 block">
                            {row.label}
                          </span>
                          <span className="text-[11px] text-neutral-500 block">{row.desc}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!hasElectron}
                        onClick={row.onToggle}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer border-0 disabled:opacity-50 ${
                          row.value ? "bg-[#0c831f]" : "bg-neutral-300"
                        }`}
                        aria-label={row.label}
                      >
                        <span
                          className={`w-5 h-5 rounded-full bg-white shadow-xs absolute top-0.5 transition-all ${
                            row.value ? "left-[22px]" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Wi-Fi Auto-Connect & Watchdog */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900 flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-[#0c831f]" />
                    <span>Wi-Fi Auto-Connect &amp; Watchdog</span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Saves a Windows auto-connect Wi-Fi profile and reconnects every 15s if dropped.
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full self-start sm:self-auto ${
                    wifiStatus.connected ? "bg-emerald-50 text-[#0c831f]" : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {wifiStatus.connected
                    ? `Connected: ${wifiStatus.ssid}${wifiStatus.signal ? ` (${wifiStatus.signal})` : ""}`
                    : "Disconnected"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 bg-neutral-50 p-3.5 rounded-xl">
                <div>
                  <span className="text-xs sm:text-sm font-bold text-neutral-900 block">
                    Enable Auto-Reconnect Watchdog
                  </span>
                  <span className="text-[11px] text-neutral-500 block">
                    Automatically runs netsh reconnect if Wi-Fi drops.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!hasElectron}
                  onClick={() => setWifiAutoEnabled((v) => !v)}
                  className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer border-0 disabled:opacity-50 ${
                    wifiAutoEnabled ? "bg-[#0c831f]" : "bg-neutral-300"
                  }`}
                  aria-label="Enable Wi-Fi auto-reconnect watchdog"
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white shadow-xs absolute top-0.5 transition-all ${
                      wifiAutoEnabled ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-neutral-700 block">Wi-Fi SSID (Network Name)</label>
                  <input
                    type="text"
                    value={wifiSsidInput}
                    onChange={(e) => setWifiSsidInput(e.target.value)}
                    placeholder="e.g. Campus-WiFi"
                    className="w-full h-10 px-3 text-xs font-medium bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-neutral-700 block">
                    Wi-Fi Password <span className="font-normal text-neutral-400">(stored in Windows, not JSON)</span>
                  </label>
                  <input
                    type="password"
                    value={wifiPasswordInput}
                    onChange={(e) => setWifiPasswordInput(e.target.value)}
                    placeholder="Leave empty if already saved in Windows"
                    className="w-full h-10 px-3 text-xs font-medium bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!hasElectron || savingWifi || !wifiSsidInput.trim()}
                  onClick={handleSaveWifiConfig}
                  className="px-4 py-2 rounded-xl bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs cursor-pointer border-0 disabled:opacity-50"
                >
                  {savingWifi ? "Saving..." : "Save Auto-Connect Profile"}
                </button>
                <button
                  type="button"
                  disabled={!hasElectron || connectingWifi || !wifiSsidInput.trim()}
                  onClick={handleConnectWifiNow}
                  className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs cursor-pointer border-0 disabled:opacity-50"
                >
                  {connectingWifi ? "Connecting..." : "Connect Now"}
                </button>
              </div>
            </div>

            {/* One-Click Windows Setup Script (.ps1) Generator */}
            <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_2px_12px_rgba(0,0,0,0.04)] border-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-neutral-100">
                <div>
                  <h2 className="font-bold text-base text-neutral-900 flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-[#0c831f]" />
                    <span>Windows Setup Script (.ps1) — One-Click Download</span>
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Auto-detects your Kiosk EXE path, Windows user, and Wi-Fi settings above. Zero CMD prompts when run!
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-[#0c831f] self-start sm:self-auto">
                  {scriptIsPackaged ? "Packaged EXE Detected" : "Auto-Detected"}
                </span>
              </div>

              {/* Auto-Detected Path & User */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-bold text-neutral-600 uppercase tracking-wider block">
                    Detected App EXE Path
                  </label>
                  <input
                    type="text"
                    value={scriptExePath}
                    onChange={(e) => setScriptExePath(e.target.value)}
                    placeholder="Auto-detected on Electron launch..."
                    className="w-full h-9 px-3 text-[11px] font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-neutral-600 uppercase tracking-wider block">
                    Windows User
                  </label>
                  <input
                    type="text"
                    value={scriptUsername}
                    onChange={(e) => setScriptUsername(e.target.value)}
                    placeholder="Auto-detected"
                    className="w-full h-9 px-3 text-[11px] font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
                  />
                </div>
              </div>

              {/* Included Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {[
                  {
                    key: "includeWifi" as const,
                    label: "Include Wi-Fi Auto-Connect",
                    desc: wifiSsidInput.trim()
                      ? `Uses "${wifiSsidInput.trim()}" from above${wifiPasswordInput ? " (with password)" : " (existing profile)"}`
                      : "Enter a Wi-Fi SSID above to embed it",
                  },
                  {
                    key: "includeAutoStart" as const,
                    label: "Auto-Start via Task Scheduler",
                    desc: "Launches on login & restarts on crash (keeps Explorer)",
                  },
                  {
                    key: "includeUpdates" as const,
                    label: "Disable Windows Update Popups",
                    desc: "Stops auto-update prompts & forced reboots",
                  },
                  {
                    key: "includeNotifications" as const,
                    label: "Disable System Popups & Toasts",
                    desc: "Turns off notifications, tips, AutoPlay & Sticky Keys",
                  },
                  {
                    key: "includeBackgroundApps" as const,
                    label: "Disable Edge & OneDrive Auto-Run",
                    desc: "Stops Edge startup boost & OneDrive launch",
                  },
                  {
                    key: "includePower" as const,
                    label: "Keep Screen Awake (No Sleep)",
                    desc: "Disables sleep, hibernate, display timeout & screen saver",
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl cursor-pointer transition-colors ${
                      scriptOpts[opt.key] ? "bg-emerald-50/60" : "bg-neutral-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={scriptOpts[opt.key]}
                      onChange={(e) =>
                        setScriptOpts((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0c831f] mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-neutral-900 block">{opt.label}</span>
                      <span className="text-[10.5px] text-neutral-500 block leading-snug">{opt.desc}</span>
                    </div>
                  </label>
                ))}
              </div>

              {/* One-Click Download Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  disabled={downloadingScript}
                  onClick={handleDownloadSetupScript}
                  className="px-4 py-2.5 rounded-xl bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>{downloadingScript ? "Generating..." : "Download Setup Script (.ps1)"}</span>
                </button>

                <button
                  type="button"
                  disabled={!hasElectron || downloadingRestore}
                  onClick={handleDownloadRestoreScript}
                  className="px-4 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingRestore ? "Saving..." : "Download Restore Script (.ps1)"}</span>
                </button>

                {lastSavedScriptPath && (
                  <button
                    type="button"
                    onClick={() => (window as any).kioskApi?.revealFile?.(lastSavedScriptPath)}
                    className="px-3.5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Show in Folder</span>
                  </button>
                )}
              </div>

              {lastSavedScriptPath && (
                <p className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg break-all">
                  Last saved: {lastSavedScriptPath}
                </p>
              )}

              <p className="text-[11px] text-neutral-500 leading-relaxed">
                After downloading, right-click <strong>setup-kiosk-windows.ps1</strong> on the kiosk PC →{" "}
                <strong>Run with PowerShell</strong> (it automatically prompts for Administrator Yes/No). Windows Defender &amp; Task Manager stay enabled.
              </p>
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
