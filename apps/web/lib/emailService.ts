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
  jobId?: string;
  orderId?: string;
  documentName?: string;
  amountRupees?: string;
  customTemplateId?: string;
}

/**
 * Dispatches incident, custom admin, or refund notification emails to customers.
 * Supports Resend API (RESEND_API_KEY), EmailJS notice template (EMAILJS_NOTICE_TEMPLATE_ID),
 * and safe EmailJS default template fallback so customer alerts are delivered cleanly.
 */
export async function sendNotificationEmail(params: NotificationEmailParams): Promise<boolean> {
  if (!params.toEmail || !params.toEmail.includes("@")) {
    return false;
  }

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
          html: `
            <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#faf7ee;border-radius:14px;">
              <h2 style="margin:0 0 12px;color:#111827;">${params.title}</h2>
              <p style="margin:0 0 16px;color:#374151;white-space:pre-line;line-height:1.6;">${params.message}</p>
              ${
                params.jobId || params.documentName || params.amountRupees
                  ? `<div style="background:#ffffff;padding:14px;border-radius:10px;font-size:13px;color:#374151;">
                      ${params.jobId ? `<div><strong>Job ID:</strong> ${params.jobId}</div>` : ""}
                      ${params.orderId ? `<div><strong>Order ID:</strong> ${params.orderId}</div>` : ""}
                      ${params.documentName ? `<div><strong>Document:</strong> ${params.documentName}</div>` : ""}
                      ${params.amountRupees ? `<div><strong>Amount:</strong> ${params.amountRupees}</div>` : ""}
                    </div>`
                  : ""
              }
            </div>
          `,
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

  const formattedDate = new Date().toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const templateParams = {
    to_name: params.toName || "Customer",
    to_email: params.toEmail,
    subject: params.subject,
    title: params.title,
    message: params.message,
    // Populate standard template fields cleanly when sharing the default template
    otp_code: params.title,
    order_id: params.orderId || params.jobId || "PRINTMART-NOTICE",
    job_id: params.jobId || "-",
    date: formattedDate,
    document_name: `${params.documentName || "Print Job"} — ${params.message}`,
    print_mode: "PrintMart Alert",
    page_count: "-",
    copies: "-",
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
