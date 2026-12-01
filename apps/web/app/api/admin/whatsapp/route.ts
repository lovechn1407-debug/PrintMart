import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  getWhatsappSettings,
  sendWhatsappMessage,
} from "@/lib/whatsappService";

async function queryRenderServer(
  serverUrl: string,
  apiSecret: string,
  path: string,
  method: "GET" | "POST" = "GET",
  body?: any
) {
  if (!serverUrl) {
    return {
      reachable: false,
      status: "NOT_CONFIGURED",
      error: "Set your Render WhatsApp Server URL first.",
    };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (apiSecret) headers["x-api-key"] = apiSecret;

    const res = await fetch(`${serverUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    const text = await res.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      return {
        reachable: false,
        status: "ERROR",
        error: `Unexpected non-JSON response (HTTP ${res.status})`,
      };
    }

    if (!res.ok) {
      return {
        reachable: true,
        status: parsed.status || "ERROR",
        error: parsed.error || `HTTP ${res.status}`,
      };
    }

    return { reachable: true, ...parsed };
  } catch (err: any) {
    return {
      reachable: false,
      status: "UNREACHABLE",
      error:
        err?.name === "AbortError"
          ? "Render server timed out (it may still be waking up)"
          : err?.message || "Could not connect to Render server",
    };
  }
}

export async function GET() {
  try {
    const settings = await getWhatsappSettings();
    const liveStatus = await queryRenderServer(
      settings.serverUrl,
      settings.apiSecret || "",
      "/status",
      "GET"
    );
    return NextResponse.json({
      success: true,
      settings,
      liveStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to load WhatsApp status" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body?.action;

    if (action === "save-settings") {
      const cleanUrl = String(body.serverUrl || "").trim().replace(/\/+$/, "");
      const cleanSecret = String(body.apiSecret || "").trim();
      const adminNumbers = Array.isArray(body.adminNumbers)
        ? body.adminNumbers.map((n: any) => String(n).trim()).filter(Boolean)
        : [];
      const payload = {
        serverUrl: cleanUrl,
        apiSecret: cleanSecret,
        adminNumbers,
        notifyAdminOnError: body.notifyAdminOnError !== false,
        notifyUserOnAffectedJob: body.notifyUserOnAffectedJob !== false,
        emailNoticeTemplateId: String(body.emailNoticeTemplateId || "").trim(),
        updatedAt: Date.now(),
      };
      await adminDb.ref("systemSettings/whatsapp").set(payload);
      return NextResponse.json({ success: true, settings: payload });
    }

    const settings = await getWhatsappSettings();
    const effectiveUrl = String(body.serverUrl || settings.serverUrl || "")
      .trim()
      .replace(/\/+$/, "");
    const effectiveSecret = String(body.apiSecret ?? settings.apiSecret ?? "").trim();

    if (action === "pair") {
      const liveStatus = await queryRenderServer(
        effectiveUrl,
        effectiveSecret,
        "/pair",
        "POST",
        { reset: Boolean(body.reset) }
      );
      return NextResponse.json({ success: Boolean(liveStatus.reachable), liveStatus });
    }

    if (action === "logout") {
      const liveStatus = await queryRenderServer(
        effectiveUrl,
        effectiveSecret,
        "/logout",
        "POST",
        {}
      );
      return NextResponse.json({ success: Boolean(liveStatus.reachable), liveStatus });
    }

    if (action === "test") {
      const to = String(body.to || "").trim();
      const message =
        String(body.message || "").trim() ||
        "✅ PrintMart Test Alert: Your unofficial WhatsApp gateway is paired and working!";
      const sendRes = await sendWhatsappMessage(to, message, {
        serverUrl: effectiveUrl,
        apiSecret: effectiveSecret,
      });
      return NextResponse.json(
        { success: sendRes.ok, error: sendRes.error },
        { status: sendRes.ok ? 200 : 400 }
      );
    }

    return NextResponse.json({ success: false, error: "Unsupported action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "WhatsApp admin action failed" },
      { status: 500 }
    );
  }
}
