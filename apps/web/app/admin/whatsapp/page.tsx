"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  MessageSquare,
  QrCode,
  RefreshCw,
  CheckCircle2,
  Send,
  Plus,
  Trash2,
  Save,
  LogOut,
  Bell,
  Server,
} from "lucide-react";
import {
  AdminAlert,
  AdminPageHeader,
  AdminSwitch,
  AdminTextArea,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Spinner,
  Surface,
} from "@/components/admin/AdminUI";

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

  const [liveStatus, setLiveStatus] = useState<LiveWhatsappStatus>({ status: "LOADING" });
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [pairing, setPairing] = useState<boolean>(false);
  const [disconnecting, setDisconnecting] = useState<boolean>(false);

  const [testTo, setTestTo] = useState<string>("");
  const [testMsg, setTestMsg] = useState<string>("✅ PrintMart WhatsApp Gateway Test: Connected cleanly!");
  const [sendingTest, setSendingTest] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "danger"; text: string } | null>(null);

  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetch("/api/admin/whatsapp", { cache: "no-store" });
      const data = await res.json();
      if (data?.settings && !quiet) {
        setServerUrl(data.settings.serverUrl || "");
        setApiSecret(data.settings.apiSecret || "");
        setAdminNumbers(Array.isArray(data.settings.adminNumbers) ? data.settings.adminNumbers : []);
        setNotifyAdminOnError(data.settings.notifyAdminOnError !== false);
        setNotifyUserOnAffectedJob(data.settings.notifyUserOnAffectedJob !== false);
        setEmailNoticeTemplateId(data.settings.emailNoticeTemplateId || "");
      }
      if (data?.liveStatus) setLiveStatus(data.liveStatus);
    } catch (err: any) {
      if (!quiet) setFeedback({ type: "danger", text: err?.message || "Failed to fetch status" });
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus(false);
  }, [loadStatus]);

  useEffect(() => {
    if (liveStatus.status === "QR_READY" || liveStatus.status === "CONNECTING" || pairing) {
      const t = setInterval(() => loadStatus(true), 3000);
      return () => clearInterval(t);
    }
  }, [liveStatus.status, pairing, loadStatus]);

  const handleSaveSettings = async () => {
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
      if (!res.ok || !data.success) throw new Error(data.error || "Save failed");
      setFeedback({ type: "success", text: "WhatsApp gateway & alert settings saved." });
      await loadStatus(true);
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Failed to save settings" });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateQr = async (reset = false) => {
    setPairing(true);
    setFeedback(null);
    try {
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
        body: JSON.stringify({ action: "pair", serverUrl, apiSecret, reset }),
      });
      const data = await res.json();
      if (data?.liveStatus) setLiveStatus(data.liveStatus);
      if (!data.success) {
        setFeedback({
          type: "danger",
          text: data?.liveStatus?.error || "Could not reach Render WhatsApp server.",
        });
      }
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Pairing request failed" });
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
      setFeedback({ type: "success", text: "WhatsApp device unlinked cleanly." });
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Logout failed" });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleAddAdminNumber = () => {
    const clean = newAdminNumber.replace(/[^\d]/g, "");
    if (clean.length < 10 || clean.length > 15) {
      return setFeedback({ type: "danger", text: "Enter a valid 10–15 digit phone number." });
    }
    const normalized = clean.length === 10 && /^[6-9]/.test(clean) ? `91${clean}` : clean;
    if (!adminNumbers.includes(normalized)) setAdminNumbers((prev) => [...prev, normalized]);
    setNewAdminNumber("");
    setFeedback(null);
  };

  const handleSendTest = async () => {
    if (!testTo.trim()) return;
    setSendingTest(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", to: testTo, message: testMsg, serverUrl, apiSecret }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to send test message");
      setFeedback({ type: "success", text: `Test WhatsApp message sent to ${testTo}!` });
    } catch (err: any) {
      setFeedback({ type: "danger", text: err?.message || "Test send failed" });
    } finally {
      setSendingTest(false);
    }
  };

  const isConnected = liveStatus.status === "CONNECTED";

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="WhatsApp QR Pairing & Alerts"
        description="Pair your Baileys Render WhatsApp gateway via QR code and configure admin error recipients."
        actions={
          <Button variant="primary" size="sm" isPending={saving} onPress={handleSaveSettings} className="gap-1.5">
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Configuration"}</span>
          </Button>
        }
      />

      {feedback && <AdminAlert status={feedback.type} description={feedback.text} onDismiss={() => setFeedback(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* Pairing Card */}
        <Card variant="default" className="shadow-xs">
          <Card.Header className="flex flex-row items-center justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <Card.Title className="text-sm sm:text-base font-bold">Device Pairing</Card.Title>
                <Card.Description className="text-[11px] text-muted">Baileys gateway on Render</Card.Description>
              </div>
            </div>
            <Chip
              size="sm"
              variant="soft"
              color={isConnected ? "success" : liveStatus.status === "QR_READY" ? "warning" : "danger"}
            >
              <Chip.Label className="text-[10px] font-bold uppercase">{liveStatus.status || "DISCONNECTED"}</Chip.Label>
            </Chip>
          </Card.Header>
          <Separator />
          <Card.Content className="px-4 sm:px-5 py-4 flex flex-col gap-4">
            <AdminTextField
              label="Render WhatsApp Server URL"
              type="url"
              value={serverUrl}
              onChange={setServerUrl}
              placeholder="https://printmart-whatsapp.onrender.com"
              inputClassName="font-mono text-xs"
            />
            <AdminTextField
              label="Gateway API Secret (Optional)"
              type="password"
              value={apiSecret}
              onChange={setApiSecret}
              placeholder="Matches Render API_SECRET"
              inputClassName="font-mono text-xs"
            />

            <Surface variant="secondary" className="rounded-2xl p-5 flex flex-col items-center justify-center text-center min-h-[250px] gap-3">
              {loading ? (
                <>
                  <Spinner color="accent" size="md" />
                  <p className="text-xs text-muted">Checking Render WhatsApp gateway…</p>
                </>
              ) : isConnected ? (
                <>
                  <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-success flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-foreground">WhatsApp Linked &amp; Ready</p>
                    <p className="text-xs text-muted mt-0.5">
                      +{liveStatus.phone || "Connected"} {liveStatus.name ? `(${liveStatus.name})` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="danger-soft" isPending={disconnecting} onPress={handleLogoutWhatsapp} className="gap-1.5">
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{disconnecting ? "Disconnecting..." : "Unlink Device"}</span>
                  </Button>
                </>
              ) : liveStatus.qrDataUrl ? (
                <>
                  <Surface variant="default" className="p-2.5 rounded-2xl shadow-xs">
                    <img src={liveStatus.qrDataUrl} alt="Scan WhatsApp Pairing QR" className="w-52 h-52 object-contain" />
                  </Surface>
                  <div>
                    <p className="text-xs font-bold text-foreground">Scan with WhatsApp Mobile App</p>
                    <p className="text-[11px] text-muted">Settings → Linked Devices → Link a Device</p>
                  </div>
                </>
              ) : (
                <>
                  <QrCode className="w-10 h-10 text-muted" />
                  <p className="text-xs text-muted max-w-xs leading-relaxed">
                    {liveStatus.error || liveStatus.lastError || "Click Generate QR Code to pair your WhatsApp account."}
                  </p>
                </>
              )}
            </Surface>

            <div className="flex flex-wrap gap-2">
              {!isConnected && (
                <Button
                  variant="primary"
                  size="sm"
                  isPending={pairing}
                  onPress={() => handleGenerateQr(liveStatus.status === "DISCONNECTED")}
                  className="gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{pairing ? "Requesting..." : "Generate / Reset QR"}</span>
                </Button>
              )}
              <Button variant="secondary" size="sm" onPress={() => loadStatus(false)} className="gap-1.5 ml-auto">
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </Button>
            </div>
          </Card.Content>
        </Card>

        {/* Recipients & Test Sender */}
        <div className="flex flex-col gap-5">
          <Card variant="default" className="shadow-xs">
            <Card.Header className="flex flex-row items-center gap-2.5 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-700 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <Card.Title className="text-sm sm:text-base font-bold">Admin Alert Recipients</Card.Title>
                <Card.Description className="text-[11px] text-muted">
                  Notified on Paper Jam, No Ink, or Paper Empty
                </Card.Description>
              </div>
            </Card.Header>
            <Separator />
            <Card.Content className="px-4 sm:px-5 py-4 flex flex-col gap-4">
              <div className="flex gap-2">
                <div className="flex-1">
                  <AdminTextField
                    type="tel"
                    value={newAdminNumber}
                    onChange={setNewAdminNumber}
                    placeholder="e.g. 9876543210"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddAdminNumber();
                      }
                    }}
                    inputClassName="font-mono text-xs"
                  />
                </div>
                <Button variant="secondary" size="md" onPress={handleAddAdminNumber} className="gap-1 shrink-0">
                  <Plus className="w-4 h-4" />
                  <span>Add</span>
                </Button>
              </div>

              {adminNumbers.length === 0 ? (
                <Surface variant="secondary" className="rounded-xl p-3 text-xs text-muted">
                  No admin WhatsApp numbers configured yet.
                </Surface>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {adminNumbers.map((num) => (
                    <Chip key={num} size="md" variant="soft" color="accent" className="gap-1.5">
                      <Chip.Label className="font-mono text-xs font-bold">+{num}</Chip.Label>
                      <button
                        type="button"
                        onClick={() => setAdminNumbers((prev) => prev.filter((x) => x !== num))}
                        className="text-danger cursor-pointer p-0"
                        aria-label={`Remove ${num}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </Chip>
                  ))}
                </div>
              )}

              <Separator />

              <div className="flex flex-col gap-3">
                <AdminSwitch isSelected={notifyAdminOnError} onChange={setNotifyAdminOnError}>
                  Notify admins on hardware faults
                </AdminSwitch>
                <AdminSwitch isSelected={notifyUserOnAffectedJob} onChange={setNotifyUserOnAffectedJob}>
                  Auto-notify affected users (last 2m) with 7h guarantee
                </AdminSwitch>
              </div>

              <AdminTextField
                label="Optional EmailJS Notice Template ID"
                value={emailNoticeTemplateId}
                onChange={setEmailNoticeTemplateId}
                placeholder="template_xxxxxxx"
                inputClassName="font-mono text-xs"
              />
            </Card.Content>
          </Card>

          <Card variant="default" className="shadow-xs">
            <Card.Header className="flex flex-row items-center gap-2 px-4 sm:px-5 pt-4 pb-2">
              <MessageSquare className="w-4 h-4 text-accent" />
              <Card.Title className="text-sm font-bold">Send Test Message</Card.Title>
            </Card.Header>
            <Card.Content className="px-4 sm:px-5 pb-4 flex flex-col gap-3">
              <AdminTextField
                type="tel"
                value={testTo}
                onChange={setTestTo}
                placeholder="Recipient number (e.g. 9876543210)"
                inputClassName="font-mono text-xs"
              />
              <AdminTextArea rows={2} value={testMsg} onChange={setTestMsg} />
              <Button
                variant="primary"
                size="sm"
                isPending={sendingTest}
                isDisabled={!isConnected || !testTo.trim()}
                onPress={handleSendTest}
                className="gap-1.5 self-start"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTest ? "Sending..." : "Send Test Message"}</span>
              </Button>
            </Card.Content>
          </Card>
        </div>
      </div>

      {/* Render Setup Guide */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center gap-2 px-4 sm:px-5 pt-4 pb-2">
          <Server className="w-4 h-4 text-foreground" />
          <Card.Title className="text-sm font-bold">Render Hosting &amp; Keep-Awake Setup</Card.Title>
        </Card.Header>
        <Card.Content className="px-4 sm:px-5 pb-5">
          <ol className="list-decimal list-inside text-xs text-muted space-y-1.5 leading-relaxed">
            <li>
              On <strong>Render.com</strong>, create a Web Service pointing to Root Directory{" "}
              <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">services/whatsapp-server</Chip.Label></Chip>{" "}
              with Build <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">npm install</Chip.Label></Chip>{" "}
              and Start <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">npm start</Chip.Label></Chip>.
            </li>
            <li>
              Set <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">API_SECRET</Chip.Label></Chip> and{" "}
              <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">FIREBASE_DATABASE_URL</Chip.Label></Chip>{" "}
              on Render so Baileys credentials persist across restarts.
            </li>
            <li>
              Set GitHub repo variable{" "}
              <Chip size="sm" variant="soft"><Chip.Label className="font-mono text-[10px]">RENDER_WHATSAPP_URL</Chip.Label></Chip>{" "}
              so the keep-awake workflow pings it every 10 minutes.
            </li>
          </ol>
        </Card.Content>
      </Card>
    </div>
  );
}
