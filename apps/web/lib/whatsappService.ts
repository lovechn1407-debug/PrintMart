import { adminDb } from "@/lib/firebaseAdmin";
import { WhatsappSettings } from "@printmart/shared";

/**
 * Normalizes a phone number for WhatsApp JID delivery.
 * 10-digit Indian numbers are automatically prefixed with country code 91.
 */
export function normalizeWhatsappNumber(raw: string): string {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 11) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export function formatRupeesFromPaise(paise?: number | null): string {
  const num = Number(paise || 0);
  return `₹${(num / 100).toFixed(2)}`;
}

export async function getWhatsappSettings(): Promise<WhatsappSettings> {
  const envUrl = (process.env.WHATSAPP_SERVER_URL || "").trim().replace(/\/+$/, "");
  const envSecret = (process.env.WHATSAPP_API_SECRET || "").trim();

  try {
    const snap = await Promise.race([
      adminDb.ref("systemSettings/whatsapp").get(),
      new Promise<null>((r) => setTimeout(() => r(null), 1500)),
    ]);
    if (snap && snap.exists()) {
      const val = snap.val() || {};
      const adminList = Array.isArray(val.adminNumbers)
        ? val.adminNumbers.map((n: any) => String(n).trim()).filter(Boolean)
        : [];
      return {
        serverUrl: (val.serverUrl || envUrl || "").trim().replace(/\/+$/, ""),
        apiSecret: (val.apiSecret || envSecret || "").trim(),
        adminNumbers: adminList,
        notifyAdminOnError: val.notifyAdminOnError !== false,
        notifyUserOnAffectedJob: val.notifyUserOnAffectedJob !== false,
        emailNoticeTemplateId: (val.emailNoticeTemplateId || "").trim(),
        updatedAt: val.updatedAt || Date.now(),
      };
    }
  } catch (err) {
    console.warn("[WhatsApp] Failed to read systemSettings/whatsapp:", err);
  }

  return {
    serverUrl: envUrl,
    apiSecret: envSecret,
    adminNumbers: [],
    notifyAdminOnError: true,
    notifyUserOnAffectedJob: true,
    emailNoticeTemplateId: "",
  };
}

export async function sendWhatsappMessage(
  to: string,
  message: string,
  overrideConfig?: { serverUrl?: string; apiSecret?: string }
): Promise<{ ok: boolean; error?: string }> {
  const normalized = normalizeWhatsappNumber(to);
  if (!normalized || normalized.length < 10) {
    return { ok: false, error: "Invalid WhatsApp phone number" };
  }

  const cfg = await getWhatsappSettings();
  const baseUrl = (overrideConfig?.serverUrl || cfg.serverUrl || "").trim().replace(/\/+$/, "");
  const secret = (overrideConfig?.apiSecret ?? cfg.apiSecret ?? "").trim();

  if (!baseUrl) {
    return { ok: false, error: "WhatsApp Render Server URL is not configured in Admin > WhatsApp & Alerts." };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (secret) {
      headers["x-api-key"] = secret;
    }

    const res = await fetch(`${baseUrl}/send`, {
      method: "POST",
      headers,
      body: JSON.stringify({ to: normalized, message }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    const text = await res.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(text);
    } catch {}

    if (!res.ok || parsed?.success === false) {
      return {
        ok: false,
        error: parsed?.error || `WhatsApp server returned HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === "AbortError" ? "WhatsApp server request timed out" : err?.message || "Network error",
    };
  }
}

export async function notifyAdminsAboutPrinterError(params: {
  machineId: string;
  machineName: string;
  location?: string;
  faultTitle: string;
  faultDescription: string;
  hardwareDisplay?: string | null;
  affectedCount: number;
}): Promise<{ sentCount: number; totalAdmins: number }> {
  const cfg = await getWhatsappSettings();
  if (!cfg.notifyAdminOnError || cfg.adminNumbers.length === 0) {
    return { sentCount: 0, totalAdmins: cfg.adminNumbers.length };
  }

  const msg = [
    `⚠️ *PRINTMART KIOSK ALERT*`,
    ``,
    `*Machine:* ${params.machineName} (${params.machineId})`,
    params.location ? `*Location:* ${params.location}` : null,
    `*Error:* ${params.faultTitle}`,
    `*Details:* ${params.faultDescription}`,
    params.hardwareDisplay ? `*Printer LCD:* ${params.hardwareDisplay}` : null,
    `*Recent Jobs (Last 2m):* ${params.affectedCount}`,
    `*Time:* ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`,
    ``,
    `Open Admin > Affected Jobs & Refunds to inspect or issue refunds.`,
  ]
    .filter(Boolean)
    .join("\n");

  let sentCount = 0;
  await Promise.all(
    cfg.adminNumbers.map(async (num) => {
      const res = await sendWhatsappMessage(num, msg, {
        serverUrl: cfg.serverUrl,
        apiSecret: cfg.apiSecret,
      });
      if (res.ok) sentCount++;
    })
  );

  return { sentCount, totalAdmins: cfg.adminNumbers.length };
}

export function buildAffectedJobCustomerMessage(params: {
  customerName: string;
  machineName: string;
  faultTitle: string;
  jobId: string;
  orderId?: string;
  documentName: string;
  totalPages: number;
  copies: number;
  colorMode: string;
  amountRupees: string;
}): string {
  return [
    `Hi ${params.customerName || "Customer"},`,
    ``,
    `We detected a printer hardware issue (*${params.faultTitle}*) on kiosk *${params.machineName}* right around your print job:`,
    `• Document: ${params.documentName}`,
    `• Job ID: ${params.jobId}`,
    params.orderId ? `• Order ID: ${params.orderId}` : null,
    `• Specs: ${params.totalPages} page(s) × ${params.copies} copy (${String(params.colorMode).toUpperCase()})`,
    `• Amount Paid: ${params.amountRupees}`,
    ``,
    `If your printing was affected or incomplete due to this error, the *whole amount (${params.amountRupees}) will be refunded to your account within 7 hours*.`,
    ``,
    `Thank you for printing with PrintMart!`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildRefundCompletedMessage(params: {
  customerName: string;
  jobId: string;
  orderId?: string;
  documentName: string;
  amountRupees: string;
}): string {
  return [
    `Hi ${params.customerName || "Customer"},`,
    ``,
    `Your PrintMart refund has been processed!`,
    `• Refunded Amount: *${params.amountRupees}*`,
    `• Document: ${params.documentName}`,
    `• Job ID: ${params.jobId}`,
    params.orderId ? `• Order ID: ${params.orderId}` : null,
    `• Status: *REFUNDED*`,
    ``,
    `Please allow your bank/UPI app a short time to reflect the credit. Thank you for your patience!`,
  ]
    .filter(Boolean)
    .join("\n");
}
