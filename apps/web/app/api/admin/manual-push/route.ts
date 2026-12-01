import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { sendNotificationEmail } from "@/lib/emailService";
import { renderStoredTemplate } from "@/lib/templateServer";
import { stripWhatsappFormattingForEmail } from "@/lib/templateService";
import {
  formatRupeesFromPaise,
  getWhatsappSettings,
  sendWhatsappMessage,
} from "@/lib/whatsappService";
import {
  AffectedPrintJob,
  HardwareFaultType,
  MessageTemplateKey,
} from "@printmart/shared";

const ERROR_META: Record<
  "PAPER_JAM" | "OUT_OF_PAPER" | "NO_INK" | "UNKNOWN_ERROR",
  {
    faultType: HardwareFaultType;
    faultTitle: string;
    faultDescription: string;
  }
> = {
  PAPER_JAM: {
    faultType: "PAPER_JAM",
    faultTitle: "Paper Jam Detected",
    faultDescription: "Printer hardware reported a paper jam during printing.",
  },
  OUT_OF_PAPER: {
    faultType: "OUT_OF_PAPER",
    faultTitle: "Paper Tray Empty",
    faultDescription: "Printer ran out of paper (No Paper).",
  },
  NO_INK: {
    faultType: "NO_INK",
    faultTitle: "No Ink / Toner Empty",
    faultDescription: "Printer toner or ink ran out during printing.",
  },
  UNKNOWN_ERROR: {
    faultType: "PRINTER_ERROR",
    faultTitle: "Printer Hardware Error",
    faultDescription: "An unknown hardware issue affected this print job.",
  },
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, jobId, errorType } = body as {
      action: "send-affection" | "send-refund";
      jobId: string;
      errorType?: "PAPER_JAM" | "OUT_OF_PAPER" | "NO_INK" | "UNKNOWN_ERROR";
    };

    if (!jobId) {
      return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
    }

    const jobSnap = await adminDb.ref(`printJobs/${jobId}`).get();
    if (!jobSnap.exists()) {
      return NextResponse.json({ error: "Print job not found" }, { status: 404 });
    }

    const job = jobSnap.val() || {};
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
          if (!customerWhatsapp && u.whatsappNumber) customerWhatsapp = u.whatsappNumber;
          if (!customerEmail && u.email) customerEmail = u.email;
          if ((!customerName || customerName === "Customer") && u.displayName) {
            customerName = u.displayName;
          }
        }
      } catch {}
    }

    let machineName = job.machineId || "PrintMart Kiosk";
    if (job.machineId && job.machineId !== "UNIVERSAL") {
      try {
        const mSnap = await adminDb.ref(`machines/${job.machineId}/name`).get();
        if (mSnap.exists() && mSnap.val()) machineName = String(mSnap.val());
      } catch {}
    }

    const now = Date.now();
    const totalPages = Number(job.configuration?.totalPagesToPrint || 1);
    const copies = Number(job.configuration?.copies || 1);
    const colorMode = String(job.configuration?.colorMode || "bw").toUpperCase();
    const amountRupees = formatRupeesFromPaise(job.pricing?.finalPayablePaise || 0);
    const waSettings = await getWhatsappSettings();

    if (action === "send-affection") {
      const tplKey: MessageTemplateKey =
        errorType && ERROR_META[errorType] ? errorType : "UNKNOWN_ERROR";
      const meta = ERROR_META[tplKey];

      const rendered = await renderStoredTemplate(tplKey, {
        customerName,
        faultTitle: meta.faultTitle,
        machineName,
        machineId: job.machineId || "UNIVERSAL",
        documentName: job.documentName || "document.pdf",
        jobId,
        orderId: job.orderId || "-",
        totalPages: String(totalPages),
        copies: String(copies),
        colorMode,
        amountRupees,
        hardwareDisplay: meta.faultTitle,
        time: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      });

      const [waRes, emailOk] = await Promise.all([
        customerWhatsapp
          ? sendWhatsappMessage(customerWhatsapp, rendered.body)
          : Promise.resolve({ ok: false, error: "User has no WhatsApp number saved" }),
        customerEmail
          ? sendNotificationEmail({
              toEmail: customerEmail,
              toName: customerName,
              subject: rendered.subject,
              title: meta.faultTitle,
              subtitle: `Hardware incident reported on ${machineName}`,
              highlightLabel: "7-Hour Full Refund Guarantee",
              highlightValue: amountRupees,
              message: stripWhatsappFormattingForEmail(rendered.body),
              category: "error",
              jobId,
              orderId: job.orderId,
              documentName: job.documentName || "document.pdf",
              machineName,
              specs: `${totalPages} pg × ${copies} (${colorMode})`,
              amountRupees,
              customTemplateId: waSettings.emailNoticeTemplateId,
            })
          : Promise.resolve(false),
      ]);

      const affectionId = `AFF_${now}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      const record: AffectedPrintJob = {
        affectionId,
        jobId,
        orderId: job.orderId,
        machineId: job.machineId || "UNIVERSAL",
        machineName,
        userId: job.userId || "guest_user",
        customerName,
        customerEmail: customerEmail || undefined,
        customerWhatsapp: customerWhatsapp || undefined,
        documentName: job.documentName || "document.pdf",
        totalPagesToPrint: totalPages,
        colorMode: String(job.configuration?.colorMode || "bw"),
        copies,
        finalPayablePaise: Number(job.pricing?.finalPayablePaise || 0),
        faultType: meta.faultType,
        faultTitle: meta.faultTitle,
        faultDescription: meta.faultDescription,
        hardwareDisplay: meta.faultTitle,
        jobTimestamp: Number(job.printing?.completedAt || job.printing?.startedAt || job.createdAt || now),
        detectedAt: now,
        autoWhatsappSent: waRes.ok,
        autoEmailSent: emailOk,
        refundStatus: job.payment?.status === "REFUNDED" ? "REFUNDED" : "PENDING",
        refundedAt: job.payment?.status === "REFUNDED" ? now : null,
        customMessages: [],
      };
      await adminDb.ref(`affectedJobs/${affectionId}`).set(record);

      return NextResponse.json({
        success: true,
        affectionId,
        renderedMessage: rendered.body,
        whatsappSent: waRes.ok,
        emailSent: emailOk,
        whatsappError: waRes.error,
      });
    }

    if (action === "send-refund") {
      const rendered = await renderStoredTemplate("REFUND_SUCCESS", {
        customerName,
        jobId,
        orderId: job.orderId || "-",
        documentName: job.documentName || "document.pdf",
        amountRupees,
        machineName,
        machineId: job.machineId || "UNIVERSAL",
        totalPages: String(totalPages),
        copies: String(copies),
        colorMode,
        time: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      });

      const [waRes, emailOk] = await Promise.all([
        customerWhatsapp
          ? sendWhatsappMessage(customerWhatsapp, rendered.body)
          : Promise.resolve({ ok: false, error: "User has no WhatsApp number saved" }),
        customerEmail
          ? sendNotificationEmail({
              toEmail: customerEmail,
              toName: customerName,
              subject: rendered.subject,
              title: "Refund Amount Refunded!",
              subtitle: "Your payment refund has been completed.",
              highlightLabel: "Refunded Amount",
              highlightValue: `${amountRupees} • REFUNDED`,
              message: stripWhatsappFormattingForEmail(rendered.body),
              category: "refund",
              jobId,
              orderId: job.orderId,
              documentName: job.documentName || "document.pdf",
              machineName,
              specs: `${totalPages} pg × ${copies} (${colorMode})`,
              amountRupees,
              customTemplateId: waSettings.emailNoticeTemplateId,
            })
          : Promise.resolve(false),
      ]);

      await adminDb.ref(`printJobs/${jobId}/payment`).update({
        status: "REFUNDED",
        refundedAt: now,
      });

      // Also mark any matching affectedJobs entries refunded
      try {
        const affSnap = await adminDb.ref("affectedJobs").get();
        if (affSnap.exists()) {
          const allAff = Object.values(affSnap.val()) as AffectedPrintJob[];
          await Promise.all(
            allAff
              .filter((a) => a.jobId === jobId)
              .map((a) =>
                adminDb.ref(`affectedJobs/${a.affectionId}`).update({
                  refundStatus: "REFUNDED",
                  refundedAt: now,
                  refundWhatsappSent: waRes.ok,
                  refundEmailSent: emailOk,
                })
              )
          );
        }
      } catch {}

      return NextResponse.json({
        success: true,
        renderedMessage: rendered.body,
        whatsappSent: waRes.ok,
        emailSent: emailOk,
        whatsappError: waRes.error,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Manual push action failed" },
      { status: 500 }
    );
  }
}
