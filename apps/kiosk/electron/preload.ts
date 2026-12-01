import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("kioskApi", {
  verifyOtp: (otp: string) => ipcRenderer.invoke("kiosk:verify-otp", otp),
  preloadJob: (jobId: string, documentId?: string) =>
    ipcRenderer.invoke("kiosk:preload-job", jobId, documentId),
  printJob: (jobId: string, options: any) =>
    ipcRenderer.invoke("kiosk:print-job", jobId, options),
  getPrinters: () => ipcRenderer.invoke("kiosk:get-printers"),
  setSelectedPrinter: (printerName: string) =>
    ipcRenderer.invoke("kiosk:set-selected-printer", printerName),
  getPrinterStatus: () => ipcRenderer.invoke("kiosk:get-printer-status"),
  getSpoolerQueue: () => ipcRenderer.invoke("kiosk:get-spooler-queue"),
  cancelSpoolerJob: (printerName: string, spoolerJobId: number) =>
    ipcRenderer.invoke("kiosk:cancel-spooler-job", printerName, spoolerJobId),
  runTestPrint: (machineName?: string) =>
    ipcRenderer.invoke("kiosk:run-test-print", machineName),
  resetSpooler: () => ipcRenderer.invoke("kiosk:reset-spooler"),
  resetTonerCounter: (ratedYieldPages?: number, keepBaseline?: boolean) =>
    ipcRenderer.invoke("kiosk:reset-toner-counter", ratedYieldPages, keepBaseline),
  setMachineId: (machineId: string) =>
    ipcRenderer.invoke("kiosk:set-machine-id", machineId),
  setServerUrl: (url: string) =>
    ipcRenderer.invoke("kiosk:set-server-url", url),
  getLogs: () => ipcRenderer.invoke("kiosk:get-logs"),
  getConfig: () => ipcRenderer.invoke("kiosk:get-config"),
  onPrintProgress: (callback: (progress: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on("kiosk:print-progress", handler);
    return () => ipcRenderer.removeListener("kiosk:print-progress", handler);
  },
  onSpoolerLog: (callback: (entry: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on("kiosk:spooler-log", handler);
    return () => ipcRenderer.removeListener("kiosk:spooler-log", handler);
  },
  onPrinterTelemetry: (callback: (telemetry: any) => void) => {
    const handler = (_: any, data: any) => callback(data);
    ipcRenderer.on("kiosk:printer-telemetry", handler);
    return () => ipcRenderer.removeListener("kiosk:printer-telemetry", handler);
  },
});
