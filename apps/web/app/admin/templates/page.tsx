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
import {
  AdminAlert,
  AdminPageHeader,
  AdminTextArea,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
  Tabs,
} from "@/components/admin/AdminUI";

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
  return text.split("\n").map((line, lineIdx) => {
    const tokens = line.split(/(```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
    return (
      <div key={lineIdx} className="min-h-[1.25em]">
        {tokens.map((part, i) => {
          if (part.startsWith("```") && part.endsWith("```") && part.length > 6) {
            return (
              <code key={i} className="bg-black/10 px-1 py-0.5 rounded font-mono text-[11px]">
                {part.slice(3, -3)}
              </code>
            );
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <strong key={i}>{part.slice(1, -1)}</strong>;
          if (part.startsWith("_") && part.endsWith("_") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
          if (part.startsWith("~") && part.endsWith("~") && part.length > 2) return <del key={i}>{part.slice(1, -1)}</del>;
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
      </div>
    );
  });
}

export default function AdminMessageTemplatesPage() {
  const [templates, setTemplates] = useState<Record<MessageTemplateKey, StoredMessageTemplate>>(
    DEFAULT_MESSAGE_TEMPLATES
  );
  const [activeKey, setActiveKey] = useState<MessageTemplateKey>("PAPER_JAM");
  const [subject, setSubject] = useState<string>(DEFAULT_MESSAGE_TEMPLATES.PAPER_JAM.subject);
  const [body, setBody] = useState<string>(DEFAULT_MESSAGE_TEMPLATES.PAPER_JAM.body);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "danger"; text: string } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<"subject" | "body" | null>(null);
  const [previewMode, setPreviewMode] = useState<string>("order-card");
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
    const el = target === "subject" ? subjectRef.current : bodyRef.current;
    const current = target === "subject" ? subject : body;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    if (target === "subject") setSubject(next);
    else setBody(next);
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
    setBody(body.slice(0, start) + prefix + selected + suffix + body.slice(end));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 10);
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", key: activeKey, subject, body }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed");
      setTemplates((prev) => ({ ...prev, [activeKey]: data.template }));
      setFeedback({ type: "success", text: `Saved "${DEFAULT_MESSAGE_TEMPLATES[activeKey].label}" template.` });
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Failed to save template" });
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
      if (!res.ok || !data.success) throw new Error(data.error || "Reset failed");
      setTemplates((prev) => ({ ...prev, [activeKey]: data.template }));
      setSubject(data.template.subject);
      setBody(data.template.body);
      setFeedback({ type: "success", text: "Template restored to default." });
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Failed to reset template" });
    } finally {
      setSaving(false);
    }
  };

  const sampleValues: Record<string, string> = {};
  TEMPLATE_VARIABLES.forEach((v) => {
    sampleValues[v.token.replace(/\{\{|\}\}/g, "")] = v.sample;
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

  const handleCopyHtml = () => {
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
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Message Templates"
        description="Customize automated error, refund, and admin alert templates with WhatsApp formatting and drag-and-drop variables."
        actions={
          <>
            <Button variant="secondary" size="sm" isDisabled={saving || loading} onPress={handleResetDefault} className="gap-1.5">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </Button>
            <Button variant="primary" size="sm" isPending={saving} isDisabled={loading} onPress={handleSave} className="gap-1.5">
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Saving..." : "Save Template"}</span>
            </Button>
          </>
        }
      />

      {feedback && <AdminAlert status={feedback.type} description={feedback.text} onDismiss={() => setFeedback(null)} />}

      {/* Template Picker (Scrollable Tabs) */}
      <Tabs
        selectedKey={activeKey}
        onSelectionChange={(k: any) => selectTemplate(String(k) as MessageTemplateKey)}
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Message templates">
            {TEMPLATE_ORDER.map((k) => (
              <Tabs.Tab key={k} id={k}>
                {DEFAULT_MESSAGE_TEMPLATES[k].label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Variables Palette */}
        <Card variant="default" className="lg:col-span-4 shadow-xs h-fit">
          <Card.Header className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
            <Card.Title className="text-sm font-bold">Variables (Drag &amp; Drop)</Card.Title>
            <Card.Description className="text-[11px] text-muted">
              Drag onto Subject/Body or tap to insert at cursor.
            </Card.Description>
          </Card.Header>
          <Separator />
          <Card.Content className="p-3 flex flex-col gap-1.5">
            {TEMPLATE_VARIABLES.map((v) => (
              <Surface
                key={v.token}
                variant="secondary"
                draggable
                onDragStart={(e: React.DragEvent) => {
                  e.dataTransfer.setData("text/plain", v.token);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => insertTokenInto("body", v.token)}
                className="rounded-xl px-3 py-2 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GripVertical className="w-3.5 h-3.5 text-muted shrink-0" />
                  <span className="text-xs font-medium text-foreground truncate">{v.label}</span>
                </div>
                <Chip size="sm" variant="soft" color="accent" className="shrink-0">
                  <Chip.Label className="font-mono text-[10px]">{v.token}</Chip.Label>
                </Chip>
              </Surface>
            ))}
          </Card.Content>
        </Card>

        {/* Editor & Preview */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          <Card variant="default" className="shadow-xs">
            <Card.Header className="flex flex-row items-center gap-2.5 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
              <FileText className="w-4 h-4 text-accent shrink-0" />
              <div className="min-w-0">
                <Card.Title className="text-sm font-bold">{DEFAULT_MESSAGE_TEMPLATES[activeKey].label}</Card.Title>
                <Card.Description className="text-[11px] text-muted truncate">
                  {DEFAULT_MESSAGE_TEMPLATES[activeKey].description}
                </Card.Description>
              </div>
            </Card.Header>
            <Separator />
            <Card.Content className="px-4 sm:px-5 py-4 flex flex-col gap-4">
              <AdminTextField
                label="Email Subject"
                inputRef={subjectRef}
                value={subject}
                onChange={setSubject}
                onDragOver={(e) => { e.preventDefault(); setDragOverTarget("subject"); }}
                onDragLeave={() => setDragOverTarget(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverTarget(null);
                  const token = e.dataTransfer.getData("text/plain");
                  if (token) insertTokenInto("subject", token);
                }}
                inputClassName={dragOverTarget === "subject" ? "ring-2 ring-accent" : ""}
              />

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Message Body (WhatsApp &amp; Email)</span>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="tertiary" onPress={() => wrapWhatsappFormat("*")} className="h-7 px-2 text-[11px] gap-1">
                      <Bold className="w-3 h-3" /><span>Bold</span>
                    </Button>
                    <Button size="sm" variant="tertiary" onPress={() => wrapWhatsappFormat("_")} className="h-7 px-2 text-[11px] gap-1">
                      <Italic className="w-3 h-3" /><span>Italic</span>
                    </Button>
                    <Button size="sm" variant="tertiary" onPress={() => wrapWhatsappFormat("~")} className="h-7 px-2 text-[11px] gap-1">
                      <Strikethrough className="w-3 h-3" /><span>Strike</span>
                    </Button>
                    <Button size="sm" variant="tertiary" onPress={() => wrapWhatsappFormat("```")} className="h-7 px-2 text-[11px] gap-1">
                      <Code className="w-3 h-3" /><span>Mono</span>
                    </Button>
                  </div>
                </div>
                <AdminTextArea
                  textareaRef={bodyRef}
                  rows={10}
                  value={body}
                  onChange={setBody}
                  onDragOver={(e) => { e.preventDefault(); setDragOverTarget("body"); }}
                  onDragLeave={() => setDragOverTarget(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverTarget(null);
                    const token = e.dataTransfer.getData("text/plain");
                    if (token) insertTokenInto("body", token);
                  }}
                  textareaClassName={`font-mono text-xs ${dragOverTarget === "body" ? "ring-2 ring-accent" : ""}`}
                />
              </div>
            </Card.Content>
          </Card>

          {/* Live Preview */}
          <Card variant="default" className="shadow-xs">
            <Card.Header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-5 pt-4 pb-3">
              <Tabs selectedKey={previewMode} onSelectionChange={(k: any) => setPreviewMode(String(k))}>
                <Tabs.ListContainer>
                  <Tabs.List aria-label="Preview format">
                    <Tabs.Tab id="order-card" className="gap-1.5">
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email UI</span>
                      <Tabs.Indicator />
                    </Tabs.Tab>
                    <Tabs.Tab id="whatsapp" className="gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                      <Tabs.Indicator />
                    </Tabs.Tab>
                  </Tabs.List>
                </Tabs.ListContainer>
              </Tabs>

              <Button size="sm" variant="secondary" onPress={handleCopyHtml} className="gap-1.5">
                {copiedHtml ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedHtml ? "Copied HTML" : "Copy Email HTML"}</span>
              </Button>
            </Card.Header>
            <Card.Content className="px-4 sm:px-5 pb-5 flex flex-col gap-3">
              <p className="text-[11px] font-mono text-muted truncate">Subject: {previewSubject}</p>

              {previewMode === "order-card" ? (
                <Surface variant="secondary" className="p-4 sm:p-6 rounded-2xl bg-[#faf7ee]">
                  <Card variant="default" className="max-w-md mx-auto shadow-xs">
                    <Card.Content className="p-5 sm:p-6 text-center flex flex-col items-center gap-3">
                      <img src="/brand/printmart-logo.webp" alt="PrintMart" className="h-7 w-auto object-contain" />
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                          previewCategory === "refund"
                            ? "bg-[#eefaf0] text-[#0c831f]"
                            : previewCategory === "error"
                            ? "bg-rose-50 text-rose-600"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {previewCategory === "refund" ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : previewCategory === "error" ? (
                          <AlertTriangle className="w-6 h-6" />
                        ) : (
                          <MessageSquare className="w-6 h-6" />
                        )}
                      </div>
                      <h3 className="text-lg font-bold text-foreground">{previewTitle}</h3>
                      <Surface
                        variant="secondary"
                        className={`w-full rounded-xl p-3 flex items-center justify-between gap-2 ${
                          previewCategory === "error" ? "bg-rose-50" : "bg-[#eefaf0]"
                        }`}
                      >
                        <div className="text-left">
                          <span className={`text-[10px] font-bold uppercase block ${previewCategory === "error" ? "text-rose-800" : "text-emerald-800"}`}>
                            {previewHighlightLabel}
                          </span>
                          <span className={`text-base font-black ${previewCategory === "error" ? "text-rose-600" : "text-[#0c831f]"}`}>
                            {previewHighlightValue}
                          </span>
                        </div>
                        <Chip size="sm" variant="soft" color="default">
                          <Chip.Label className="font-mono text-[10px]">{sampleValues.jobId.slice(0, 10)}…</Chip.Label>
                        </Chip>
                      </Surface>
                      <Surface variant="secondary" className="w-full rounded-xl p-3.5 text-left text-xs text-neutral-700 whitespace-pre-line bg-[#fbf9f3]">
                        {stripWhatsappFormattingForEmail(previewBody)}
                      </Surface>
                      <Button variant="primary" fullWidth className="gap-1.5 pointer-events-none">
                        <span>My Print Jobs</span>
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </Card.Content>
                  </Card>
                </Surface>
              ) : (
                <Surface variant="secondary" className="p-4 rounded-2xl bg-[#efeae2]">
                  <div className="max-w-md bg-[#d9fdd3] text-neutral-900 rounded-2xl rounded-tl-sm px-4 py-3 text-xs leading-relaxed space-y-0.5">
                    {renderWhatsappFormattedPreview(previewBody)}
                  </div>
                </Surface>
              )}
            </Card.Content>
          </Card>
        </div>
      </div>
    </div>
  );
}
