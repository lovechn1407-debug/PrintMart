"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { Printer, FileText, ArrowDown, Check, AlertCircle, RotateCw, ArrowLeft } from "lucide-react";

interface PrintingProgressScreenProps {
  jobDetails: {
    jobId: string;
    documentId?: string;
    documentName?: string;
    documents?: Array<{
      documentId: string;
      documentName: string;
      pageCount: number;
    }>;
    configuration: {
      colorMode: string;
      simplexDuplex: string;
      paperSize?: string;
      pageRange?: string;
      totalPagesToPrint: number;
      copies: number;
    };
  };
  machineName?: string;
  onComplete: () => void;
}

export function PrintingProgressScreen({
  jobDetails,
  machineName = "Campus Kiosk",
  onComplete,
}: PrintingProgressScreenProps) {
  const [pagesPrinted, setPagesPrinted] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(
    Math.max(1, (jobDetails.configuration?.totalPagesToPrint || 1) * (jobDetails.configuration?.copies || 1))
  );
  const [livePercent, setLivePercent] = useState<number>(0);
  const [statusPhase, setStatusPhase] = useState<"STREAMING" | "SPOOLING" | "PRINTING" | "COMPLETED" | "ERROR">("STREAMING");
  const [currentDocName, setCurrentDocName] = useState<string>(jobDetails.documentName || "Document");
  const [spoolerJobId, setSpoolerJobId] = useState<number | null>(null);
  const [printerName, setPrinterName] = useState<string>("");
  const [jobStatusLabel, setJobStatusLabel] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const startedRef = useRef<boolean>(false);

  const runRealPrint = useCallback(async () => {
    const kioskApi = (window as any).kioskApi;
    setErrorMessage(null);
    setPagesPrinted(0);
    setLivePercent(5);
    setStatusPhase("STREAMING");

    if (!kioskApi?.printJob) {
      setStatusPhase("ERROR");
      setErrorMessage("Windows Print Spooler is only available in the PrintMart Electron Kiosk Desktop App.");
      return;
    }

    try {
      const res = await kioskApi.printJob(jobDetails.jobId, {
        ...jobDetails.configuration,
        documentId: jobDetails.documentId,
        documentName: jobDetails.documentName,
        documents: jobDetails.documents,
      });

      if (res && res.success) {
        if (res.spoolerJobId) setSpoolerJobId(res.spoolerJobId);
        if (res.printerName) setPrinterName(res.printerName);
        if (res.totalPages) setTotalPages(res.totalPages);
        setPagesPrinted(res.totalPages || totalPages);
        setLivePercent(100);
        setStatusPhase("COMPLETED");
        setTimeout(() => onComplete(), 3500);
      } else {
        setStatusPhase("ERROR");
        setErrorMessage(res?.error || "Failed to send document to Windows Print Spooler.");
      }
    } catch (err: any) {
      setStatusPhase("ERROR");
      setErrorMessage(err.message || "Unexpected spooler error.");
    }
  }, [jobDetails, onComplete, totalPages]);

  useEffect(() => {
    const kioskApi = (window as any).kioskApi;
    let unsub = () => {};

    if (kioskApi?.onPrintProgress) {
      unsub = kioskApi.onPrintProgress((data: any) => {
        if (data.jobId !== jobDetails.jobId) return;
        if (typeof data.printedPages === "number") setPagesPrinted(data.printedPages);
        if (typeof data.totalPages === "number" && data.totalPages > 0) setTotalPages(data.totalPages);
        if (typeof data.percent === "number") setLivePercent(data.percent);
        if (data.currentDocument) setCurrentDocName(data.currentDocument);
        if (data.spoolerJobId) setSpoolerJobId(data.spoolerJobId);
        if (data.printerName) setPrinterName(data.printerName);
        if (data.jobStatus) setJobStatusLabel(data.jobStatus);
        if (data.status === "DOWNLOADING") setStatusPhase("STREAMING");
        else if (data.status === "SPOOLING") setStatusPhase("SPOOLING");
        else if (data.status === "PRINTING") setStatusPhase("PRINTING");
        else if (data.status === "COMPLETED") {
          // Wait for printJob promise resolution before showing 100% completed unless already done
          setLivePercent((prev) => Math.max(prev, 99));
        }
      });
    }

    if (!startedRef.current) {
      startedRef.current = true;
      runRealPrint();
    }

    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [jobDetails.jobId, runRealPrint]);

  const isCompleted = statusPhase === "COMPLETED";
  const isError = statusPhase === "ERROR";
  const percentage = isCompleted ? 100 : Math.min(99, Math.max(0, Math.round(livePercent)));

  const isColor = String(jobDetails.configuration?.colorMode || "").toLowerCase() === "color";
  const isDuplex = String(jobDetails.configuration?.simplexDuplex || "").toLowerCase() === "duplex";

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#fcd462] via-[#fae07c] to-[#f3f4f7] text-neutral-900 selection:bg-yellow-200 selection:text-neutral-900 relative overflow-hidden select-none font-sans">
      {/* ── 1. Top iPhone-Style Dynamic Notch ── */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 z-[100] bg-neutral-950 text-white px-5 py-1.5 rounded-b-2xl shadow-xl flex items-center justify-center gap-2.5 pointer-events-none select-none border-t-0">
        <div className="w-2.5 h-2.5 rounded-full bg-neutral-800 border border-neutral-700/80 shrink-0 shadow-inner" />
        <span className="text-[11px] font-semibold tracking-tight text-neutral-200">
          {machineName}
        </span>
        <div
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            isError ? "bg-rose-400" : "bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.8)]"
          }`}
        />
      </div>

      {/* ── 2. Desktop Mode Header ── */}
      <header className="sticky top-0 z-40 bg-gradient-to-b from-[#f7d968] via-[#f8dc72] to-[#fae07c] backdrop-blur-md border-b border-amber-300/30 px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between shadow-2xs select-none relative">
        <div className="flex items-center gap-3 pl-1.5 sm:pl-2.5">
          <img
            src="/brand/printmart-logo.webp"
            alt="PrintMart"
            className="h-8.5 sm:h-9.5 w-auto object-contain"
          />
        </div>

        <div className="flex items-center gap-2 text-xs font-mono font-semibold text-neutral-800 bg-white/70 px-3 py-1 rounded-full border-0 shadow-2xs">
          <span>Job ID:</span>
          <code className="font-bold text-[#0c831f]">{jobDetails.jobId}</code>
        </div>
      </header>

      {/* ── 3. Main Dispensing Card ── */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 z-10 relative flex flex-col justify-center py-8">
        <div className="bg-white rounded-[20px] p-6 sm:p-8 shadow-[0_10px_40px_rgba(0,0,0,0.08)] border-0 space-y-6 text-center animate-in zoom-in-95 duration-200">
          {/* Status Icon */}
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-xs transition-all duration-300 border-0 ${
              isError
                ? "bg-rose-50 text-rose-600"
                : isCompleted
                ? "bg-emerald-50 text-[#0c831f] scale-110"
                : "bg-amber-50 text-amber-600 animate-pulse"
            }`}
          >
            {isError ? (
              <AlertCircle className="w-8 h-8 text-rose-600" />
            ) : isCompleted ? (
              <Check className="w-8 h-8 stroke-[3.5] text-[#0c831f]" />
            ) : (
              <Printer className="w-8 h-8" />
            )}
          </div>

          <div className="space-y-1.5">
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full inline-block border-0 ${
                isError
                  ? "bg-rose-100 text-rose-700"
                  : isCompleted
                  ? "bg-emerald-100 text-[#0c831f]"
                  : "bg-amber-100/70 text-amber-900"
              }`}
            >
              {isError
                ? "Spooler Failed"
                : isCompleted
                ? "Printing Complete"
                : statusPhase === "STREAMING"
                ? "Streaming Encrypted PDF"
                : statusPhase === "SPOOLING"
                ? "Spooling to Printer Queue"
                : jobStatusLabel
                ? `Printer: ${jobStatusLabel}`
                : "Printing on Hardware"}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-[#1c1c1c] tracking-tight">
              {isError
                ? "Printer Connection Error"
                : isCompleted
                ? "Please Collect Your Prints"
                : statusPhase === "STREAMING"
                ? "Preparing Document..."
                : statusPhase === "SPOOLING"
                ? "Sending to Print Spooler..."
                : "Printing Your Pages..."}
            </h1>
            <p className="text-xs sm:text-[13px] text-neutral-600 max-w-sm mx-auto leading-relaxed">
              {isError
                ? errorMessage
                : isCompleted
                ? `All ${totalPages} pages printed cleanly on ${printerName || "printer"}.`
                : statusPhase === "STREAMING"
                ? `Downloading "${currentDocName}" from cloud vault...`
                : statusPhase === "SPOOLING"
                ? `Queuing "${currentDocName}" into ${printerName || "Windows Print Spooler"}...`
                : `Printing page ${pagesPrinted} of ${totalPages} on ${printerName || "printer"}... Keep tray clear.`}
            </p>
          </div>

          {/* Progress Bar & Page Counter */}
          {!isError && (
            <div className="space-y-2 bg-neutral-50 p-4 rounded-xl border-0">
              <div className="flex justify-between items-center text-xs font-semibold text-neutral-700">
                <span className="flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-neutral-500" />
                  <span>
                    {statusPhase === "STREAMING"
                      ? "Downloading document..."
                      : statusPhase === "SPOOLING"
                      ? `Spooling to queue (${totalPages} pages)`
                      : `Page ${pagesPrinted} of ${totalPages} printed`}
                    {spoolerJobId ? ` • Job #${spoolerJobId}` : ""}
                  </span>
                </span>
                <span className="font-mono font-bold text-[#0c831f] text-sm">
                  {percentage}%
                </span>
              </div>

              <div className="w-full bg-neutral-200 h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isCompleted ? "bg-[#0c831f]" : "bg-neutral-900"
                  }`}
                  style={{ width: `${percentage}%` }}
                />
              </div>
            </div>
          )}

          {/* Print Options Pills */}
          <div className="flex items-center justify-center flex-wrap gap-2 text-[11px] font-medium text-neutral-600">
            <span className="px-2.5 py-1 rounded-md bg-neutral-100 border-0">
              {isColor ? "Color Print" : "Black & White"}
            </span>
            <span>•</span>
            <span className="px-2.5 py-1 rounded-md bg-neutral-100 border-0">
              {isDuplex ? "Double-Sided" : "Single-Sided"}
            </span>
            <span>•</span>
            <span className="px-2.5 py-1 rounded-md bg-neutral-100 border-0">
              {jobDetails.configuration?.copies || 1}{" "}
              {(jobDetails.configuration?.copies || 1) === 1 ? "Copy" : "Copies"}
            </span>
          </div>

          {/* Action / Exit Tray Callout */}
          {isError ? (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={runRealPrint}
                className="px-4 py-2.5 bg-[#0c831f] hover:bg-[#0a6e1a] text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer border-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Retry Print</span>
              </button>
              <button
                type="button"
                onClick={onComplete}
                className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer border-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Kiosk</span>
              </button>
            </div>
          ) : (
            <div className="pt-2 flex items-center justify-center gap-2 text-xs font-semibold text-neutral-700">
              <ArrowDown className="w-4 h-4 text-[#0c831f] animate-bounce" />
              <span>Collect from bottom delivery tray</span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
