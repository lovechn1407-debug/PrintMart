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
    .replace(/_([^_\n]+)_/g, "$1")
    .replace(/~([^~\n]+)~/g, "$1");
}
