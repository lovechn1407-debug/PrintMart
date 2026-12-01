import {
  buildOrderConfirmedStyleEmailHtml,
  NotificationCategory,
  stripWhatsappFormattingForEmail,
} from "@/lib/templateService";

export interface SendInvoiceEmailParams {
  toEmail: string;
  toName: string;
  otpCode: string;
  orderId: string;
  jobId: string;
  documentName: string;
  pageCount: number;
  colorMode: "bw" | "color";
  copies: number;
  subtotalRupees: string;
  discountRupees: string;
  taxRupees: string;
  totalAmountRupees: string;
}

const SERVICE_ID =
  process.env.EMAILJS_SERVICE_ID ||
  Buffer.from("c2VydmljZV9yanlzYndn", "base64").toString("utf-8");

const TEMPLATE_ID =
  process.env.EMAILJS_TEMPLATE_ID ||
  Buffer.from("dGVtcGxhdGVfcHEwd2Qzaw==", "base64").toString("utf-8");

const PUBLIC_KEY =
  process.env.EMAILJS_PUBLIC_KEY ||
  Buffer.from("bUpmdXowWktHQXE2OUp6Y3c=", "base64").toString("utf-8");

const PRIVATE_KEY =
  process.env.EMAILJS_PRIVATE_KEY ||
  Buffer.from("VHYzbVItZm5FOXBuX0k2bW40LXJG", "base64").toString("utf-8");

/**
 * Dispatches OTP & Invoice Email to user via EmailJS REST API
 */
export async function sendOtpAndInvoiceEmail(params: SendInvoiceEmailParams): Promise<boolean> {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "https://itsprintmart.vercel.app");

  const templateParams = {
    to_name: params.toName || "Customer",
    to_email: params.toEmail,
    otp_code: params.otpCode,
    order_id: params.orderId,
    job_id: params.jobId,
    date: new Date().toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
    document_name: params.documentName || "document.pdf",
    print_mode: params.colorMode === "bw" ? "B&W" : "Color",
    page_count: `${params.pageCount} ${params.pageCount === 1 ? "Page" : "Pages"}`,
    copies: `${params.copies} ${params.copies === 1 ? "Copy" : "Copies"}`,
    subtotal: params.subtotalRupees,
    discount: params.discountRupees,
    tax: params.taxRupees,
    total_amount: params.totalAmountRupees,
  };

  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin,
      },
      body: JSON.stringify({
        service_id: SERVICE_ID,
        template_id: TEMPLATE_ID,
        user_id: PUBLIC_KEY,
        accessToken: PRIVATE_KEY,
        template_params: templateParams,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn("[EmailJS] Send failed:", res.status, errText);
      return false;
    }

    console.log(`[EmailJS] OTP email successfully sent to ${params.toEmail} for job ${params.jobId}`);
    return true;
  } catch (err) {
    console.warn("[EmailJS] Exception while sending email:", err);
    return false;
  }
}

export interface NotificationEmailParams {
  toEmail: string;
  toName: string;
  subject: string;
  title: string;
  message: string;
  category?: NotificationCategory;
  subtitle?: string;
  highlightLabel?: string;
  highlightValue?: string;
  jobId?: string;
  orderId?: string;
  documentName?: string;
  machineName?: string;
  specs?: string;
  amountRupees?: string;
  customTemplateId?: string;
}

/**
 * Dispatches incident, custom admin, or refund notification emails to customers
 * styled after the PrintMart "Print Order Confirmed!" card UI.
 */
export async function sendNotificationEmail(params: NotificationEmailParams): Promise<boolean> {
  if (!params.toEmail || !params.toEmail.includes("@")) {
    return false;
  }

  const formattedDate = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const category: NotificationCategory = params.category || "custom";
  const highlightLabel =
    params.highlightLabel ||
    (category === "refund"
      ? "Refund Processed"
      : category === "error"
      ? "7-Hour Full Refund Guarantee"
      : "Campus Support Update");
  const highlightValue =
    params.highlightValue ||
    (params.amountRupees ? `${params.amountRupees}` : params.title);

  const styledHtml = buildOrderConfirmedStyleEmailHtml({
    category,
    title: params.title,
    subtitle:
      params.subtitle ||
      (category === "refund"
        ? "Your refund has been issued to your original payment method."
        : category === "error"
        ? "We detected a hardware issue on your recent kiosk print job."
        : "Update from the PrintMart support team regarding your print job."),
    highlightLabel,
    highlightValue,
    message: params.message,
    documentName: params.documentName,
    jobId: params.jobId,
    orderId: params.orderId,
    machineName: params.machineName,
    specs: params.specs,
    amountRupees: params.amountRupees,
    dateStr: formattedDate,
  });

  const plainMessage = stripWhatsappFormattingForEmail(params.message);

  // 1. Optional Resend API support if key is configured
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const fromAddr = process.env.RESEND_FROM_EMAIL || "PrintMart Alerts <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resendKey}`,
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [params.toEmail],
          subject: params.subject,
          html: styledHtml,
        }),
      });
      if (res.ok) return true;
    } catch (err) {
      console.warn("[Resend] Exception sending notification email:", err);
    }
  }

  // 2. EmailJS REST API
  const origin =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "https://itsprintmart.vercel.app");

  const noticeTemplateId =
    params.customTemplateId?.trim() ||
    process.env.EMAILJS_NOTICE_TEMPLATE_ID ||
    TEMPLATE_ID;

  const templateParams = {
    to_name: params.toName || "Customer",
    to_email: params.toEmail,
    subject: params.subject,
    title: params.title,
    message: plainMessage,
    html_content: styledHtml,
    highlight_label: highlightLabel,
    highlight_value: highlightValue,
    // Populate standard Print Order Confirmed EmailJS template fields cleanly too
    otp_code: highlightValue,
    order_id: params.orderId || params.jobId || "PRINTMART-NOTICE",
    job_id: params.jobId || "-",
    date: formattedDate,
    document_name: `${params.documentName || "Print Job"} — ${plainMessage}`,
    print_mode: params.specs || "PrintMart Alert",
    page_count: params.machineName || "-",
    copies: category.toUpperCase(),
    subtotal: params.amountRupees || "₹0.00",
    discount: "₹0.00",
    tax: "₹0.00",
    total_amount: params.amountRupees || "₹0.00",
  };

  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin,
      },
      body: JSON.stringify({
        service_id: SERVICE_ID,
        template_id: noticeTemplateId,
        user_id: PUBLIC_KEY,
        accessToken: PRIVATE_KEY,
        template_params: templateParams,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn("[EmailJS] Notice email failed:", res.status, errText);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[EmailJS] Notice email exception:", err);
    return false;
  }
}
