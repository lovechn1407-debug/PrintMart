"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  FileText,
  Save,
  RotateCcw,
  Bold,
  Italic,
  Strikethrough,
  Code,
  GripVertical,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  MessageSquare,
  Mail,
  Copy,
  Check,
  ChevronRight,
} from "lucide-react";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  TEMPLATE_VARIABLES,
  renderMessageTemplate,
  stripWhatsappFormattingForEmail,
  buildOrderConfirmedStyleEmailHtml,
  NotificationCategory,
} from "@/lib/templateService";
import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";

const TEMPLATE_ORDER: MessageTemplateKey[] = [
  "PAPER_JAM",
  "OUT_OF_PAPER",
  "NO_INK",
  "UNKNOWN_ERROR",
  "REFUND_SUCCESS",
  "CUSTOM_MESSAGE",
  "ADMIN_ALERT",
];

function getTemplateCategory(key: MessageTemplateKey): NotificationCategory {
  if (key === "REFUND_SUCCESS") return "refund";
  if (key === "CUSTOM_MESSAGE") return "custom";
  return "error";
}

function renderWhatsappFormattedPreview(text: string): React.ReactNode[] {
  // Split into lines cleanly and render WhatsApp formatting tokens
  return text.split("\n").map((line, lineIdx) => {
    const tokens = line.split(/(```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
    return (
      <div key={lineIdx} className="min-h-[1.25em]">
        {tokens.map((part, i) => {
          if (part.startsWith("```") && part.endsWith("```") && part.length > 6) {
            return (
              <code
                key={i}
                className="bg-black/10 px-1 py-0.5 rounded font-mono text-[11px]"
              >
                {part.slice(3, -3)}
              </code>
            );
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <strong key={i}>{part.slice(1, -1)}</strong>;
          }
          if (part.startsWith("_") && part.endsWith("_") && part.length > 2) {
            return <em key={i}>{part.slice(1, -1)}</em>;
          }
          if (part.startsWith("~") && part.endsWith("~") && part.length > 2) {
            return <del key={i}>{part.slice(1, -1)}</del>;
          }
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
      </div>
    );
  });
}

export default function AdminMessageTemplatesPage() {
  const [templates, setTemplates] = useState<
    Record<MessageTemplateKey, StoredMessageTemplate>
  >(DEFAULT_MESSAGE_TEMPLATES);
  const [activeKey, setActiveKey] = useState<MessageTemplateKey>("PAPER_JAM");
  const [subject, setSubject] = useState<string>(DEFAULT_MESSAGE_TEMPLATES.PAPER_JAM.subject);
  const [body, setBody] = useState<string>(DEFAULT_MESSAGE_TEMPLATES.PAPER_JAM.body);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<"subject" | "body" | null>(null);
  const [previewMode, setPreviewMode] = useState<"order-card" | "whatsapp">("order-card");
  const [copiedHtml, setCopiedHtml] = useState<boolean>(false);

  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/admin/templates", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.templates) {
          setTemplates(d.templates);
          setSubject(d.templates[activeKey]?.subject || "");
          setBody(d.templates[activeKey]?.body || "");
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTemplate = (key: MessageTemplateKey) => {
    setActiveKey(key);
    setSubject(templates[key]?.subject || DEFAULT_MESSAGE_TEMPLATES[key].subject);
    setBody(templates[key]?.body || DEFAULT_MESSAGE_TEMPLATES[key].body);
    setFeedback(null);
  };

  const insertTokenInto = (target: "subject" | "body", token: string) => {
    if (target === "subject") {
      const el = subjectRef.current;
      const start = el?.selectionStart ?? subject.length;
      const end = el?.selectionEnd ?? subject.length;
      const next = subject.slice(0, start) + token + subject.slice(end);
      setSubject(next);
      setTimeout(() => {
        el?.focus();
        el?.setSelectionRange(start + token.length, start + token.length);
      }, 10);
      return;
    }

    const el = bodyRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    }, 10);
  };

  const wrapWhatsappFormat = (prefix: string, suffix = prefix) => {
    const el = bodyRef.current;
    if (!el) return;
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const selected = body.slice(start, end) || "text";
    const next = body.slice(0, start) + prefix + selected + suffix + body.slice(end);
    setBody(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length
      );
    }, 10);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          key: activeKey,
          subject,
          body,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Save failed");
      }
      setTemplates((prev) => ({ ...prev, [activeKey]: data.template }));
      setFeedback({
        type: "success",
        text: `Saved "${DEFAULT_MESSAGE_TEMPLATES[activeKey].label}" template.`,
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to save template" });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", key: activeKey }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Reset failed");
      }
      setTemplates((prev) => ({ ...prev, [activeKey]: data.template }));
      setSubject(data.template.subject);
      setBody(data.template.body);
      setFeedback({
        type: "success",
        text: "Template restored to default.",
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to reset template" });
    } finally {
      setSaving(false);
    }
  };

  const sampleValues: Record<string, string> = {};
  TEMPLATE_VARIABLES.forEach((v) => {
    const cleanKey = v.token.replace(/\{\{|\}\}/g, "");
    sampleValues[cleanKey] = v.sample;
  });
  sampleValues.affectedCount = "2";

  const previewBody = renderMessageTemplate(body, sampleValues);
  const previewSubject = renderMessageTemplate(subject, sampleValues);

  const previewCategory = getTemplateCategory(activeKey);
  const previewTitle =
    activeKey === "REFUND_SUCCESS"
      ? "Refund Processed!"
      : activeKey === "CUSTOM_MESSAGE"
      ? "PrintMart Support Update"
      : activeKey === "ADMIN_ALERT"
      ? "Hardware Fault Alert"
      : sampleValues.faultTitle;
  const previewHighlightLabel =
    activeKey === "REFUND_SUCCESS"
      ? "Refunded Amount"
      : activeKey === "CUSTOM_MESSAGE"
      ? "Support Notification"
      : "7-Hour Full Refund Guarantee";
  const previewHighlightValue =
    activeKey === "REFUND_SUCCESS"
      ? `${sampleValues.amountRupees} • REFUNDED`
      : activeKey === "CUSTOM_MESSAGE"
      ? sampleValues.documentName
      : sampleValues.amountRupees;

  const handleCopyOrderCardHtml = () => {
    const html = buildOrderConfirmedStyleEmailHtml({
      category: previewCategory,
      title: previewTitle,
      subtitle: DEFAULT_MESSAGE_TEMPLATES[activeKey].description,
      highlightLabel: previewHighlightLabel,
      highlightValue: previewHighlightValue,
      message: previewBody,
      documentName: sampleValues.documentName,
      jobId: sampleValues.jobId,
      orderId: sampleValues.orderId,
      machineName: sampleValues.machineName,
      specs: `${sampleValues.totalPages} pg × ${sampleValues.copies} (${sampleValues.colorMode})`,
      amountRupees: sampleValues.amountRupees,
      dateStr: sampleValues.time,
    });
    navigator.clipboard.writeText(html);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 2000);
  };

  return (
    <div className="flex flex-col gap-6 max-w-6xl font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
            Message Templates
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Customize automated error, refund, and admin alert templates with WhatsApp formatting and drag-and-drop variables.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving || loading}
            className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || loading}
            className="px-4 py-2 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer border-0 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save Template"}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center gap-2 text-xs font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Template Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {TEMPLATE_ORDER.map((k) => {
          const meta = DEFAULT_MESSAGE_TEMPLATES[k];
          const isSelected = activeKey === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => selectTemplate(k)}
              className={`p-3 rounded-xl text-left border transition-all cursor-pointer ${
                isSelected
                  ? "bg-white border-[#0c831f] ring-2 ring-[#0c831f]/20 shadow-xs"
                  : "bg-white/70 border-neutral-200/80 hover:bg-white"
              }`}
            >
              <span className="text-[11px] font-bold text-neutral-900 block leading-snug">
                {meta.label}
              </span>
              <span className="text-[10px] font-mono text-neutral-400 block mt-0.5">
                {k}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Variable Palette (Drag & Drop + Click) */}
        <div className="lg:col-span-4 bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs space-y-3 h-fit">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">
              Variables (Drag &amp; Drop)
            </h2>
            <p className="text-[11px] text-neutral-500 mt-0.5">
              Drag any variable onto the Subject or Message box below, or click to insert at cursor.
            </p>
          </div>

          <div className="space-y-1.5">
            {TEMPLATE_VARIABLES.map((v) => (
              <div
                key={v.token}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", v.token);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => insertTokenInto("body", v.token)}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-neutral-50 hover:bg-emerald-50 border border-neutral-200/70 cursor-grab active:cursor-grabbing transition-colors select-none"
                title="Drag to Subject/Message or click to insert"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GripVertical className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span className="text-xs font-semibold text-neutral-800 truncate">
                    {v.label}
                  </span>
                </div>
                <code className="text-[10px] font-mono font-bold text-[#0c831f] bg-white px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                  {v.token}
                </code>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Editor + Live WhatsApp Preview */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-neutral-100">
              <FileText className="w-4 h-4 text-[#0c831f]" />
              <div>
                <h2 className="text-sm font-bold text-neutral-900">
                  {DEFAULT_MESSAGE_TEMPLATES[activeKey].label}
                </h2>
                <p className="text-[11px] text-neutral-500">
                  {DEFAULT_MESSAGE_TEMPLATES[activeKey].description}
                </p>
              </div>
            </div>

            {/* Subject Drop Zone */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-700 block">
                Email Subject
              </label>
              <input
                ref={subjectRef}
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverTarget("subject");
                }}
                onDragLeave={() => setDragOverTarget(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverTarget(null);
                  const token = e.dataTransfer.getData("text/plain");
                  if (token) insertTokenInto("subject", token);
                }}
                className={`w-full h-10 px-3 text-xs bg-neutral-50 rounded-xl border outline-none transition-all ${
                  dragOverTarget === "subject"
                    ? "border-[#0c831f] ring-2 ring-[#0c831f]/25 bg-emerald-50/40"
                    : "border-neutral-200 focus:border-[#0c831f] focus:bg-white"
                }`}
              />
            </div>

            {/* WhatsApp Formatting Bar + Body Drop Zone */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-neutral-700">
                  Message Body (WhatsApp &amp; Email)
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => wrapWhatsappFormat("*")}
                    className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer border-0"
                    title="Bold (*text*)"
                  >
                    <Bold className="w-3 h-3" />
                    <span>*Bold*</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => wrapWhatsappFormat("_")}
                    className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer border-0"
                    title="Italic (_text_)"
                  >
                    <Italic className="w-3 h-3" />
                    <span>_Italic_</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => wrapWhatsappFormat("~")}
                    className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer border-0"
                    title="Strikethrough (~text~)"
                  >
                    <Strikethrough className="w-3 h-3" />
                    <span>~Strike~</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => wrapWhatsappFormat("```")}
                    className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer border-0"
                    title="Monospace (```text```)"
                  >
                    <Code className="w-3 h-3" />
                    <span>```Mono```</span>
                  </button>
                </div>
              </div>

              <textarea
                ref={bodyRef}
                rows={10}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverTarget("body");
                }}
                onDragLeave={() => setDragOverTarget(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverTarget(null);
                  const token = e.dataTransfer.getData("text/plain");
                  if (token) insertTokenInto("body", token);
                }}
                className={`w-full p-3.5 text-xs font-mono rounded-xl border outline-none resize-y leading-relaxed transition-all ${
                  dragOverTarget === "body"
                    ? "border-[#0c831f] ring-2 ring-[#0c831f]/25 bg-emerald-50/40"
                    : "border-neutral-200 bg-neutral-50 focus:border-[#0c831f] focus:bg-white"
                }`}
              />
            </div>
          </div>

          {/* Live Order-Confirmed-Style UI Card + WhatsApp Preview */}
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setPreviewMode("order-card")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border-0 cursor-pointer transition-all ${
                    previewMode === "order-card"
                      ? "bg-white text-neutral-900 shadow-xs"
                      : "text-neutral-600 hover:text-neutral-900 bg-transparent"
                  }`}
                >
                  <Mail className="w-3.5 h-3.5 text-[#0c831f]" />
                  <span>Email UI (Order Confirmed Style)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode("whatsapp")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border-0 cursor-pointer transition-all ${
                    previewMode === "whatsapp"
                      ? "bg-white text-neutral-900 shadow-xs"
                      : "text-neutral-600 hover:text-neutral-900 bg-transparent"
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5 text-[#0c831f]" />
                  <span>WhatsApp Preview</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyOrderCardHtml}
                className="px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border-0 self-start sm:self-auto"
              >
                {copiedHtml ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedHtml ? "HTML Copied!" : "Copy Email HTML"}</span>
              </button>
            </div>

            <div className="text-[11px] text-neutral-500 font-mono truncate">
              Subject: {previewSubject}
            </div>

            {previewMode === "order-card" ? (
              /* Matches Print Order Confirmed! Card UI in /user/print */
              <div className="p-5 sm:p-6 rounded-2xl bg-[#faf7ee] border border-amber-100/80">
                <div className="bg-white rounded-2xl p-6 sm:p-7 border border-neutral-100 shadow-[0_2px_10px_rgba(0,0,0,0.03)] text-center max-w-md mx-auto flex flex-col items-center">
                  <img
                    src="/brand/printmart-logo.webp"
                    alt="PrintMart"
                    className="h-7 w-auto object-contain mb-3"
                  />

                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-2xs ${
                      previewCategory === "refund"
                        ? "bg-[#eefaf0] text-[#0c831f]"
                        : previewCategory === "error"
                        ? "bg-rose-50 text-rose-600"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {previewCategory === "refund" ? (
                      <CheckCircle2 className="w-7 h-7" />
                    ) : previewCategory === "error" ? (
                      <AlertTriangle className="w-7 h-7" />
                    ) : (
                      <MessageSquare className="w-7 h-7" />
                    )}
                  </div>

                  <h2 className="text-xl font-bold text-[#1c1c1c] tracking-tight">
                    {previewTitle}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1 max-w-xs leading-relaxed">
                    {DEFAULT_MESSAGE_TEMPLATES[activeKey].description}
                  </p>

                  {/* Highlight Box (matches "Your 6-Digit Universal OTP" box) */}
                  <div
                    className={`w-full my-4 p-3.5 rounded-xl flex items-center justify-between gap-2 ${
                      previewCategory === "error"
                        ? "bg-rose-50"
                        : "bg-[#eefaf0]"
                    }`}
                  >
                    <div className="text-left">
                      <span
                        className={`text-[10px] uppercase font-bold tracking-wider block ${
                          previewCategory === "error"
                            ? "text-rose-800"
                            : "text-emerald-800"
                        }`}
                      >
                        {previewHighlightLabel}
                      </span>
                      <span
                        className={`text-lg font-black tracking-tight ${
                          previewCategory === "error"
                            ? "text-rose-600"
                            : "text-[#0c831f]"
                        }`}
                      >
                        {previewHighlightValue}
                      </span>
                    </div>
                    <span className="h-8 px-3 rounded-lg bg-white border border-neutral-200/80 text-[11px] font-semibold text-neutral-800 shadow-2xs flex items-center gap-1 shrink-0">
                      <span>{sampleValues.jobId.slice(0, 12)}...</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  {/* Cream Info Box (matches "How to release your print" #fbf9f3 box) */}
                  <div className="w-full bg-[#fbf9f3] rounded-xl p-3.5 mb-3 text-left">
                    <span className="text-[11px] font-bold text-neutral-800 uppercase tracking-wider block mb-1.5">
                      Message Details
                    </span>
                    <div className="text-xs text-neutral-700 leading-relaxed whitespace-pre-line font-normal">
                      {stripWhatsappFormattingForEmail(previewBody)}
                    </div>
                  </div>

                  <div className="w-full bg-[#fbf9f3] rounded-xl p-3.5 mb-4 text-left space-y-1 text-xs">
                    <span className="text-[11px] font-bold text-neutral-800 uppercase tracking-wider block mb-1.5">
                      Order Summary
                    </span>
                    <div className="flex justify-between">
                      <span className="text-neutral-500">Document</span>
                      <span className="font-semibold text-neutral-900">{sampleValues.documentName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-500">Kiosk</span>
                      <span className="font-semibold text-neutral-900">{sampleValues.machineName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-500">Specs</span>
                      <span className="font-semibold text-neutral-900">
                        {sampleValues.totalPages} pg × {sampleValues.copies} ({sampleValues.colorMode})
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-11 rounded-xl bg-[#0c831f] text-white text-xs sm:text-[13px] font-bold flex items-center justify-center gap-2 shadow-xs">
                    <span>My Print Jobs</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-[#efeae2]">
                <div className="max-w-md bg-[#d9fdd3] text-neutral-900 rounded-2xl rounded-tl-sm px-4 py-3 shadow-xs text-xs leading-relaxed space-y-0.5">
                  {renderWhatsappFormattedPreview(previewBody)}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
