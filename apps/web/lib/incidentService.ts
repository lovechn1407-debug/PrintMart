import { adminDb } from "@/lib/firebaseAdmin";
import { sendNotificationEmail } from "@/lib/emailService";
import { renderStoredTemplate } from "@/lib/templateServer";
import {
  mapFaultTypeToTemplateKey,
  stripWhatsappFormattingForEmail,
} from "@/lib/templateService";
import {
  formatRupeesFromPaise,
  getWhatsappSettings,
  notifyAdminsAboutPrinterError,
  sendWhatsappMessage,
} from "@/lib/whatsappService";
import {
  AffectedPrintJob,
  HardwareFaultType,
  MachinePrinterStatus,
} from "@printmart/shared";

export interface ClassifiedFault {
  faultType: HardwareFaultType;
  faultTitle: string;
  faultDescription: string;
  severity: "WARNING" | "ERROR" | "CRITICAL";
  errorCode: string;
  checkAffectedUsers: boolean;
}

export function classifyHardwareFault(
  printerStatus?: Partial<MachinePrinterStatus> | null
): ClassifiedFault | null {
  if (!printerStatus) return null;

  const disp = printerStatus.hardwareDisplay || null;
  if (printerStatus.printerState === "PAPER_JAM") {
    return {
      faultType: "PAPER_JAM",
      faultTitle: "Paper Jam Detected",
      faultDescription: disp
        ? `Printer reported Paper Jam (${disp})`
        : "Printer hardware detected a paper jam.",
      severity: "CRITICAL",
      errorCode: "HW_PAPER_JAM",
      checkAffectedUsers: true,
    };
  }

  if (
    printerStatus.printerState === "OUT_OF_PAPER" ||
    printerStatus.paperEmpty === true
  ) {
    return {
      faultType: "OUT_OF_PAPER",
      faultTitle: "Paper Tray Empty",
      faultDescription: disp
        ? `Printer tray is empty (${disp})`
        : "Printer ran out of paper (Paper Empty).",
      severity: "CRITICAL",
      errorCode: "HW_PAPER_EMPTY",
      checkAffectedUsers: true,
    };
  }

  if (printerStatus.tonerStatus === "EMPTY") {
    return {
      faultType: "NO_INK",
      faultTitle: "No Ink / Toner Empty",
      faultDescription: disp
        ? `Printer toner/ink depleted (${disp})`
        : "Printer toner cartridge is empty (Replace Toner).",
      severity: "CRITICAL",
      errorCode: "HW_NO_INK",
      checkAffectedUsers: true,
    };
  }

  if (printerStatus.printerState === "ERROR") {
    return {
      faultType: "PRINTER_ERROR",
      faultTitle: disp || "Printer Hardware Error",
      faultDescription: disp
        ? `Hardware display: ${disp}`
        : "Printer entered hardware ERROR state.",
      severity: "ERROR",
      errorCode: "HW_PRINTER_ERROR",
      checkAffectedUsers: true,
    };
  }

  if (
    printerStatus.tonerStatus === "LOW" ||
    printerStatus.printerState === "TONER_LOW"
  ) {
    return {
      faultType: "TONER_LOW",
      faultTitle: "Toner / Ink Low Warning",
      faultDescription: disp
        ? `Low ink/toner sensor triggered (${disp})`
        : "Toner/ink level is running low.",
      severity: "WARNING",
      errorCode: "HW_TONER_LOW",
      checkAffectedUsers: false,
    };
  }

  return null;
}

export async function processHardwareFaultIncident(params: {
  machineId: string;
  printerStatus?: Partial<MachinePrinterStatus> | null;
  fault: ClassifiedFault;
  forcedJobId?: string;
  createErrorLog?: boolean;
  now?: number;
}): Promise<{ affectedCount: number }> {
  const now = params.now || Date.now();
  const { machineId, printerStatus, fault, forcedJobId, createErrorLog } = params;

  let machineName = machineId;
  let machineLocation = "";
  try {
    const mSnap = await adminDb.ref(`machines/${machineId}`).get();
    if (mSnap.exists()) {
      const mVal = mSnap.val() || {};
      machineName = mVal.name || machineId;
      machineLocation = mVal.location || "";
    }
  } catch {}

  const waSettings = await getWhatsappSettings();

  // Scan printJobs from the last 2 minutes
  const affectedJobsToNotify: AffectedPrintJob[] = [];
  if (fault.checkAffectedUsers || forcedJobId) {
    try {
      const [jobsSnap, existingAffectedSnap] = await Promise.all([
        adminDb.ref("printJobs").get(),
        adminDb.ref("affectedJobs").get(),
      ]);

      const existingAffected = existingAffectedSnap.exists()
        ? (Object.values(existingAffectedSnap.val()) as AffectedPrintJob[])
        : [];

      const cutoff = now - 2 * 60 * 1000;
      const allJobs = jobsSnap.exists() ? (Object.values(jobsSnap.val()) as any[]) : [];

      for (const job of allJobs) {
        if (!job || !job.jobId) continue;
        const isForced = Boolean(forcedJobId && job.jobId === forcedJobId);
        if (!isForced) {
          if (job.machineId !== machineId) continue;
          if (job.payment?.status !== "PAID") continue;
          const jobActivityTs = Math.max(
            Number(job.printing?.completedAt || 0),
            Number(job.printing?.startedAt || 0),
            job.otpConsumed ? Number(job.updatedAt || 0) : 0
          );
          if (!jobActivityTs || jobActivityTs < cutoff) continue;
        }

        // Prevent duplicate affection alerts for the same job + fault within 3 minutes
        const duplicate = existingAffected.some(
          (ex) =>
            ex.jobId === job.jobId &&
            ex.faultType === fault.faultType &&
            now - (ex.detectedAt || 0) < 3 * 60 * 1000
        );
        if (duplicate) continue;

        let customerName = job.customerName || "Customer";
        let customerEmail =
          job.customerEmail && job.customerEmail !== "user@printmart.com"
            ? job.customerEmail
            : "";
        let customerWhatsapp = job.customerWhatsapp || "";

        if (job.userId && job.userId !== "guest_user" && (!customerWhatsapp || !customerEmail)) {
          try {
            const uSnap = await adminDb.ref(`users/${job.userId}`).get();
            if (uSnap.exists()) {
              const u = uSnap.val() || {};
              if (!customerName || customerName === "Customer") {
                customerName = u.displayName || customerName;
              }
              if (!customerEmail && u.email) {
                customerEmail = u.email;
              }
              if (!customerWhatsapp && u.whatsappNumber) {
                customerWhatsapp = u.whatsappNumber;
              }
            }
          } catch {}
        }

        const affectionId = `AFF_${now}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        const totalPages = Number(job.configuration?.totalPagesToPrint || 1);
        const copies = Number(job.configuration?.copies || 1);
        const colorMode = String(job.configuration?.colorMode || "bw");
        const finalPayablePaise = Number(job.pricing?.finalPayablePaise || 0);
        const amountRupees = formatRupeesFromPaise(finalPayablePaise);
        const jobTimestamp = Number(
          job.printing?.completedAt || job.printing?.startedAt || job.updatedAt || now
        );

        let autoWhatsappSent = false;
        let autoEmailSent = false;

        if (waSettings.notifyUserOnAffectedJob) {
          const tplKey = mapFaultTypeToTemplateKey(fault.faultType);
          const rendered = await renderStoredTemplate(tplKey, {
            customerName,
            faultTitle: fault.faultTitle,
            machineName,
            machineId,
            documentName: job.documentName || "document.pdf",
            jobId: job.jobId,
            orderId: job.orderId || "-",
            totalPages: String(totalPages),
            copies: String(copies),
            colorMode: String(colorMode).toUpperCase(),
            amountRupees,
            hardwareDisplay: printerStatus?.hardwareDisplay || "-",
            time: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
          });

          const [waRes, emailOk] = await Promise.all([
            customerWhatsapp
              ? sendWhatsappMessage(customerWhatsapp, rendered.body)
              : Promise.resolve({ ok: false }),
            customerEmail
              ? sendNotificationEmail({
                  toEmail: customerEmail,
                  toName: customerName,
                  subject: rendered.subject,
                  title: fault.faultTitle,
                  subtitle: `Hardware incident detected on ${machineName}`,
                  highlightLabel: "7-Hour Full Refund Guarantee",
                  highlightValue: amountRupees,
                  message: stripWhatsappFormattingForEmail(rendered.body),
                  category: "error",
                  jobId: job.jobId,
                  orderId: job.orderId,
                  documentName: job.documentName || "document.pdf",
                  machineName,
                  specs: `${totalPages} pg × ${copies} (${String(colorMode).toUpperCase()})`,
                  amountRupees,
                  customTemplateId: waSettings.emailNoticeTemplateId,
                })
              : Promise.resolve(false),
          ]);

          autoWhatsappSent = waRes.ok;
          autoEmailSent = emailOk;
        }

        const record: AffectedPrintJob = {
          affectionId,
          jobId: job.jobId,
          orderId: job.orderId,
          machineId,
          machineName,
          userId: job.userId || "guest_user",
          customerName,
          customerEmail: customerEmail || undefined,
          customerWhatsapp: customerWhatsapp || undefined,
          documentName: job.documentName || "document.pdf",
          totalPagesToPrint: totalPages,
          colorMode,
          copies,
          finalPayablePaise,
          faultType: fault.faultType,
          faultTitle: fault.faultTitle,
          faultDescription: fault.faultDescription,
          hardwareDisplay: printerStatus?.hardwareDisplay ?? null,
          jobTimestamp,
          detectedAt: now,
          autoWhatsappSent,
          autoEmailSent,
          refundStatus: "PENDING",
          refundedAt: null,
          customMessages: [],
        };

        await adminDb.ref(`affectedJobs/${affectionId}`).set(record);
        affectedJobsToNotify.push(record);
      }
    } catch (err) {
      console.warn("[Incident] Error checking recent printJobs:", err);
    }
  }

  // Record ErrorLog in Admin Error Monitoring panel
  if (createErrorLog) {
    try {
      const errorId = `ERR_${now}_${Math.random().toString(36).substring(2, 7)}`;
      await adminDb.ref(`errorLogs/${machineId}/${errorId}`).set({
        errorId,
        machineId,
        errorCode: fault.errorCode,
        severity: fault.severity,
        description: `${fault.faultTitle}: ${fault.faultDescription}`,
        diagnosticData: {
          printerName: printerStatus?.printerName || "",
          hardwareDisplay: printerStatus?.hardwareDisplay || null,
          hardwareCode: printerStatus?.hardwareCode ?? null,
          paperEmpty: printerStatus?.paperEmpty ?? null,
          tonerStatus: printerStatus?.tonerStatus || "UNKNOWN",
          affectedJobsCount: affectedJobsToNotify.length,
        },
        timestamp: now,
        resolved: false,
        bypassed: false,
      });
    } catch (err) {
      console.warn("[Incident] Failed writing errorLogs:", err);
    }
  }

  // Notify configured Admin WhatsApp numbers
  await notifyAdminsAboutPrinterError({
    machineId,
    machineName,
    location: machineLocation,
    faultTitle: fault.faultTitle,
    faultDescription: fault.faultDescription,
    hardwareDisplay: printerStatus?.hardwareDisplay,
    affectedCount: affectedJobsToNotify.length,
  }).catch(() => {});

  return { affectedCount: affectedJobsToNotify.length };
}
