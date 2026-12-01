"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  QrCode,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Send,
  Plus,
  Trash2,
  Save,
  LogOut,
  Bell,
  Server,
  AlertCircle,
} from "lucide-react";

interface LiveWhatsappStatus {
  reachable?: boolean;
  status?: string;
  qrCode?: string | null;
  qrDataUrl?: string | null;
  phone?: string | null;
  name?: string | null;
  lastError?: string | null;
  error?: string | null;
}

export default function AdminWhatsappPage() {
  const [serverUrl, setServerUrl] = useState<string>("");
  const [apiSecret, setApiSecret] = useState<string>("");
  const [adminNumbers, setAdminNumbers] = useState<string[]>([]);
  const [newAdminNumber, setNewAdminNumber] = useState<string>("");
  const [notifyAdminOnError, setNotifyAdminOnError] = useState<boolean>(true);
  const [notifyUserOnAffectedJob, setNotifyUserOnAffectedJob] = useState<boolean>(true);
  const [emailNoticeTemplateId, setEmailNoticeTemplateId] = useState<string>("");

  const [liveStatus, setLiveStatus] = useState<LiveWhatsappStatus>({
    status: "LOADING",
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [pairing, setPairing] = useState<boolean>(false);
  const [disconnecting, setDisconnecting] = useState<boolean>(false);

  const [testTo, setTestTo] = useState<string>("");
  const [testMsg, setTestMsg] = useState<string>(
    "✅ PrintMart WhatsApp Gateway Test: Connected cleanly!"
  );
  const [sendingTest, setSendingTest] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetch("/api/admin/whatsapp", { cache: "no-store" });
      const data = await res.json();
      if (data?.settings && !quiet) {
        setServerUrl(data.settings.serverUrl || "");
        setApiSecret(data.settings.apiSecret || "");
        setAdminNumbers(
          Array.isArray(data.settings.adminNumbers) ? data.settings.adminNumbers : []
        );
        setNotifyAdminOnError(data.settings.notifyAdminOnError !== false);
        setNotifyUserOnAffectedJob(data.settings.notifyUserOnAffectedJob !== false);
        setEmailNoticeTemplateId(data.settings.emailNoticeTemplateId || "");
      }
      if (data?.liveStatus) {
        setLiveStatus(data.liveStatus);
      }
    } catch (err: any) {
      if (!quiet) {
        setFeedback({ type: "error", text: err?.message || "Failed to fetch status" });
      }
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus(false);
  }, [loadStatus]);

  // Poll QR / connection status every 3s while pairing is active
  useEffect(() => {
    if (
      liveStatus.status === "QR_READY" ||
      liveStatus.status === "CONNECTING" ||
      pairing
    ) {
      const t = setInterval(() => {
        loadStatus(true);
      }, 3000);
      return () => clearInterval(t);
    }
  }, [liveStatus.status, pairing, loadStatus]);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-settings",
          serverUrl,
          apiSecret,
          adminNumbers,
          notifyAdminOnError,
          notifyUserOnAffectedJob,
          emailNoticeTemplateId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Save failed");
      }
      setFeedback({ type: "success", text: "WhatsApp gateway & alert settings saved." });
      await loadStatus(true);
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to save settings" });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateQr = async (reset = false) => {
    setPairing(true);
    setFeedback(null);
    try {
      // Persist current URL & secret before calling /pair
      await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-settings",
          serverUrl,
          apiSecret,
          adminNumbers,
          notifyAdminOnError,
          notifyUserOnAffectedJob,
          emailNoticeTemplateId,
        }),
      });

      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pair",
          serverUrl,
          apiSecret,
          reset,
        }),
      });
      const data = await res.json();
      if (data?.liveStatus) {
        setLiveStatus(data.liveStatus);
      }
      if (!data.success) {
        setFeedback({
          type: "error",
          text:
            data?.liveStatus?.error ||
            "Could not reach Render WhatsApp server. Check URL and ensure server is running.",
        });
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Pairing request failed" });
    } finally {
      setPairing(false);
    }
  };

  const handleLogoutWhatsapp = async () => {
    setDisconnecting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout", serverUrl, apiSecret }),
      });
      const data = await res.json();
      if (data?.liveStatus) setLiveStatus(data.liveStatus);
      setFeedback({
        type: "success",
        text: "WhatsApp device unlinked cleanly. Click Generate QR Code to pair another account.",
      });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Logout failed" });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleAddAdminNumber = () => {
    const clean = newAdminNumber.replace(/[^\d]/g, "");
    if (clean.length < 10 || clean.length > 15) {
      setFeedback({ type: "error", text: "Enter a valid 10-15 digit phone number." });
      return;
    }
    const normalized =
      clean.length === 10 && /^[6-9]/.test(clean) ? `91${clean}` : clean;
    if (!adminNumbers.includes(normalized)) {
      setAdminNumbers((prev) => [...prev, normalized]);
    }
    setNewAdminNumber("");
    setFeedback(null);
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTo.trim()) return;
    setSendingTest(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test",
          to: testTo,
          message: testMsg,
          serverUrl,
          apiSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to send test message");
      }
      setFeedback({ type: "success", text: `Test WhatsApp message sent to ${testTo}!` });
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Test send failed" });
    } finally {
      setSendingTest(false);
    }
  };

  const isConnected = liveStatus.status === "CONNECTED";

  return (
    <div className="flex flex-col gap-6 max-w-5xl font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
            WhatsApp QR Pairing & Alert Settings
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Pair your unofficial WhatsApp Render server via QR code and configure admin error recipients.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleSaveSettings()}
          disabled={saving}
          className="px-4 py-2 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer border-0 self-start sm:self-auto disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving..." : "Save Configuration"}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── 1. WhatsApp QR Pairing Card ── */}
        <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#0c831f] flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-neutral-900">
                  WhatsApp Device Pairing
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Powered by Baileys gateway on Render
                </p>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase inline-flex items-center gap-1.5 ${
                isConnected
                  ? "bg-emerald-100 text-[#0c831f]"
                  : liveStatus.status === "QR_READY"
                  ? "bg-amber-100 text-amber-800"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              {isConnected ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>{liveStatus.status || "DISCONNECTED"}</span>
            </span>
          </div>

          {/* Server URL & Secret */}
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-800 block">
                Render WhatsApp Server URL
              </label>
              <input
                type="url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                placeholder="https://printmart-whatsapp.onrender.com"
                className="w-full h-10 px-3 text-xs font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-neutral-800 block">
                Gateway API Secret (Optional, matches Render API_SECRET)
              </label>
              <input
                type="password"
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder="Enter shared API_SECRET..."
                className="w-full h-10 px-3 text-xs font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
              />
            </div>
          </div>

          {/* Live QR Box / Connected Box */}
          <div className="rounded-2xl bg-neutral-50 border border-neutral-200/70 p-5 flex flex-col items-center justify-center text-center min-h-[260px]">
            {loading ? (
              <div className="space-y-2">
                <RefreshCw className="w-7 h-7 animate-spin text-[#0c831f] mx-auto" />
                <p className="text-xs font-medium text-neutral-500">
                  Checking Render WhatsApp gateway...
                </p>
              </div>
            ) : isConnected ? (
              <div className="space-y-3">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-[#0c831f] flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">
                    WhatsApp Linked &amp; Ready
                  </h3>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Phone:{" "}
                    <strong className="font-mono text-neutral-900">
                      +{liveStatus.phone || "Connected"}
                    </strong>{" "}
                    {liveStatus.name ? `(${liveStatus.name})` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogoutWhatsapp}
                  disabled={disconnecting}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer border-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{disconnecting ? "Disconnecting..." : "Unlink Device"}</span>
                </button>
              </div>
            ) : liveStatus.qrDataUrl ? (
              <div className="space-y-3">
                <div className="p-2.5 bg-white rounded-2xl shadow-sm inline-block border border-neutral-200">
                  <img
                    src={liveStatus.qrDataUrl}
                    alt="Scan WhatsApp Pairing QR"
                    className="w-56 h-56 object-contain"
                  />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-neutral-900">
                    Scan with WhatsApp Mobile App
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    Open WhatsApp → Settings / Menu → Linked Devices → Link a Device
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-w-xs">
                <QrCode className="w-10 h-10 text-neutral-400 mx-auto" />
                <p className="text-xs text-neutral-600 leading-relaxed">
                  {liveStatus.error ||
                    liveStatus.lastError ||
                    "Click Generate QR Code below to start pairing your WhatsApp account."}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {!isConnected && (
              <button
                type="button"
                onClick={() => handleGenerateQr(liveStatus.status === "DISCONNECTED")}
                disabled={pairing}
                className="px-4 py-2 bg-neutral-950 hover:bg-neutral-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{pairing ? "Requesting QR..." : "Generate / Reset QR Code"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadStatus(false)}
              className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border-0 ml-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Status</span>
            </button>
          </div>
        </div>

        {/* ── 2. Admin Alert Numbers & Rules Card ── */}
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-neutral-100">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-neutral-900">
                  Admin Error Alert Recipients
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Who receives WhatsApp alerts on Paper Jam, No Ink, or Paper Empty
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="tel"
                value={newAdminNumber}
                onChange={(e) => setNewAdminNumber(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddAdminNumber())}
                placeholder="e.g. 9876543210 or 919876543210"
                className="flex-1 h-10 px-3 text-xs font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
              />
              <button
                type="button"
                onClick={handleAddAdminNumber}
                className="px-3.5 h-10 bg-neutral-900 hover:bg-neutral-800 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer border-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>

            {adminNumbers.length === 0 ? (
              <p className="text-xs text-neutral-400 bg-neutral-50 p-3 rounded-xl">
                No admin WhatsApp numbers configured yet. Add at least one number above and click Save Configuration.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {adminNumbers.map((num) => (
                  <span
                    key={num}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-900 text-xs font-mono font-bold border border-emerald-200"
                  >
                    <span>+{num}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAdminNumbers((prev) => prev.filter((x) => x !== num))
                      }
                      className="text-rose-500 hover:text-rose-700 cursor-pointer border-0 bg-transparent p-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-neutral-100 text-xs">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="font-semibold text-neutral-800">
                  Notify Admins via WhatsApp on Hardware Faults
                </span>
                <input
                  type="checkbox"
                  checked={notifyAdminOnError}
                  onChange={(e) => setNotifyAdminOnError(e.target.checked)}
                  className="w-4 h-4 accent-[#0c831f]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="font-semibold text-neutral-800">
                  Auto-Notify Recent Users (Last 2m) with 7h Refund Guarantee
                </span>
                <input
                  type="checkbox"
                  checked={notifyUserOnAffectedJob}
                  onChange={(e) => setNotifyUserOnAffectedJob(e.target.checked)}
                  className="w-4 h-4 accent-[#0c831f]"
                />
              </label>

              <div className="pt-1 space-y-1">
                <label className="text-[11px] font-bold text-neutral-600 block">
                  Optional EmailJS Notice Template ID (Leave empty to use default)
                </label>
                <input
                  type="text"
                  value={emailNoticeTemplateId}
                  onChange={(e) => setEmailNoticeTemplateId(e.target.value)}
                  placeholder="template_xxxxxxx"
                  className="w-full h-9 px-3 text-xs font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] outline-none"
                />
              </div>
            </div>
          </div>

          {/* ── Test WhatsApp Sender ── */}
          <form
            onSubmit={handleSendTest}
            className="bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0c831f]" />
              <h3 className="text-sm font-bold text-neutral-900">
                Send Test WhatsApp Message
              </h3>
            </div>
            <input
              type="tel"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="Recipient WhatsApp number (e.g. 9876543210)"
              className="w-full h-9 px-3 text-xs font-mono bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] outline-none"
            />
            <textarea
              rows={2}
              value={testMsg}
              onChange={(e) => setTestMsg(e.target.value)}
              className="w-full p-2.5 text-xs bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] outline-none resize-none"
            />
            <button
              type="submit"
              disabled={sendingTest || !isConnected}
              className="px-4 py-2 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingTest ? "Sending..." : "Send Test Message"}</span>
            </button>
          </form>
        </div>
      </div>

      {/* ── 3. Render Deployment Guide ── */}
      <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-neutral-700" />
          <h3 className="text-sm font-bold text-neutral-900">
            Render Hosting &amp; GitHub Keep-Awake Setup
          </h3>
        </div>
        <ol className="list-decimal list-inside text-xs text-neutral-600 space-y-1.5 leading-relaxed">
          <li>
            On <strong>Render.com</strong>, create a new <strong>Web Service</strong> pointing to this repo with Root Directory{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">services/whatsapp-server</code>, Build Command{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">npm install</code>, Start Command{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">npm start</code>.
          </li>
          <li>
            Add Environment Variables on Render:{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">API_SECRET</code> (matching the field above) and{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">FIREBASE_DATABASE_URL</code>{" "}
            so Baileys session credentials persist across Render restarts.
          </li>
          <li>
            Set GitHub Repository Variable{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">RENDER_WHATSAPP_URL</code>{" "}
            to your Render service URL so{" "}
            <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-mono">.github/workflows/keep-render-awake.yml</code>{" "}
            pings it automatically every 10 minutes.
          </li>
        </ol>
      </div>
    </div>
  );
}
