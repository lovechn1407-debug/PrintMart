import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";

export interface TemplateVariableMeta {
  token: string;
  label: string;
  sample: string;
}

export const TEMPLATE_VARIABLES: TemplateVariableMeta[] = [
  { token: "{{customerName}}", label: "Customer Name", sample: "Aarav Sharma" },
  { token: "{{faultTitle}}", label: "Error Title", sample: "Paper Jam Detected" },
  { token: "{{machineName}}", label: "Kiosk Name", sample: "Library Block Kiosk" },
  { token: "{{machineId}}", label: "Machine ID", sample: "KIOSK-LIB-01" },
  { token: "{{documentName}}", label: "Document Name", sample: "Assignment_Final.pdf" },
  { token: "{{jobId}}", label: "Job ID", sample: "PRN-1796111000-A1B2C3" },
  { token: "{{orderId}}", label: "Order ID", sample: "CF_PRN-1796111000-A1B2C3" },
  { token: "{{totalPages}}", label: "Total Pages", sample: "12" },
  { token: "{{copies}}", label: "Copies", sample: "1" },
  { token: "{{colorMode}}", label: "Color Mode", sample: "BW" },
  { token: "{{amountRupees}}", label: "Amount Paid (₹)", sample: "₹24.00" },
  { token: "{{hardwareDisplay}}", label: "Printer LCD", sample: "Jam Inside" },
  { token: "{{customMessage}}", label: "Custom Admin Text", sample: "Your reprint is ready at counter #2." },
  { token: "{{time}}", label: "Timestamp", sample: "05:30 pm" },
];

export const DEFAULT_MESSAGE_TEMPLATES: Record<MessageTemplateKey, StoredMessageTemplate> = {
  PAPER_JAM: {
    key: "PAPER_JAM",
    label: "Paper Jam Error (Customer)",
    description: "Sent automatically or manually when Paper Jam occurs on a recent print job.",
    subject: "PrintMart Notice: Paper Jam on {{machineName}} ({{jobId}})",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "We detected a *{{faultTitle}}* on kiosk *{{machineName}}* right around your print job:",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Order ID:* {{orderId}}",
      "• *Specs:* {{totalPages}} page(s) × {{copies}} copy ({{colorMode}})",
      "• *Amount Paid:* *{{amountRupees}}*",
      "",
      "If your printing was affected or incomplete due to this paper jam, the *whole amount ({{amountRupees}}) will be refunded to your account within 7 hours*.",
      "",
      "Thank you for printing with PrintMart!",
    ].join("\n"),
  },
  OUT_OF_PAPER: {
    key: "OUT_OF_PAPER",
    label: "No Paper / Tray Empty Error (Customer)",
    description: "Sent automatically or manually when the printer runs out of paper around a print job.",
    subject: "PrintMart Notice: Paper Empty on {{machineName}} ({{jobId}})",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "We detected *{{faultTitle}}* (tray empty) on kiosk *{{machineName}}* right around your print job:",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Order ID:* {{orderId}}",
      "• *Specs:* {{totalPages}} page(s) × {{copies}} copy ({{colorMode}})",
      "• *Amount Paid:* *{{amountRupees}}*",
      "",
      "If your printing was affected or incomplete due to this issue, the *whole amount ({{amountRupees}}) will be refunded to your account within 7 hours*.",
      "",
      "Thank you for printing with PrintMart!",
    ].join("\n"),
  },
  NO_INK: {
    key: "NO_INK",
    label: "No Ink / Toner Empty Error (Customer)",
    description: "Sent automatically or manually when ink/toner runs out on a print job.",
    subject: "PrintMart Notice: No Ink / Toner Issue on {{machineName}} ({{jobId}})",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "We detected a *{{faultTitle}}* on kiosk *{{machineName}}* right around your print job:",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Order ID:* {{orderId}}",
      "• *Specs:* {{totalPages}} page(s) × {{copies}} copy ({{colorMode}})",
      "• *Amount Paid:* *{{amountRupees}}*",
      "",
      "If your print quality or output was affected, the *whole amount ({{amountRupees}}) will be refunded to your account within 7 hours*.",
      "",
      "Thank you for printing with PrintMart!",
    ].join("\n"),
  },
  UNKNOWN_ERROR: {
    key: "UNKNOWN_ERROR",
    label: "Unknown / Hardware Error (Customer)",
    description: "Sent when an unexpected or unknown printer hardware error occurs around a job.",
    subject: "PrintMart Notice: Printer Error on {{machineName}} ({{jobId}})",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "We detected a printer issue (*{{faultTitle}}*) on kiosk *{{machineName}}* right around your print job:",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Order ID:* {{orderId}}",
      "• *Specs:* {{totalPages}} page(s) × {{copies}} copy ({{colorMode}})",
      "• *Amount Paid:* *{{amountRupees}}*",
      "",
      "If your printing was affected by this error, the *whole amount ({{amountRupees}}) will be refunded to your account within 7 hours*.",
      "",
      "Thank you for printing with PrintMart!",
    ].join("\n"),
  },
  REFUND_SUCCESS: {
    key: "REFUND_SUCCESS",
    label: "Refund Successful (Customer)",
    description: "Sent to the user on WhatsApp & Email when a refund is marked completed.",
    subject: "PrintMart Refund Processed ({{amountRupees}}) — {{jobId}}",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "Your PrintMart refund has been *successfully processed*! ✅",
      "• *Refunded Amount:* *{{amountRupees}}*",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Order ID:* {{orderId}}",
      "• *Status:* _REFUNDED_",
      "",
      "Please allow your UPI app or bank a short time to reflect the credit. Thank you for your patience!",
    ].join("\n"),
  },
  CUSTOM_MESSAGE: {
    key: "CUSTOM_MESSAGE",
    label: "Custom Support Message",
    description: "Wrapper template used when sending custom admin messages to affected customers.",
    subject: "PrintMart Support Update — {{jobId}}",
    body: [
      "Hi *{{customerName}}*,",
      "",
      "{{customMessage}}",
      "",
      "• *Document:* {{documentName}}",
      "• *Job ID:* ```{{jobId}}```",
      "• *Kiosk:* {{machineName}}",
      "",
      "— _PrintMart Campus Support_",
    ].join("\n"),
  },
  ADMIN_ALERT: {
    key: "ADMIN_ALERT",
    label: "Admin Hardware Fault Alert (WhatsApp)",
    description: "Sent to configured Admin WhatsApp numbers whenever any kiosk enters a fault state.",
    subject: "PRINTMART KIOSK ALERT: {{machineName}}",
    body: [
      "⚠️ *PRINTMART KIOSK ALERT*",
      "",
      "*Machine:* {{machineName}} ({{machineId}})",
      "*Error:* {{faultTitle}}",
      "*Printer LCD:* {{hardwareDisplay}}",
      "*Recent Jobs (Last 2m):* {{affectedCount}}",
      "*Time:* {{time}}",
      "",
      "Open Admin > Job Affections & Refunds to inspect or issue refunds.",
    ].join("\n"),
  },
};

export function mapFaultTypeToTemplateKey(faultType: string): MessageTemplateKey {
  if (faultType === "PAPER_JAM") return "PAPER_JAM";
  if (faultType === "OUT_OF_PAPER") return "OUT_OF_PAPER";
  if (faultType === "NO_INK" || faultType === "TONER_LOW") return "NO_INK";
  return "UNKNOWN_ERROR";
}

export function renderMessageTemplate(
  templateStr: string,
  values: Record<string, string | number | undefined | null>
): string {
  return String(templateStr || "").replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = values[key];
    return val !== undefined && val !== null && String(val) !== "" ? String(val) : "-";
  });
}

export function stripWhatsappFormattingForEmail(text: string): string {
  return String(text || "")
    .replace(/```([^`]+)```/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/~([^~\n]+)~/g, "$1");
}

export type NotificationCategory = "error" | "refund" | "custom";

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates an HTML email card matching the PrintMart "Print Order Confirmed!" UI:
 * white rounded-2xl card over #faf7ee cream canvas, tinted icon badge, highlight banner box,
 * #fbf9f3 structured details card, and footer.
 */
export function buildOrderConfirmedStyleEmailHtml(params: {
  category: NotificationCategory;
  title: string;
  subtitle?: string;
  highlightLabel: string;
  highlightValue: string;
  message: string;
  documentName?: string;
  jobId?: string;
  orderId?: string;
  machineName?: string;
  specs?: string;
  amountRupees?: string;
  dateStr?: string;
}): string {
  const palette =
    params.category === "refund"
      ? {
          iconBg: "#eefaf0",
          iconColor: "#0c831f",
          iconSymbol: "&#10003;",
          bannerBg: "#eefaf0",
          bannerLabel: "#065f46",
          bannerText: "#0c831f",
          accentBorder: "#bbf7d0",
        }
      : params.category === "error"
      ? {
          iconBg: "#fef2f2",
          iconColor: "#dc2626",
          iconSymbol: "!",
          bannerBg: "#fef2f2",
          bannerLabel: "#991b1b",
          bannerText: "#dc2626",
          accentBorder: "#fecaca",
        }
      : {
          iconBg: "#fef9c3",
          iconColor: "#b45309",
          iconSymbol: "&#9993;",
          bannerBg: "#eefaf0",
          bannerLabel: "#065f46",
          bannerText: "#0c831f",
          accentBorder: "#d1fae5",
        };

  const detailRows = [
    params.documentName ? ["Document", params.documentName] : null,
    params.jobId ? ["Job ID", params.jobId] : null,
    params.orderId ? ["Order ID", params.orderId] : null,
    params.machineName ? ["Campus Kiosk", params.machineName] : null,
    params.specs ? ["Print Specs", params.specs] : null,
    params.amountRupees ? ["Amount", params.amountRupees] : null,
    params.dateStr ? ["Timestamp", params.dateStr] : null,
  ].filter(Boolean) as Array<[string, string]>;

  return `
<div style="margin:0;padding:28px 14px;background-color:#faf7ee;font-family:'Poppins',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1c1c1c;">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:18px;border:1px solid #f3f4f6;box-shadow:0 4px 16px rgba(0,0,0,0.05);padding:28px 24px;text-align:center;">
    <div style="margin-bottom:14px;">
      <img src="https://itsprintmart.vercel.app/brand/printmart-logo.webp" alt="PrintMart" style="height:30px;width:auto;display:inline-block;" />
    </div>
    <div style="width:54px;height:54px;border-radius:16px;background:${palette.iconBg};color:${palette.iconColor};font-size:24px;font-weight:800;line-height:54px;margin:0 auto 12px auto;">
      ${palette.iconSymbol}
    </div>
    <h1 style="margin:0;font-size:20px;font-weight:700;color:#1c1c1c;letter-spacing:-0.01em;">
      ${escapeHtml(params.title)}
    </h1>
    ${
      params.subtitle
        ? `<p style="margin:6px auto 0 auto;max-width:340px;font-size:12px;color:#6b7280;line-height:1.5;">${escapeHtml(params.subtitle)}</p>`
        : ""
    }

    <div style="margin:18px 0;padding:14px 16px;background:${palette.bannerBg};border-radius:12px;text-align:center;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:${palette.bannerLabel};margin-bottom:4px;">
        ${escapeHtml(params.highlightLabel)}
      </div>
      <div style="font-size:20px;font-weight:800;color:${palette.bannerText};letter-spacing:0.02em;">
        ${escapeHtml(params.highlightValue)}
      </div>
    </div>

    <div style="background:#fbf9f3;border-radius:12px;padding:14px 16px;text-align:left;margin-bottom:16px;">
      <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#374151;margin-bottom:8px;">
        Message Details
      </div>
      <div style="font-size:12px;color:#374151;line-height:1.6;white-space:pre-line;">${escapeHtml(
        stripWhatsappFormattingForEmail(params.message)
      )}</div>
    </div>

    ${
      detailRows.length > 0
        ? `<div style="background:#fbf9f3;border-radius:12px;padding:12px 16px;text-align:left;margin-bottom:18px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#374151;margin-bottom:8px;">
              Print Order Summary
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              ${detailRows
                .map(
                  ([k, v]) =>
                    `<tr><td style="padding:3px 0;color:#6b7280;width:38%;">${escapeHtml(
                      k
                    )}</td><td style="padding:3px 0;color:#111827;font-weight:600;text-align:right;word-break:break-word;">${escapeHtml(
                      v
                    )}</td></tr>`
                )
                .join("")}
            </table>
          </div>`
        : ""
    }

    <a href="https://itsprintmart.vercel.app/user/history" style="display:block;width:100%;box-sizing:border-box;padding:12px 16px;background:#0c831f;color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;border-radius:12px;">
      View My Print Jobs
    </a>

    <p style="margin:14px 0 0 0;font-size:11px;color:#9ca3af;">
      PrintMart Campus Kiosks • Support: lovechn1407@gmail.com
    </p>
  </div>
</div>`.trim();
}

export const EMAILJS_ORDER_CONFIRMED_STYLE_TEMPLATE = `<!-- Paste into EmailJS Template Source when configuring EMAILJS_NOTICE_TEMPLATE_ID -->
{{{html_content}}}`;

