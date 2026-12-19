"use client";

import React, { useEffect, useState } from "react";
import {
  Send,
  AlertTriangle,
  RotateCcw,
  Printer,
  IndianRupee,
  CheckCircle2,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";
import { DEFAULT_MESSAGE_TEMPLATES, renderMessageTemplate } from "@/lib/templateService";
import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";
import {
  AdminAlert,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminRadioOption,
  AdminSearchField,
  Button,
  Card,
  Chip,
  RadioGroup,
  Surface,
} from "@/components/admin/AdminUI";

type ManualErrorChoice = "PAPER_JAM" | "NO_INK" | "OUT_OF_PAPER" | "UNKNOWN_ERROR";

const ERROR_OPTIONS: Array<{ value: ManualErrorChoice; label: string; faultTitle: string }> = [
  { value: "PAPER_JAM", label: "Paper Jam", faultTitle: "Paper Jam Detected" },
  { value: "NO_INK", label: "No Ink", faultTitle: "No Ink / Toner Empty" },
  { value: "OUT_OF_PAPER", label: "No Paper", faultTitle: "Paper Tray Empty" },
  { value: "UNKNOWN_ERROR", label: "Unknown", faultTitle: "Printer Hardware Error" },
];

export default function AdminManualPushPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, any>>({});
  const [machinesMap, setMachinesMap] = useState<Record<string, any>>({});
  const [templates, setTemplates] = useState<Record<MessageTemplateKey, StoredMessageTemplate>>(
    DEFAULT_MESSAGE_TEMPLATES
  );

  const [search, setSearch] = useState<string>("");
  const [activeJob, setActiveJob] = useState<any | null>(null);
  const [selectedErrorType, setSelectedErrorType] = useState<ManualErrorChoice>("PAPER_JAM");
  const [pushingAffection, setPushingAffection] = useState<boolean>(false);
  const [refundingJobId, setRefundingJobId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "danger"; text: string } | null>(null);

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

  const enriched = jobs.map((job) => {
    const u = job.userId ? usersMap[job.userId] : null;
    const m = job.machineId ? machinesMap[job.machineId] : null;
    return {
      ...job,
      resolvedName:
        (job.customerName && job.customerName !== "Customer" ? job.customerName : "") ||
        u?.displayName ||
        "Customer",
      resolvedEmail:
        (job.customerEmail && job.customerEmail !== "user@printmart.com" ? job.customerEmail : "") ||
        u?.email ||
        "",
      resolvedWhatsapp: job.customerWhatsapp || u?.whatsappNumber || "",
      resolvedMachineName: m?.name || job.machineId || "PrintMart Kiosk",
    };
  });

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
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to push affection message");
      setToast({
        type: data.whatsappSent || data.emailSent ? "success" : "danger",
        text: `Affection alert pushed for ${activeJob.jobId} — WhatsApp: ${
          data.whatsappSent ? "Sent" : data.whatsappError || "Failed"
        }, Email: ${data.emailSent ? "Sent" : "Failed"}`,
      });
      setActiveJob(null);
    } catch (err: any) {
      setToast({ type: "danger", text: err?.message || "Failed to send affection message" });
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
    )
      return;

    setRefundingJobId(job.jobId);
    setToast(null);
    try {
      const res = await fetch("/api/admin/manual-push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send-refund", jobId: job.jobId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to push refund message");
      setToast({
        type: "success",
        text: `Refund Successful message pushed for ${job.jobId}! WhatsApp: ${
          data.whatsappSent ? "Sent" : data.whatsappError || "No number"
        }, Email: ${data.emailSent ? "Sent" : "Failed"}`,
      });
    } catch (err: any) {
      setToast({ type: "danger", text: err?.message || "Refund push failed" });
    } finally {
      setRefundingJobId(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Manual Push — Print Jobs"
        description="Manually send real error affection notices (Paper Jam, No Ink, No Paper, Unknown) or Refund Successful confirmations."
      />

      <AdminSearchField
        value={search}
        onChange={setSearch}
        placeholder="Search job ID, user, email, WhatsApp, or document..."
        className="sm:max-w-md"
      />

      {toast && <AdminAlert status={toast.type} description={toast.text} onDismiss={() => setToast(null)} />}

      {filteredJobs.length === 0 ? (
        <Card variant="default" className="shadow-xs">
          <Card.Content>
            <AdminEmptyState icon={<Printer className="w-6 h-6" />} title="No print jobs found" />
          </Card.Content>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredJobs.map((job) => {
            const amountRupees = ((job.pricing?.finalPayablePaise || 0) / 100).toFixed(2);
            const isRefunded = job.payment?.status === "REFUNDED";

            return (
              <Card key={job.jobId} variant="default" className="shadow-xs">
                <Card.Content className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-foreground">{job.resolvedName}</span>
                      <Chip size="sm" variant="soft" color="default">
                        <Chip.Label className="font-mono text-[10px]">{job.jobId}</Chip.Label>
                      </Chip>
                      <Chip
                        size="sm"
                        variant="soft"
                        color={isRefunded ? "success" : job.payment?.status === "PAID" ? "accent" : "default"}
                      >
                        <Chip.Label className="text-[10px] font-bold">
                          Pay: {job.payment?.status || "PENDING"}
                        </Chip.Label>
                      </Chip>
                      <Chip size="sm" variant="soft" color="default">
                        <Chip.Label className="text-[10px]">
                          Print: {job.printing?.status || "QUEUED"}
                        </Chip.Label>
                      </Chip>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                      <span className="inline-flex items-center gap-1 font-medium text-foreground">
                        <Printer className="w-3.5 h-3.5 text-muted" />
                        {job.documentName || "Document"}
                      </span>
                      <span>
                        {job.configuration?.totalPagesToPrint || 1} pg × {job.configuration?.copies || 1} (
                        {String(job.configuration?.colorMode || "bw").toUpperCase()})
                      </span>
                      <span className="font-extrabold text-foreground inline-flex items-center tabular-nums">
                        <IndianRupee className="w-3 h-3" />
                        {amountRupees}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                      <span>Kiosk: {job.resolvedMachineName}</span>
                      <span>WA: {job.resolvedWhatsapp ? `+${job.resolvedWhatsapp}` : "Not saved"}</span>
                      <span>Email: {job.resolvedEmail || "Not saved"}</span>
                      <span>{job.createdAt ? new Date(job.createdAt).toLocaleString("en-IN") : ""}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => {
                        setSelectedErrorType("PAPER_JAM");
                        setActiveJob(job);
                      }}
                      className="gap-1.5 flex-1 sm:flex-initial"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-warning" />
                      <span>Send Affection Msg</span>
                    </Button>

                    <Button
                      size="sm"
                      variant={isRefunded ? "tertiary" : "primary"}
                      isPending={refundingJobId === job.jobId}
                      onPress={() => handleSendRefundMsg(job)}
                      className="gap-1.5 flex-1 sm:flex-initial"
                    >
                      {isRefunded ? <CheckCircle2 className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      <span>
                        {refundingJobId === job.jobId
                          ? "Sending..."
                          : isRefunded
                          ? "Resend Refund"
                          : "Refund Successful"}
                      </span>
                    </Button>
                  </div>
                </Card.Content>
              </Card>
            );
          })}
        </div>
      )}

      {/* Send Affection Msg Modal */}
      <AdminModal
        isOpen={Boolean(activeJob)}
        onOpenChange={(open) => {
          if (!open) setActiveJob(null);
        }}
        title="Send Print Affection Message"
        subtitle={activeJob ? `${activeJob.resolvedName} • ${activeJob.jobId}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="tertiary" size="sm" onPress={() => setActiveJob(null)}>Cancel</Button>
            <Button
              variant="primary"
              size="sm"
              isPending={pushingAffection}
              onPress={handleSendAffectionMsg}
              className="gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{pushingAffection ? "Sending..." : "Send Affection Msg"}</span>
            </Button>
          </>
        }
      >
        {activeJob && (
          <>
            <RadioGroup
              value={selectedErrorType}
              onChange={(v: string) => setSelectedErrorType(v as ManualErrorChoice)}
              className="flex flex-col gap-2"
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Select Error Type
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {ERROR_OPTIONS.map((opt) => (
                  <Surface
                    key={opt.value}
                    variant={selectedErrorType === opt.value ? "tertiary" : "secondary"}
                    className="rounded-xl p-3"
                  >
                    <AdminRadioOption value={opt.value}>{opt.label}</AdminRadioOption>
                  </Surface>
                ))}
              </div>
            </RadioGroup>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted block">
                Exact Message Preview (Matches Live Auto-Alert Template)
              </span>
              <Surface variant="secondary" className="rounded-xl p-4 text-xs whitespace-pre-wrap leading-relaxed bg-[#e7f8e9] text-neutral-900">
                {getPreviewText(activeJob, selectedErrorType)}
              </Surface>
              <p className="text-[11px] text-muted">
                Sends to WhatsApp ({activeJob.resolvedWhatsapp ? `+${activeJob.resolvedWhatsapp}` : "Not set"}) and Email ({activeJob.resolvedEmail || "Not set"}).
              </p>
            </div>
          </>
        )}
      </AdminModal>
    </div>
  );
}
