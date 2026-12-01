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
} from "lucide-react";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  TEMPLATE_VARIABLES,
  renderMessageTemplate,
} from "@/lib/templateService";
import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";

const TEMPLATE_ORDER: MessageTemplateKey[] = [
  "PAPER_JAM",
  "OUT_OF_PAPER",
  "NO_INK",
  "UNKNOWN_ERROR",
  "REFUND_SUCCESS",
  "ADMIN_ALERT",
];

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
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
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

          {/* Live WhatsApp Formatted Preview */}
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
                Live Rendered Preview (WhatsApp Formatting + Sample Variables)
              </h3>
              <span className="text-[11px] text-neutral-500 font-mono">
                Subject: {previewSubject}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#efeae2]">
              <div className="max-w-md bg-[#d9fdd3] text-neutral-900 rounded-2xl rounded-tl-sm px-4 py-3 shadow-xs text-xs leading-relaxed space-y-0.5">
                {renderWhatsappFormattedPreview(previewBody)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
