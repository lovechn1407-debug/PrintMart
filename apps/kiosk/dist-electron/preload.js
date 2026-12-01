"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("kioskApi", {
    verifyOtp: (otp) => electron_1.ipcRenderer.invoke("kiosk:verify-otp", otp),
    preloadJob: (jobId, documentId) => electron_1.ipcRenderer.invoke("kiosk:preload-job", jobId, documentId),
    printJob: (jobId, options) => electron_1.ipcRenderer.invoke("kiosk:print-job", jobId, options),
    getPrinters: () => electron_1.ipcRenderer.invoke("kiosk:get-printers"),
    setSelectedPrinter: (printerName) => electron_1.ipcRenderer.invoke("kiosk:set-selected-printer", printerName),
    getPrinterStatus: () => electron_1.ipcRenderer.invoke("kiosk:get-printer-status"),
    getSpoolerQueue: () => electron_1.ipcRenderer.invoke("kiosk:get-spooler-queue"),
    cancelSpoolerJob: (printerName, spoolerJobId) => electron_1.ipcRenderer.invoke("kiosk:cancel-spooler-job", printerName, spoolerJobId),
    runTestPrint: (machineName) => electron_1.ipcRenderer.invoke("kiosk:run-test-print", machineName),
    resetSpooler: () => electron_1.ipcRenderer.invoke("kiosk:reset-spooler"),
    resetTonerCounter: (ratedYieldPages, keepBaseline) => electron_1.ipcRenderer.invoke("kiosk:reset-toner-counter", ratedYieldPages, keepBaseline),
    setMachineId: (machineId) => electron_1.ipcRenderer.invoke("kiosk:set-machine-id", machineId),
    setServerUrl: (url) => electron_1.ipcRenderer.invoke("kiosk:set-server-url", url),
    getLogs: () => electron_1.ipcRenderer.invoke("kiosk:get-logs"),
    getConfig: () => electron_1.ipcRenderer.invoke("kiosk:get-config"),
    onPrintProgress: (callback) => {
        const handler = (_, data) => callback(data);
        electron_1.ipcRenderer.on("kiosk:print-progress", handler);
        return () => electron_1.ipcRenderer.removeListener("kiosk:print-progress", handler);
    },
    onSpoolerLog: (callback) => {
        const handler = (_, data) => callback(data);
        electron_1.ipcRenderer.on("kiosk:spooler-log", handler);
        return () => electron_1.ipcRenderer.removeListener("kiosk:spooler-log", handler);
    },
    onPrinterTelemetry: (callback) => {
        const handler = (_, data) => callback(data);
        electron_1.ipcRenderer.on("kiosk:printer-telemetry", handler);
        return () => electron_1.ipcRenderer.removeListener("kiosk:printer-telemetry", handler);
    },
});
