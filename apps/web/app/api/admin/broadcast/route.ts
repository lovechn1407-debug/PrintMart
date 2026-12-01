import { NextRequest, NextResponse } from "next/server";
import { sendNotificationEmail } from "@/lib/emailService";
import {
  renderMessageTemplate,
  stripWhatsappFormattingForEmail,
} from "@/lib/templateService";
import {
  getWhatsappSettings,
  sendWhatsappMessage,
} from "@/lib/whatsappService";

interface BroadcastRecipient {
  uid: string;
  name?: string;
  email?: string;
  whatsappNumber?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      recipients,
      subject,
      message,
      viaWhatsapp,
      viaEmail,
    } = body as {
      recipients: BroadcastRecipient[];
      subject?: string;
      message: string;
      viaWhatsapp?: boolean;
      viaEmail?: boolean;
    };

    if (!Array.isArray(recipients) || recipients.length === 0) {
      return NextResponse.json(
        { error: "At least one recipient is required" },
        { status: 400 }
      );
    }

    if (!message || !String(message).trim()) {
      return NextResponse.json(
        { error: "Broadcast message cannot be empty" },
        { status: 400 }
      );
    }

    if (!viaWhatsapp && !viaEmail) {
      return NextResponse.json(
        { error: "Enable WhatsApp or Email delivery channel" },
        { status: 400 }
      );
    }

    // Hard cap of 10 recipients per batch invocation to honor 10 users / 5s throttling cleanly
    const batch = recipients.slice(0, 10);
    const waSettings = await getWhatsappSettings();
    const timeStr = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

    const results = await Promise.all(
      batch.map(async (u) => {
        const displayName = u.name || "Customer";
        const vars = {
          customerName: displayName,
          time: timeStr,
        };
        const renderedMsg = renderMessageTemplate(message, vars);
        const renderedSubject = renderMessageTemplate(
          subject?.trim() || "PrintMart Announcement",
          vars
        );

        let whatsappOk = false;
        let whatsappError: string | undefined;
        let emailOk = false;

        if (viaWhatsapp) {
          if (u.whatsappNumber) {
            const wa = await sendWhatsappMessage(u.whatsappNumber, renderedMsg, {
              serverUrl: waSettings.serverUrl,
              apiSecret: waSettings.apiSecret,
            });
            whatsappOk = wa.ok;
            whatsappError = wa.error;
          } else {
            whatsappError = "No WhatsApp number";
          }
        }

        if (viaEmail && u.email && u.email.includes("@")) {
          emailOk = await sendNotificationEmail({
            toEmail: u.email,
            toName: displayName,
            subject: renderedSubject,
            title: renderedSubject,
            message: stripWhatsappFormattingForEmail(renderedMsg),
            customTemplateId: waSettings.emailNoticeTemplateId,
          });
        }

        return {
          uid: u.uid,
          name: displayName,
          whatsappOk,
          emailOk,
          whatsappError,
        };
      })
    );

    return NextResponse.json({
      success: true,
      processedCount: results.length,
      results,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Broadcast batch failed" },
      { status: 500 }
    );
  }
}
