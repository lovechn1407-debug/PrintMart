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
import { AffectedPrintJob } from "@printmart/shared";

async function resolveContacts(record: AffectedPrintJob) {
  let whatsapp = record.customerWhatsapp || "";
  let email =
    record.customerEmail && record.customerEmail !== "user@printmart.com"
      ? record.customerEmail
      : "";
  let name = record.customerName || "Customer";

  if (record.userId && record.userId !== "guest_user" && (!whatsapp || !email)) {
    try {
      const uSnap = await adminDb.ref(`users/${record.userId}`).get();
      if (uSnap.exists()) {
        const u = uSnap.val() || {};
        if (!whatsapp && u.whatsappNumber) whatsapp = u.whatsappNumber;
        if (!email && u.email) email = u.email;
        if ((!name || name === "Customer") && u.displayName) name = u.displayName;
      }
    } catch {}
  }

  return { whatsapp, email, name };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, affectionId } = body || {};

    if (!affectionId) {
      return NextResponse.json({ error: "Missing affectionId" }, { status: 400 });
    }

    const snap = await adminDb.ref(`affectedJobs/${affectionId}`).get();
    if (!snap.exists()) {
      return NextResponse.json({ error: "Affected print job record not found" }, { status: 404 });
    }

    const record = snap.val() as AffectedPrintJob;
    const { whatsapp, email, name } = await resolveContacts(record);
    const waSettings = await getWhatsappSettings();
    const amountRupees = formatRupeesFromPaise(record.finalPayablePaise);
    const now = Date.now();

    if (action === "custom-message") {
      const message = String(body.message || "").trim();
      const viaWhatsapp = Boolean(body.viaWhatsapp);
      const viaEmail = Boolean(body.viaEmail);

      if (!message) {
        return NextResponse.json({ error: "Message text cannot be empty" }, { status: 400 });
      }
      if (!viaWhatsapp && !viaEmail) {
        return NextResponse.json(
          { error: "Select at least one channel (WhatsApp or Email)" },
          { status: 400 }
        );
      }

      const renderedCustom = await renderStoredTemplate("CUSTOM_MESSAGE", {
        customerName: name,
        customMessage: message,
        documentName: record.documentName,
        jobId: record.jobId,
        orderId: record.orderId || "-",
        machineName: record.machineName,
        machineId: record.machineId,
        totalPages: String(record.totalPagesToPrint || 1),
        copies: String(record.copies || 1),
        colorMode: String(record.colorMode || "bw").toUpperCase(),
        amountRupees,
        time: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      });

      const waRes = viaWhatsapp && whatsapp
        ? await sendWhatsappMessage(whatsapp, renderedCustom.body)
        : { ok: false, error: viaWhatsapp ? "User WhatsApp number not available" : undefined };

      const emailOk =
        viaEmail && email
          ? await sendNotificationEmail({
              toEmail: email,
              toName: name,
              subject: renderedCustom.subject,
              title: "PrintMart Support Update",
              subtitle: `Support message regarding job ${record.jobId}`,
              highlightLabel: "Support Update",
              highlightValue: record.documentName,
              message: stripWhatsappFormattingForEmail(renderedCustom.body),
              category: "custom",
              jobId: record.jobId,
              orderId: record.orderId,
              documentName: record.documentName,
              machineName: record.machineName,
              specs: `${record.totalPagesToPrint} pg × ${record.copies} (${String(record.colorMode).toUpperCase()})`,
              amountRupees,
              customTemplateId: waSettings.emailNoticeTemplateId,
            })
          : false;

      const existingHistory = Array.isArray(record.customMessages) ? record.customMessages : [];
      const newEntry = {
        id: `MSG_${now}`,
        message,
        viaWhatsapp,
        viaEmail,
        whatsappSent: waRes.ok,
        emailSent: emailOk,
        sentAt: now,
      };

      await adminDb.ref(`affectedJobs/${affectionId}`).update({
        customMessages: [...existingHistory, newEntry],
        customerWhatsapp: whatsapp || record.customerWhatsapp || null,
        customerEmail: email || record.customerEmail || null,
      });

      return NextResponse.json({
        success: true,
        whatsappSent: waRes.ok,
        emailSent: emailOk,
        whatsappError: waRes.error,
      });
    }

    if (action === "refund") {
      const rendered = await renderStoredTemplate("REFUND_SUCCESS", {
        customerName: name,
        jobId: record.jobId,
        orderId: record.orderId || "-",
        documentName: record.documentName,
        amountRupees,
        machineName: record.machineName,
        machineId: record.machineId,
        totalPages: String(record.totalPagesToPrint || 1),
        copies: String(record.copies || 1),
        colorMode: String(record.colorMode || "bw").toUpperCase(),
        time: new Date(now).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      });

      const [waRes, emailOk] = await Promise.all([
        whatsapp
          ? sendWhatsappMessage(whatsapp, rendered.body)
          : Promise.resolve({ ok: false, error: "No WhatsApp number on user profile" }),
            email
          ? sendNotificationEmail({
              toEmail: email,
              toName: name,
              subject: rendered.subject,
              title: "Refund Amount Refunded!",
              subtitle: "Your payment refund has been completed.",
              highlightLabel: "Refunded Amount",
              highlightValue: `${amountRupees} • REFUNDED`,
              message: stripWhatsappFormattingForEmail(rendered.body),
              category: "refund",
              jobId: record.jobId,
              orderId: record.orderId,
              documentName: record.documentName,
              machineName: record.machineName,
              specs: `${record.totalPagesToPrint} pg × ${record.copies} (${String(record.colorMode).toUpperCase()})`,
              amountRupees,
              customTemplateId: waSettings.emailNoticeTemplateId,
            })
          : Promise.resolve(false),
      ]);

      await adminDb.ref(`affectedJobs/${affectionId}`).update({
        refundStatus: "REFUNDED",
        refundedAt: now,
        refundWhatsappSent: waRes.ok,
        refundEmailSent: emailOk,
      });

      if (record.jobId) {
        await adminDb.ref(`printJobs/${record.jobId}/payment`).update({
          status: "REFUNDED",
          refundedAt: now,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        refundWhatsappSent: waRes.ok,
        refundEmailSent: emailOk,
        whatsappError: waRes.error,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to process affection action" },
      { status: 500 }
    );
  }
}
