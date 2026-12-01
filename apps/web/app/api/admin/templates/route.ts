import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { getAllMessageTemplates } from "@/lib/templateServer";
import { DEFAULT_MESSAGE_TEMPLATES } from "@/lib/templateService";
import { MessageTemplateKey } from "@printmart/shared";

export async function GET() {
  try {
    const templates = await getAllMessageTemplates();
    return NextResponse.json({ success: true, templates });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load templates" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, key, subject, body: bodyText } = body || {};
    const validKey = key as MessageTemplateKey;

    if (!validKey || !DEFAULT_MESSAGE_TEMPLATES[validKey]) {
      return NextResponse.json(
        { success: false, error: "Invalid template key" },
        { status: 400 }
      );
    }

    if (action === "reset") {
      const def = DEFAULT_MESSAGE_TEMPLATES[validKey];
      const payload = {
        ...def,
        updatedAt: Date.now(),
      };
      await adminDb.ref(`systemSettings/messageTemplates/${validKey}`).set(payload);
      return NextResponse.json({ success: true, template: payload });
    }

    const cleanSubject = String(subject || "").trim() || DEFAULT_MESSAGE_TEMPLATES[validKey].subject;
    const cleanBody = String(bodyText || "").trim() || DEFAULT_MESSAGE_TEMPLATES[validKey].body;

    const updated = {
      ...DEFAULT_MESSAGE_TEMPLATES[validKey],
      subject: cleanSubject,
      body: cleanBody,
      updatedAt: Date.now(),
    };

    await adminDb.ref(`systemSettings/messageTemplates/${validKey}`).set(updated);
    return NextResponse.json({ success: true, template: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to save template" },
      { status: 500 }
    );
  }
}
