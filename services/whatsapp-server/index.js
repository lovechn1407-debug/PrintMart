import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import pino from "pino";
import QRCode from "qrcode";
import makeWASocket, {
  DisconnectReason,
  fetchLatestWaWebVersion,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  Browsers,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";

const FALLBACK_WA_VERSION = [2, 3000, 1056670190];

async function resolveLiveWaVersion() {
  if (process.env.WA_VERSION) {
    const parts = process.env.WA_VERSION.split(".").map((n) => Number(n.trim()));
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n > 0)) {
      return parts;
    }
  }

  // 1. Live Meta sw.js
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch("https://web.whatsapp.com/sw.js", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const text = await res.text();
      const m = text.match(/client_revision[^\d]+(\d{7,})/);
      if (m && m[1]) {
        const rev = Number(m[1]);
        if (Number.isFinite(rev) && rev >= FALLBACK_WA_VERSION[2]) {
          return [2, 3000, rev];
        }
      }
    } else {
      console.warn(`[WhatsApp] sw.js returned HTTP ${res.status}`);
    }
  } catch (e) {
    console.warn("[WhatsApp] sw.js fetch skipped:", e?.message || e);
  }

  // 2. Reliable GitHub mirror of current WhatsApp Web client_revision
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(
      "https://raw.githubusercontent.com/wppconnect-team/wa-version/main/versions.json",
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const verStr = String(data?.currentVersion || "");
      const m = verStr.match(/^(\d+)\.(\d+)\.(\d+)/);
      if (m) {
        const parsed = [Number(m[1]), Number(m[2]), Number(m[3])];
        if (parsed[2] >= FALLBACK_WA_VERSION[2]) {
          return parsed;
        }
      }
    }
  } catch (e) {
    console.warn("[WhatsApp] wa-version mirror skipped:", e?.message || e);
  }

  // 3. Baileys helper ONLY if it genuinely returned isLatest=true
  try {
    const wa = await fetchLatestWaWebVersion({});
    if (
      wa?.isLatest === true &&
      Array.isArray(wa?.version) &&
      wa.version[2] >= FALLBACK_WA_VERSION[2]
    ) {
      return wa.version;
    }
  } catch {}

  try {
    const b = await fetchLatestBaileysVersion();
    if (Array.isArray(b?.version) && b.version[2] >= FALLBACK_WA_VERSION[2]) {
      return b.version;
    }
  } catch {}

  return FALLBACK_WA_VERSION;
}

const PORT = Number(process.env.PORT || 3001);
const API_SECRET = (process.env.API_SECRET || "").trim();
const AUTH_DIR = path.resolve(process.env.AUTH_DIR || "./auth_info");
const FIREBASE_DATABASE_URL = (process.env.FIREBASE_DATABASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const state = {
  status: "DISCONNECTED", // DISCONNECTED | CONNECTING | QR_READY | CONNECTED
  qrCode: null,
  qrDataUrl: null,
  phone: null,
  name: null,
  lastError: null,
  updatedAt: Date.now(),
};

let sock = null;
let isConnecting = false;
let reconnectTimer = null;
let syncTimer = null;

function setState(patch) {
  Object.assign(state, patch, { updatedAt: Date.now() });
}

function authMiddleware(req, res, next) {
  if (!API_SECRET) return next();
  const provided =
    req.headers["x-api-key"] ||
    (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (provided !== API_SECRET) {
    return res.status(401).json({ success: false, error: "Unauthorized API key" });
  }
  next();
}

function normalizePhoneDigits(raw) {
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

function encodeKey(name) {
  return Buffer.from(name, "utf8").toString("base64url");
}

function decodeKey(encoded) {
  return Buffer.from(encoded, "base64url").toString("utf8");
}

async function restoreAuthFromFirebase() {
  if (!FIREBASE_DATABASE_URL) return;
  try {
    const res = await fetch(`${FIREBASE_DATABASE_URL}/whatsappAuthFiles.json`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data || typeof data !== "object") return;

    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }
    let count = 0;
    for (const [k, rawContent] of Object.entries(data)) {
      if (typeof rawContent !== "string") continue;
      const filename = decodeKey(k);
      if (!filename || filename.includes("..") || filename.includes("/")) continue;
      fs.writeFileSync(path.join(AUTH_DIR, filename), rawContent, "utf8");
      count++;
    }
    if (count > 0) {
      console.log(`[WhatsApp] Restored ${count} session file(s) from Firebase RTDB`);
    }
  } catch (err) {
    console.warn("[WhatsApp] Auth restore warning:", err?.message || err);
  }
}

function scheduleAuthBackupToFirebase() {
  if (!FIREBASE_DATABASE_URL) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      if (!fs.existsSync(AUTH_DIR)) return;
      const files = fs.readdirSync(AUTH_DIR);
      const bundle = {};
      for (const f of files) {
        if (!f.endsWith(".json")) continue;
        const full = path.join(AUTH_DIR, f);
        bundle[encodeKey(f)] = fs.readFileSync(full, "utf8");
      }
      await fetch(`${FIREBASE_DATABASE_URL}/whatsappAuthFiles.json`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bundle),
      });
    } catch (err) {
      console.warn("[WhatsApp] Auth backup warning:", err?.message || err);
    }
  }, 1500);
}

async function clearAuthStorage() {
  try {
    if (fs.existsSync(AUTH_DIR)) {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    }
  } catch {}
  if (FIREBASE_DATABASE_URL) {
    try {
      await fetch(`${FIREBASE_DATABASE_URL}/whatsappAuthFiles.json`, {
        method: "DELETE",
      });
    } catch {}
  }
}

async function startWhatsAppSocket({ resetSession = false } = {}) {
  if (isConnecting) return;
  isConnecting = true;

  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  try {
    if (sock) {
      try {
        sock.ev.removeAllListeners();
        sock.end?.();
      } catch {}
      sock = null;
    }

    if (resetSession) {
      await clearAuthStorage();
    } else if (!fs.existsSync(AUTH_DIR) || fs.readdirSync(AUTH_DIR).length === 0) {
      await restoreAuthFromFirebase();
    }

    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    setState({
      status: "CONNECTING",
      lastError: null,
      ...(resetSession ? { qrCode: null, qrDataUrl: null, phone: null, name: null } : {}),
    });

    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const waVersion = await resolveLiveWaVersion();
    console.log(`[WhatsApp] Connecting with WA Web v${waVersion.join(".")}`);

    const client = makeWASocket({
      version: waVersion,
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      auth: authState,
      browser: Browsers.ubuntu("Chrome"),
      syncFullHistory: false,
      markOnlineOnConnect: false,
    });

    sock = client;

    client.ev.on("creds.update", async () => {
      await saveCreds();
      scheduleAuthBackupToFirebase();
    });

    client.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          const dataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          setState({
            status: "QR_READY",
            qrCode: qr,
            qrDataUrl: dataUrl,
            lastError: null,
          });
          console.log("[WhatsApp] QR code ready — scan from Admin Panel");
        } catch (qrErr) {
          console.warn("[WhatsApp] QR generation error:", qrErr?.message || qrErr);
        }
      }

      if (connection === "open") {
        const rawId = client.user?.id || "";
        const phone = rawId.split(":")[0].split("@")[0] || null;
        setState({
          status: "CONNECTED",
          qrCode: null,
          qrDataUrl: null,
          phone,
          name: client.user?.name || "PrintMart WhatsApp",
          lastError: null,
        });
        scheduleAuthBackupToFirebase();
        console.log(`[WhatsApp] Connected cleanly as ${phone}`);
      } else if (connection === "close") {
        const statusCode =
          lastDisconnect?.error instanceof Boom
            ? lastDisconnect.error.output?.statusCode
            : lastDisconnect?.error?.output?.statusCode;

        const errMessage =
          lastDisconnect?.error?.message || `Connection closed (${statusCode || "unknown"})`;

        const loggedOut = statusCode === DisconnectReason.loggedOut;
        console.warn("[WhatsApp] Connection closed:", statusCode, errMessage);

        if (loggedOut) {
          await clearAuthStorage();
          setState({
            status: "DISCONNECTED",
            qrCode: null,
            qrDataUrl: null,
            phone: null,
            name: null,
            lastError: "WhatsApp session logged out. Click Generate QR Code to pair again.",
          });
        } else {
          // Wipe stale unregistered auth files on 405/401 so pairing restarts cleanly
          if ((statusCode === 405 || statusCode === 401) && !client.authState?.creds?.registered) {
            await clearAuthStorage();
          }
          setState({
            status: "CONNECTING",
            lastError: `${statusCode || ""} ${errMessage}`.trim(),
          });
          reconnectTimer = setTimeout(() => {
            startWhatsAppSocket({ resetSession: false });
          }, statusCode === 405 ? 6000 : 3500);
        }
      }
    });
  } catch (err) {
    console.error("[WhatsApp] Socket initialization failed:", err);
    setState({
      status: "DISCONNECTED",
      lastError: err?.message || "Failed to initialize WhatsApp socket",
    });
  } finally {
    isConnecting = false;
  }
}

// Open health endpoints for GitHub Actions Keep-Alive cron & Render health check
app.get("/", (_req, res) => {
  res.status(200).json({
    ok: true,
    service: "printmart-whatsapp-server",
    status: state.status,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true, status: state.status, uptimeSeconds: Math.round(process.uptime()) });
});

app.get("/status", authMiddleware, (_req, res) => {
  res.json({ success: true, ...state });
});

app.post("/pair", authMiddleware, async (req, res) => {
  const forceReset = Boolean(req.body?.reset);
  await startWhatsAppSocket({ resetSession: forceReset });
  // Wait briefly for initial QR event if starting fresh
  for (let i = 0; i < 12; i++) {
    if (state.qrDataUrl || state.status === "CONNECTED") break;
    await new Promise((r) => setTimeout(r, 250));
  }
  res.json({ success: true, ...state });
});

app.post("/logout", authMiddleware, async (_req, res) => {
  try {
    if (sock) {
      try {
        await sock.logout();
      } catch {}
      try {
        sock.ev.removeAllListeners();
        sock.end?.();
      } catch {}
      sock = null;
    }
    await clearAuthStorage();
    setState({
      status: "DISCONNECTED",
      qrCode: null,
      qrDataUrl: null,
      phone: null,
      name: null,
      lastError: null,
    });
    res.json({ success: true, ...state });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Logout failed" });
  }
});

app.post("/send", authMiddleware, async (req, res) => {
  const { to, message } = req.body || {};
  if (!to || !message) {
    return res.status(400).json({ success: false, error: "Both 'to' and 'message' are required" });
  }
  if (!sock || state.status !== "CONNECTED") {
    return res.status(503).json({
      success: false,
      error: `WhatsApp is currently ${state.status}. Pair QR code in Admin Panel first.`,
    });
  }

  const digits = normalizePhoneDigits(to);
  if (!digits || digits.length < 10) {
    return res.status(400).json({ success: false, error: "Invalid destination phone number" });
  }

  try {
    const jid = `${digits}@s.whatsapp.net`;
    const sent = await sock.sendMessage(jid, { text: String(message) });
    return res.json({
      success: true,
      to: digits,
      messageId: sent?.key?.id || null,
    });
  } catch (err) {
    console.error("[WhatsApp] Send error:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to dispatch WhatsApp message",
    });
  }
});

app.listen(PORT, () => {
  console.log(`PrintMart WhatsApp Render Gateway listening on port ${PORT}`);
  startWhatsAppSocket({ resetSession: false });
});
