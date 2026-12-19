"use client";

import React, { useEffect, useState } from "react";
import {
  RotateCcw,
  MessageSquare,
  Mail,
  CheckCircle2,
  AlertTriangle,
  Send,
  Printer,
  Clock,
  IndianRupee,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";
import { AffectedPrintJob } from "@printmart/shared";
import {
  AdminAlert,
  AdminCheckbox,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminStatCard,
  AdminTextArea,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
  Tabs,
} from "@/components/admin/AdminUI";

const PRESET_MESSAGES = [
  "Your print issue has been resolved. You may collect fresh prints at the kiosk.",
  "Apologies for the inconvenience! Please reply with your UPI ID if needed for expedited refund.",
  "Your reprint credit has been issued. Feel free to visit any PrintMart kiosk.",
];

export default function AdminAffectionsPage() {
  const [records, setRecords] = useState<AffectedPrintJob[]>([]);
  const [filter, setFilter] = useState<string>("ALL");

  const [activeRecord, setActiveRecord] = useState<AffectedPrintJob | null>(null);
  const [customText, setCustomText] = useState<string>("");
  const [sendViaWhatsapp, setSendViaWhatsapp] = useState<boolean>(true);
  const [sendViaEmail, setSendViaEmail] = useState<boolean>(true);
  const [sendingMsg, setSendingMsg] = useState<boolean>(false);

  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "danger"; text: string } | null>(null);

  useEffect(() => {
    const unsub = onValue(ref(database, "affectedJobs"), (snap) => {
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

  const handleSendCustomMessage = async () => {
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
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to send message");
      setToast({
        type: data.whatsappSent || data.emailSent ? "success" : "danger",
        text: `Message sent — WhatsApp: ${data.whatsappSent ? "Delivered" : "Skipped/Failed"}, Email: ${data.emailSent ? "Delivered" : "Skipped/Failed"}${data.whatsappError ? ` (${data.whatsappError})` : ""}`,
      });
      setActiveRecord(null);
    } catch (err: any) {
      setToast({ type: "danger", text: err?.message || "Failed to send custom message" });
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
    )
      return;

    setRefundingId(rec.affectionId);
    setToast(null);
    try {
      const res = await fetch("/api/admin/affections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refund", affectionId: rec.affectionId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Refund notification failed");
      setToast({
        type: "success",
        text: `Refund confirmed for ₹${rupees}! WhatsApp: ${data.refundWhatsappSent ? "Sent" : "No number/Not paired"}, Email: ${data.refundEmailSent ? "Sent" : "Failed"}`,
      });
    } catch (err: any) {
      setToast({ type: "danger", text: err?.message || "Refund action failed" });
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
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Print Job Affections & Refunds"
        description="Jobs executed within 2 minutes of a Paper Jam, Paper Empty, or No Ink incident. Send updates or confirm refunds."
      />

      {toast && (
        <AdminAlert
          status={toast.type}
          description={toast.text}
          onDismiss={() => setToast(null)}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <AdminStatCard label="Potentially Affected" value={records.length} tone="warning" icon={<AlertTriangle className="w-5 h-5" />} />
        <AdminStatCard label="Pending Review" value={pendingCount} tone="danger" icon={<Clock className="w-5 h-5" />} />
        <AdminStatCard label="Refunded & Notified" value={refundedCount} tone="success" icon={<CheckCircle2 className="w-5 h-5" />} />
      </div>

      <Tabs selectedKey={filter} onSelectionChange={(k: any) => setFilter(String(k))}>
        <Tabs.ListContainer>
          <Tabs.List aria-label="Filter affected jobs">
            <Tabs.Tab id="ALL">All ({records.length})<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="PENDING">Pending ({pendingCount})<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="REFUNDED">Refunded ({refundedCount})<Tabs.Indicator /></Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      {filtered.length === 0 ? (
        <Card variant="default" className="shadow-xs">
          <Card.Content>
            <AdminEmptyState
              icon={<CheckCircle2 className="w-6 h-6 text-success" />}
              title="No Affected Print Jobs"
              description="Whenever a Paper Jam, Paper Empty, or No Ink fault occurs within 2 minutes of a job, it appears here automatically."
            />
          </Card.Content>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((rec) => {
            const amountRupees = ((rec.finalPayablePaise || 0) / 100).toFixed(2);
            const isRefunded = rec.refundStatus === "REFUNDED";

            return (
              <Card key={rec.affectionId} variant="default" className="shadow-xs">
                <Card.Content className="p-4 sm:p-5 flex flex-col gap-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-foreground">
                          {rec.customerName || "Customer"}
                        </span>
                        <Chip size="sm" variant="soft" color="danger">
                          <Chip.Label className="text-[10px] font-bold">{rec.faultTitle}</Chip.Label>
                        </Chip>
                        <Chip size="sm" variant="soft" color={isRefunded ? "success" : "warning"}>
                          <Chip.Label className="text-[10px] font-bold">
                            {isRefunded ? "REFUNDED" : "7h Refund Window"}
                          </Chip.Label>
                        </Chip>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Printer className="w-3.5 h-3.5 text-muted" />
                          {rec.documentName}
                        </span>
                        <Chip size="sm" variant="soft" color="default">
                          <Chip.Label className="font-mono text-[10px]">{rec.jobId}</Chip.Label>
                        </Chip>
                        <span>
                          {rec.totalPagesToPrint} pg × {rec.copies} ({String(rec.colorMode).toUpperCase()})
                        </span>
                        <span className="font-extrabold text-foreground inline-flex items-center tabular-nums">
                          <IndianRupee className="w-3 h-3" />
                          {amountRupees}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                        <span>Kiosk: {rec.machineName}</span>
                        <span>WA: {rec.customerWhatsapp ? `+${rec.customerWhatsapp}` : "Not set"}</span>
                        <span>Email: {rec.customerEmail || "Not set"}</span>
                        <span>{new Date(rec.detectedAt).toLocaleString("en-IN")}</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        <Chip size="sm" variant="soft" color={rec.autoWhatsappSent ? "success" : "default"}>
                          <Chip.Label className="text-[10px]">
                            7h Notice WA: {rec.autoWhatsappSent ? "Sent" : "Not Sent"}
                          </Chip.Label>
                        </Chip>
                        <Chip size="sm" variant="soft" color={rec.autoEmailSent ? "success" : "default"}>
                          <Chip.Label className="text-[10px]">
                            7h Notice Email: {rec.autoEmailSent ? "Sent" : "Not Sent"}
                          </Chip.Label>
                        </Chip>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => openCustomMessageModal(rec)}
                        className="gap-1.5 flex-1 sm:flex-initial"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Custom Message</span>
                      </Button>

                      <Button
                        size="sm"
                        variant={isRefunded ? "tertiary" : "primary"}
                        isDisabled={isRefunded}
                        isPending={refundingId === rec.affectionId}
                        onPress={() => handleIssueRefund(rec)}
                        className="gap-1.5 flex-1 sm:flex-initial"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {isRefunded ? "Refunded" : refundingId === rec.affectionId ? "Processing..." : "Refund"}
                        </span>
                      </Button>
                    </div>
                  </div>

                  {Array.isArray(rec.customMessages) && rec.customMessages.length > 0 && (
                    <>
                      <Separator />
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                          Custom Messages Sent
                        </span>
                        {rec.customMessages.map((m) => (
                          <Surface key={m.id} variant="secondary" className="rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-foreground">{m.message}</span>
                            <span className="text-[10px] text-muted font-mono">
                              WA: {m.whatsappSent ? "OK" : "-"} • Email: {m.emailSent ? "OK" : "-"} • {new Date(m.sentAt).toLocaleTimeString()}
                            </span>
                          </Surface>
                        ))}
                      </div>
                    </>
                  )}
                </Card.Content>
              </Card>
            );
          })}
        </div>
      )}

      {/* Custom Message Modal */}
      <AdminModal
        isOpen={Boolean(activeRecord)}
        onOpenChange={(open) => {
          if (!open) setActiveRecord(null);
        }}
        title="Send Custom Message"
        subtitle={activeRecord ? `To: ${activeRecord.customerName} (${activeRecord.jobId})` : undefined}
        size="md"
        footer={
          <>
            <Button variant="tertiary" size="sm" onPress={() => setActiveRecord(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              isPending={sendingMsg}
              isDisabled={!customText.trim() || (!sendViaWhatsapp && !sendViaEmail)}
              onPress={handleSendCustomMessage}
              className="gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingMsg ? "Sending..." : "Send Message"}</span>
            </Button>
          </>
        }
      >
        {activeRecord && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_MESSAGES.map((preset, i) => (
                <Button key={i} size="sm" variant="tertiary" onPress={() => setCustomText(preset)} className="h-7 text-[11px]">
                  + Preset {i + 1}
                </Button>
              ))}
            </div>

            <AdminTextArea
              label="Message Content"
              rows={4}
              value={customText}
              onChange={setCustomText}
              placeholder="Type your custom update for the customer..."
              isRequired
            />

            <Surface variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Delivery Channels
              </span>
              <AdminCheckbox
                isSelected={sendViaWhatsapp}
                isDisabled={!activeRecord.customerWhatsapp}
                onChange={setSendViaWhatsapp}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <MessageSquare className="w-3.5 h-3.5 text-accent" />
                  WhatsApp ({activeRecord.customerWhatsapp ? `+${activeRecord.customerWhatsapp}` : "No number"})
                </span>
              </AdminCheckbox>
              <AdminCheckbox
                isSelected={sendViaEmail}
                isDisabled={!activeRecord.customerEmail}
                onChange={setSendViaEmail}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Mail className="w-3.5 h-3.5 text-blue-600" />
                  Email ({activeRecord.customerEmail || "No email"})
                </span>
              </AdminCheckbox>
            </Surface>
          </>
        )}
      </AdminModal>
    </div>
  );
}
