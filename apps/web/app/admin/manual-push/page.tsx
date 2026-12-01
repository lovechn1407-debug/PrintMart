"use client";

import React, { useEffect, useState } from "react";
import {
  Send,
  Search,
  AlertTriangle,
  RotateCcw,
  Printer,
  IndianRupee,
  X,
  CheckCircle2,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  renderMessageTemplate,
} from "@/lib/templateService";
import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";

type ManualErrorChoice = "PAPER_JAM" | "NO_INK" | "OUT_OF_PAPER" | "UNKNOWN_ERROR";

const ERROR_OPTIONS: Array<{
  value: ManualErrorChoice;
  label: string;
  faultTitle: string;
}> = [
  { value: "PAPER_JAM", label: "Paper Jam", faultTitle: "Paper Jam Detected" },
  { value: "NO_INK", label: "No Ink", faultTitle: "No Ink / Toner Empty" },
  { value: "OUT_OF_PAPER", label: "No Paper", faultTitle: "Paper Tray Empty" },
  { value: "UNKNOWN_ERROR", label: "Unknown", faultTitle: "Printer Hardware Error" },
];

export default function AdminManualPushPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, any>>({});
  const [machinesMap, setMachinesMap] = useState<Record<string, any>>({});
  const [templates, setTemplates] = useState<
    Record<MessageTemplateKey, StoredMessageTemplate>
  >(DEFAULT_MESSAGE_TEMPLATES);

  const [search, setSearch] = useState<string>("");
  const [activeJob, setActiveJob] = useState<any | null>(null);
  const [selectedErrorType, setSelectedErrorType] =
    useState<ManualErrorChoice>("PAPER_JAM");
  const [pushingAffection, setPushingAffection] = useState<boolean>(false);
  const [refundingJobId, setRefundingJobId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  useEffect(() => {
    const unsubJobs = onValue(ref(database, "printJobs"), (snap) => {
      if (snap.exists()) {
        const list = Object.entries(snap.val())
          .map(([id, j]: [string, any]) => ({ ...j, jobId: j.jobId || id }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setJobs(list);
      } else {
        setJobs([]);
      }
    });

    const unsubUsers = onValue(ref(database, "users"), (snap) => {
      setUsersMap(snap.exists() ? snap.val() : {});
    });

    const unsubMachines = onValue(ref(database, "machines"), (snap) => {
      setMachinesMap(snap.exists() ? snap.val() : {});
    });

    fetch("/api/admin/templates", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.templates) setTemplates(d.templates);
      })
      .catch(() => {});

    return () => {
      unsubJobs();
      unsubUsers();
      unsubMachines();
    };
  }, []);

  const enrichJob = (job: any) => {
    const u = job.userId ? usersMap[job.userId] : null;
    const m = job.machineId ? machinesMap[job.machineId] : null;
    return {
      ...job,
      resolvedName:
        (job.customerName && job.customerName !== "Customer" ? job.customerName : "") ||
        u?.displayName ||
        "Customer",
      resolvedEmail:
        (job.customerEmail && job.customerEmail !== "user@printmart.com"
          ? job.customerEmail
          : "") ||
        u?.email ||
        "",
      resolvedWhatsapp: job.customerWhatsapp || u?.whatsappNumber || "",
      resolvedMachineName: m?.name || job.machineId || "PrintMart Kiosk",
    };
  };

  const enriched = jobs.map(enrichJob);
  const filteredJobs = enriched.filter((j) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      j.jobId.toLowerCase().includes(q) ||
      j.resolvedName.toLowerCase().includes(q) ||
      j.resolvedEmail.toLowerCase().includes(q) ||
      j.resolvedWhatsapp.toLowerCase().includes(q) ||
      (j.documentName || "").toLowerCase().includes(q)
    );
  });

  const getPreviewText = (job: any, errType: ManualErrorChoice) => {
    const meta = ERROR_OPTIONS.find((o) => o.value === errType) || ERROR_OPTIONS[0];
    const tpl = templates[errType] || DEFAULT_MESSAGE_TEMPLATES[errType];
    const amountRupees = `₹${((job.pricing?.finalPayablePaise || 0) / 100).toFixed(2)}`;
    return renderMessageTemplate(tpl.body, {
      customerName: job.resolvedName,
      faultTitle: meta.faultTitle,
      machineName: job.resolvedMachineName,
      machineId: job.machineId || "UNIVERSAL",
      documentName: job.documentName || "document.pdf",
      jobId: job.jobId,
      orderId: job.orderId || "-",
      totalPages: String(job.configuration?.totalPagesToPrint || 1),
      copies: String(job.configuration?.copies || 1),
      colorMode: String(job.configuration?.colorMode || "bw").toUpperCase(),
      amountRupees,
      hardwareDisplay: meta.faultTitle,
      time: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    });
  };

  const handleSendAffectionMsg = async () => {
    if (!activeJob) return;
    setPushingAffection(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/manual-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-affection",
          jobId: activeJob.jobId,
          errorType: selectedErrorType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to push affection message");
      }
      setToast({
        type: data.whatsappSent || data.emailSent ? "success" : "error",
        text: `Affection alert pushed for ${activeJob.jobId} — WhatsApp: ${
          data.whatsappSent ? "Sent" : data.whatsappError || "Failed"
        }, Email: ${data.emailSent ? "Sent" : "Failed"}`,
      });
      setActiveJob(null);
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Failed to send affection message" });
    } finally {
      setPushingAffection(false);
    }
  };

  const handleSendRefundMsg = async (job: any) => {
    const amountRupees = `₹${((job.pricing?.finalPayablePaise || 0) / 100).toFixed(2)}`;
    if (
      !confirm(
        `Send Refund Successful message (${amountRupees}) to ${job.resolvedName} on WhatsApp (+${
          job.resolvedWhatsapp || "N/A"
        }) & Email (${job.resolvedEmail || "N/A"}) and mark job REFUNDED?`
      )
    ) {
      return;
    }

    setRefundingJobId(job.jobId);
    setToast(null);
    try {
      const res = await fetch("/api/admin/manual-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send-refund",
          jobId: job.jobId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to push refund message");
      }
      setToast({
        type: "success",
        text: `Refund Successful message pushed for ${job.jobId}! WhatsApp: ${
          data.whatsappSent ? "Sent" : data.whatsappError || "No number"
        }, Email: ${data.emailSent ? "Sent" : "Failed"}`,
      });
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Refund push failed" });
    } finally {
      setRefundingJobId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-6xl font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
            Manual Push — Print Jobs
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Manually push real error affection notices (Paper Jam, No Ink, No Paper, Unknown) or Refund Successful messages to any customer print job.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job ID, user, document..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-white rounded-xl border border-neutral-200 focus:border-[#0c831f] outline-none"
          />
        </div>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-semibold ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 cursor-pointer border-0 bg-transparent text-current"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Jobs List */}
      <div className="space-y-3">
        {filteredJobs.length === 0 ? (
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-12 text-center text-xs text-neutral-500 shadow-2xs">
            No print jobs found.
          </div>
        ) : (
          filteredJobs.map((job) => {
            const amountRupees = ((job.pricing?.finalPayablePaise || 0) / 100).toFixed(2);
            const isRefunded = job.payment?.status === "REFUNDED";

            return (
              <div
                key={job.jobId}
                className="bg-white border border-neutral-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-neutral-900">
                      {job.resolvedName}
                    </span>
                    <span className="font-mono text-[11px] bg-neutral-100 px-2 py-0.5 rounded text-neutral-700">
                      {job.jobId}
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isRefunded
                          ? "bg-emerald-100 text-[#0c831f]"
                          : job.payment?.status === "PAID"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      Pay: {job.payment?.status || "PENDING"}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                      Print: {job.printing?.status || "QUEUED"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Printer className="w-3.5 h-3.5 text-neutral-400" />
                      <strong className="text-neutral-800">{job.documentName || "Document"}</strong>
                    </span>
                    <span>
                      {job.configuration?.totalPagesToPrint || 1} pg ×{" "}
                      {job.configuration?.copies || 1} (
                      {String(job.configuration?.colorMode || "bw").toUpperCase()})
                    </span>
                    <span className="font-bold text-neutral-900 inline-flex items-center">
                      <IndianRupee className="w-3 h-3" />
                      {amountRupees}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500">
                    <span>Kiosk: {job.resolvedMachineName}</span>
                    <span>
                      WhatsApp:{" "}
                      {job.resolvedWhatsapp ? `+${job.resolvedWhatsapp}` : "Not saved"}
                    </span>
                    <span>Email: {job.resolvedEmail || "Not saved"}</span>
                    <span>
                      {job.createdAt
                        ? new Date(job.createdAt).toLocaleString("en-IN")
                        : ""}
                    </span>
                  </div>
                </div>

                {/* Right Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedErrorType("PAPER_JAM");
                      setActiveJob(job);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    <span>Send Affection Msg</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendRefundMsg(job)}
                    disabled={refundingJobId === job.jobId}
                    className={`px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 border-0 cursor-pointer disabled:opacity-50 ${
                      isRefunded
                        ? "bg-emerald-50 hover:bg-emerald-100 text-[#0c831f]"
                        : "bg-[#0c831f] hover:bg-[#0a6e1a] text-white"
                    }`}
                  >
                    {isRefunded ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {refundingJobId === job.jobId
                        ? "Sending..."
                        : isRefunded
                        ? "Resend Refund Successful"
                        : "Refund Successful"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Send Affection Msg Modal */}
      {activeJob && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setActiveJob(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Send Print Affection Message
                </h3>
                <p className="text-xs text-neutral-500">
                  {activeJob.resolvedName} • {activeJob.jobId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveJob(null)}
                className="p-1.5 rounded-full hover:bg-neutral-100 text-neutral-500 cursor-pointer border-0 bg-transparent"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Radio Buttons: Paper Jam, No Ink, No Paper, Unknown */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block">
                Select Error Type
              </span>
              <div className="grid grid-cols-2 gap-2">
                {ERROR_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs font-bold transition-all ${
                      selectedErrorType === opt.value
                        ? "border-[#0c831f] bg-emerald-50 text-[#0c831f]"
                        : "border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100"
                    }`}
                  >
                    <input
                      type="radio"
                      name="affectionErrorType"
                      value={opt.value}
                      checked={selectedErrorType === opt.value}
                      onChange={() => setSelectedErrorType(opt.value)}
                      className="accent-[#0c831f]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Live Exact Message Preview */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block">
                Exact Message Preview (Matches Live Auto-Alert Template)
              </span>
              <div className="p-3.5 rounded-xl bg-[#e7f8e9] border border-emerald-200 text-xs text-neutral-900 whitespace-pre-wrap leading-relaxed font-sans">
                {getPreviewText(activeJob, selectedErrorType)}
              </div>
              <p className="text-[11px] text-neutral-500">
                Will send to WhatsApp ({activeJob.resolvedWhatsapp ? `+${activeJob.resolvedWhatsapp}` : "Not set"}) and Email ({activeJob.resolvedEmail || "Not set"}).
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActiveJob(null)}
                className="px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-bold text-xs cursor-pointer border-0"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendAffectionMsg}
                disabled={pushingAffection}
                className="px-4 py-2 rounded-xl bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{pushingAffection ? "Sending..." : "Send Affection Msg"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
