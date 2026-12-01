"use client";

import React, { useEffect, useState } from "react";
import {
  RotateCcw,
  MessageSquare,
  Mail,
  CheckCircle2,
  AlertTriangle,
  Send,
  X,
  Printer,
  Clock,
  IndianRupee,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";
import { AffectedPrintJob } from "@printmart/shared";

const PRESET_MESSAGES = [
  "Your print issue has been resolved. You may collect fresh prints at the kiosk.",
  "Apologies for the inconvenience! Please reply with your UPI ID if needed for expedited refund.",
  "Your reprint credit has been issued. Feel free to visit any PrintMart kiosk.",
];

export default function AdminAffectionsPage() {
  const [records, setRecords] = useState<AffectedPrintJob[]>([]);
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "REFUNDED">("ALL");

  // Custom Message Modal
  const [activeRecord, setActiveRecord] = useState<AffectedPrintJob | null>(null);
  const [customText, setCustomText] = useState<string>("");
  const [sendViaWhatsapp, setSendViaWhatsapp] = useState<boolean>(true);
  const [sendViaEmail, setSendViaEmail] = useState<boolean>(true);
  const [sendingMsg, setSendingMsg] = useState<boolean>(false);

  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  useEffect(() => {
    const affRef = ref(database, "affectedJobs");
    const unsub = onValue(affRef, (snap) => {
      if (snap.exists()) {
        const list = Object.values(snap.val()) as AffectedPrintJob[];
        setRecords(list.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0)));
      } else {
        setRecords([]);
      }
    });
    return () => unsub();
  }, []);

  const openCustomMessageModal = (rec: AffectedPrintJob) => {
    setActiveRecord(rec);
    setCustomText("");
    setSendViaWhatsapp(Boolean(rec.customerWhatsapp));
    setSendViaEmail(Boolean(rec.customerEmail));
  };

  const handleSendCustomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecord || !customText.trim()) return;
    setSendingMsg(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/affections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "custom-message",
          affectionId: activeRecord.affectionId,
          message: customText.trim(),
          viaWhatsapp: sendViaWhatsapp,
          viaEmail: sendViaEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to send message");
      }
      setToast({
        type: data.whatsappSent || data.emailSent ? "success" : "error",
        text: `Message sent — WhatsApp: ${data.whatsappSent ? "Delivered" : "Skipped/Failed"}, Email: ${data.emailSent ? "Delivered" : "Skipped/Failed"}${data.whatsappError ? ` (${data.whatsappError})` : ""}`,
      });
      setActiveRecord(null);
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Failed to send custom message" });
    } finally {
      setSendingMsg(false);
    }
  };

  const handleIssueRefund = async (rec: AffectedPrintJob) => {
    const rupees = ((rec.finalPayablePaise || 0) / 100).toFixed(2);
    if (
      !confirm(
        `Mark ₹${rupees} as REFUNDED for ${rec.customerName} (${rec.jobId}) and send confirmation on WhatsApp & Email?`
      )
    ) {
      return;
    }

    setRefundingId(rec.affectionId);
    setToast(null);
    try {
      const res = await fetch("/api/admin/affections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refund",
          affectionId: rec.affectionId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Refund notification failed");
      }
      setToast({
        type: "success",
        text: `Refund confirmed for ₹${rupees}! WhatsApp: ${data.refundWhatsappSent ? "Sent" : "No number/Not paired"}, Email: ${data.refundEmailSent ? "Sent" : "Failed"}`,
      });
    } catch (err: any) {
      setToast({ type: "error", text: err?.message || "Refund action failed" });
    } finally {
      setRefundingId(null);
    }
  };

  const pendingCount = records.filter((r) => r.refundStatus !== "REFUNDED").length;
  const refundedCount = records.filter((r) => r.refundStatus === "REFUNDED").length;

  const filtered = records.filter((r) => {
    if (filter === "PENDING") return r.refundStatus !== "REFUNDED";
    if (filter === "REFUNDED") return r.refundStatus === "REFUNDED";
    return true;
  });

  return (
    <div className="flex flex-col gap-6 max-w-6xl font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
            Print Job Affections &amp; Refunds
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Print jobs executed within 2 minutes of a Paper Jam, Paper Empty, or No Ink incident. Send custom updates or confirm refunds.
          </p>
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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200/80 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider block">
              Total Potentially Affected
            </span>
            <span className="text-2xl font-black text-neutral-900">{records.length}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-neutral-200/80 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider block">
              Pending Action / Review
            </span>
            <span className="text-2xl font-black text-rose-600">{pendingCount}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-neutral-200/80 rounded-2xl p-4 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-neutral-500 uppercase tracking-wider block">
              Refunded &amp; Notified
            </span>
            <span className="text-2xl font-black text-[#0c831f]">{refundedCount}</span>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0c831f] flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-1 p-1 bg-neutral-200/70 rounded-xl w-fit">
        {(["ALL", "PENDING", "REFUNDED"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border-0 ${
              filter === tab
                ? "bg-white text-neutral-900 shadow-xs"
                : "text-neutral-600 hover:text-neutral-900"
            }`}
          >
            {tab === "ALL" ? `All (${records.length})` : tab === "PENDING" ? `Pending (${pendingCount})` : `Refunded (${refundedCount})`}
          </button>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-neutral-200/80 rounded-2xl p-12 text-center space-y-2 shadow-2xs">
          <CheckCircle2 className="w-9 h-9 text-[#0c831f] mx-auto" />
          <h3 className="text-sm font-bold text-neutral-900">
            No Affected Print Jobs
          </h3>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Whenever a Paper Jam, Paper Empty, or No Ink fault happens within 2 minutes of a print job, the customer&apos;s job appears here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rec) => {
            const amountRupees = ((rec.finalPayablePaise || 0) / 100).toFixed(2);
            const isRefunded = rec.refundStatus === "REFUNDED";

            return (
              <div
                key={rec.affectionId}
                className="bg-white border border-neutral-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-neutral-900">
                        {rec.customerName || "Customer"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                        {rec.faultTitle}
                      </span>
                      {isRefunded ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-[#0c831f]">
                          REFUNDED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          7h Refund Window
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-600">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Printer className="w-3.5 h-3.5 text-neutral-400" />
                        <strong className="text-neutral-800">{rec.documentName}</strong>
                      </span>
                      <span className="font-mono text-[11px] bg-neutral-100 px-1.5 py-0.5 rounded">
                        {rec.jobId}
                      </span>
                      <span>
                        {rec.totalPagesToPrint} pg × {rec.copies} ({String(rec.colorMode).toUpperCase()})
                      </span>
                      <span className="font-bold text-neutral-900 inline-flex items-center">
                        <IndianRupee className="w-3 h-3" />
                        {amountRupees}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500">
                      <span>Kiosk: {rec.machineName}</span>
                      <span>
                        WhatsApp: {rec.customerWhatsapp ? `+${rec.customerWhatsapp}` : "Not set"}
                      </span>
                      <span>Email: {rec.customerEmail || "Not set"}</span>
                      <span>
                        Detected: {new Date(rec.detectedAt).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-bold">
                      <span
                        className={`px-2 py-0.5 rounded-md ${
                          rec.autoWhatsappSent
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-neutral-100 text-neutral-500"
                        }`}
                      >
                        7h Notice WA: {rec.autoWhatsappSent ? "Sent" : "Not Sent"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md ${
                          rec.autoEmailSent
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-neutral-100 text-neutral-500"
                        }`}
                      >
                        7h Notice Email: {rec.autoEmailSent ? "Sent" : "Not Sent"}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openCustomMessageModal(rec)}
                      className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Custom Message</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleIssueRefund(rec)}
                      disabled={isRefunded || refundingId === rec.affectionId}
                      className={`px-3.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 border-0 transition-all ${
                        isRefunded
                          ? "bg-emerald-50 text-[#0c831f] cursor-default"
                          : "bg-[#0c831f] hover:bg-[#0a6e1a] text-white cursor-pointer disabled:opacity-50"
                      }`}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        {isRefunded
                          ? "Refunded"
                          : refundingId === rec.affectionId
                          ? "Processing..."
                          : "Refund"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Custom Messages History */}
                {Array.isArray(rec.customMessages) && rec.customMessages.length > 0 && (
                  <div className="pt-2 border-t border-neutral-100 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
                      Custom Messages Sent
                    </span>
                    {rec.customMessages.map((m) => (
                      <div
                        key={m.id}
                        className="text-xs bg-neutral-50 px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-neutral-800">{m.message}</span>
                        <span className="text-[10px] text-neutral-500 font-mono">
                          WA: {m.whatsappSent ? "OK" : "-"} • Email: {m.emailSent ? "OK" : "-"} •{" "}
                          {new Date(m.sentAt).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Message Modal */}
      {activeRecord && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setActiveRecord(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Send Custom Message
                </h3>
                <p className="text-xs text-neutral-500">
                  To: {activeRecord.customerName} ({activeRecord.jobId})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="p-1.5 rounded-full hover:bg-neutral-100 text-neutral-500 cursor-pointer border-0 bg-transparent"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendCustomMessage} className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {PRESET_MESSAGES.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setCustomText(preset)}
                    className="text-[10px] font-semibold px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer border-0 text-left"
                  >
                    + Preset {i + 1}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="Type your custom update for the customer..."
                required
                className="w-full p-3 text-xs bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none resize-none"
              />

              <div className="space-y-2 bg-neutral-50 p-3 rounded-xl text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
                  Delivery Channels
                </span>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="inline-flex items-center gap-2 font-semibold text-neutral-800">
                    <MessageSquare className="w-3.5 h-3.5 text-[#0c831f]" />
                    <span>
                      WhatsApp ({activeRecord.customerWhatsapp ? `+${activeRecord.customerWhatsapp}` : "No number"})
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={sendViaWhatsapp}
                    disabled={!activeRecord.customerWhatsapp}
                    onChange={(e) => setSendViaWhatsapp(e.target.checked)}
                    className="w-4 h-4 accent-[#0c831f]"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="inline-flex items-center gap-2 font-semibold text-neutral-800">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>Email ({activeRecord.customerEmail || "No email"})</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={sendViaEmail}
                    disabled={!activeRecord.customerEmail}
                    onChange={(e) => setSendViaEmail(e.target.checked)}
                    className="w-4 h-4 accent-[#0c831f]"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveRecord(null)}
                  className="px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 font-bold text-xs cursor-pointer border-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingMsg || (!sendViaWhatsapp && !sendViaEmail)}
                  className="px-4 py-2 rounded-xl bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingMsg ? "Sending..." : "Send Message"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
