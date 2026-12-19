"use client";

import React, { useState, useEffect } from "react";
import { KeyRound, Save, Copy, Check, HardDrive } from "lucide-react";
import { database, ref, onValue, set } from "@/lib/firebase";
import {
  AdminAlert,
  AdminPageHeader,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
} from "@/components/admin/AdminUI";

export default function AdminSettingsPage() {
  const [retentionDays, setRetentionDays] = useState<string>("7");
  const [maxFileSizeBytes, setMaxFileSizeBytes] = useState<number>(100);
  const [masterKioskCode, setMasterKioskCode] = useState<string>("998877");
  const [saving, setSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  useEffect(() => {
    const unsub = onValue(ref(database, "systemSettings"), (snap) => {
      if (snap.exists()) {
        const val = snap.val();
        if (val.retentionDays) setRetentionDays(String(val.retentionDays));
        if (val.maxFileSizeBytes) setMaxFileSizeBytes(Number(val.maxFileSizeBytes) || 100);
        if (val.masterKioskCode) setMasterKioskCode(val.masterKioskCode);
      }
    });
    return () => unsub();
  }, []);

  const handleCopy = () => {
    navigator.clipboard.writeText(masterKioskCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSaveSettings = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const cleanCode = masterKioskCode.trim() || "998877";
      const clampedMaxMb = Math.min(100, Math.max(5, Number(maxFileSizeBytes) || 100));
      await set(ref(database, "systemSettings"), {
        masterKioskCode: cleanCode,
        retentionDays: Number(retentionDays) || 7,
        maxFileSizeBytes: clampedMaxMb,
        updatedAt: Date.now(),
      });
      setMaxFileSizeBytes(clampedMaxMb);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6 max-w-4xl">
      <AdminPageHeader
        title="System & Master Vault Settings"
        description="Configure universal kiosk master PINs, encrypted document retention windows, and upload size limits."
        actions={
          <Button variant="primary" size="sm" isPending={saving} onPress={handleSaveSettings} className="gap-1.5">
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Settings"}</span>
          </Button>
        }
      />

      {savedSuccess && (
        <AdminAlert
          status="success"
          title="System Policies Saved"
          description="Master kiosk PIN and document retention limits updated in Firebase RTDB."
          onDismiss={() => setSavedSuccess(false)}
        />
      )}

      {errorMsg && (
        <AdminAlert status="danger" title="Save Failed" description={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}

      {/* Kiosk Master Maintenance PIN */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center gap-3 px-4 sm:px-6 pt-4 sm:pt-5 pb-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-700 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <Card.Title className="text-sm sm:text-base font-bold">
              Vending Machine Kiosk Master PIN
            </Card.Title>
            <Card.Description className="text-xs text-muted">
              Universal bypass code to unlock diagnostics and pairing on any physical kiosk
            </Card.Description>
          </div>
        </Card.Header>
        <Separator />
        <Card.Content className="px-4 sm:px-6 py-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-2.5 max-w-md">
            <div className="flex-1 min-w-[180px]">
              <AdminTextField
                label="6-Digit Master Maintenance PIN"
                value={masterKioskCode}
                maxLength={6}
                placeholder="998877"
                onChange={(val) => setMasterKioskCode(val.replace(/\D/g, ""))}
                inputClassName="text-center font-mono text-lg font-black tracking-widest"
              />
            </div>
            <Button variant="secondary" size="md" onPress={handleCopy} className="gap-1.5">
              {copiedCode ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
              <span>{copiedCode ? "Copied" : "Copy"}</span>
            </Button>
          </div>
          <p className="text-[11px] text-muted leading-relaxed">
            Typing this code on any kiosk keypad, or clicking the header <strong>&quot;Staff&quot;</strong> button, unlocks diagnostics and unpairing controls.
          </p>
        </Card.Content>
      </Card>

      {/* Vault Retention & Upload Limits */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center gap-3 px-4 sm:px-6 pt-4 sm:pt-5 pb-3">
          <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <Card.Title className="text-sm sm:text-base font-bold">
              Document Vault Retention Policies
            </Card.Title>
            <Card.Description className="text-xs text-muted">
              Automatic deletion schedules and upload chunk ceilings
            </Card.Description>
          </div>
        </Card.Header>
        <Separator />
        <Card.Content className="px-4 sm:px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <AdminTextField
            label="Auto-Purge Window (Days)"
            type="number"
            min="1"
            max="90"
            value={retentionDays}
            onChange={setRetentionDays}
            description="Customer print files are permanently deleted after this duration."
            inputClassName="font-bold tabular-nums"
          />

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Maximum File Size Limit (MB)</span>
              <Chip size="sm" variant="soft" color="accent">
                <Chip.Label className="text-[10px] font-bold">Max 100 MB</Chip.Label>
              </Chip>
            </div>
            <AdminTextField
              type="number"
              min="5"
              max="100"
              value={maxFileSizeBytes}
              onChange={(v) => setMaxFileSizeBytes(Number(v) || 0)}
              inputClassName="font-bold tabular-nums"
            />
            <div className="flex flex-wrap gap-1.5">
              {[25, 50, 75, 100].map((mb) => (
                <Button
                  key={mb}
                  size="sm"
                  variant={maxFileSizeBytes === mb ? "primary" : "tertiary"}
                  onPress={() => setMaxFileSizeBytes(mb)}
                  className="h-7 text-[11px] px-2.5"
                >
                  {mb} MB
                </Button>
              ))}
            </div>
            <p className="text-[11px] text-muted leading-relaxed">
              Files larger than 20 MB are automatically chunked and vaulted in Telegram.
            </p>
          </div>
        </Card.Content>
      </Card>
    </div>
  );
}
