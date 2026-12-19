"use client";

import React, { useEffect, useState } from "react";
import {
  Trash2,
  AlertCircle,
  Clock,
  Wrench,
  PowerOff,
  RotateCw,
  Eye,
  Check,
  Radio,
} from "lucide-react";
import { ref, onValue, set, get, database } from "@/lib/firebase";
import { MachineOverlay, MachineRecord, OverlayType } from "@printmart/shared";
import {
  AdminAlert,
  AdminPageHeader,
  AdminSelect,
  AdminTextArea,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
} from "@/components/admin/AdminUI";

interface ActiveOverlayItem {
  scopeKey: string;
  scopeLabel: string;
  overlay: MachineOverlay;
}

const OVERLAY_TYPES = [
  { id: "MAINTENANCE", label: "Under Maintenance (Technician Servicing)" },
  { id: "SERVICE_DISABLED", label: "Service Temporarily Disabled (Admin Paused)" },
  { id: "PAPER_OUT", label: "Paper Tray Reload Required" },
  { id: "NETWORK_MAINTENANCE", label: "Network Maintenance (Offline)" },
  { id: "CUSTOM", label: "Custom Service Notice" },
];

export default function AdminOverlaysPage() {
  const [machines, setMachines] = useState<MachineRecord[]>([]);
  const [targetScope, setTargetScope] = useState<string>("global");
  const [overlayActive, setOverlayActive] = useState<boolean>(true);
  const [overlayType, setOverlayType] = useState<OverlayType>("MAINTENANCE");
  const [title, setTitle] = useState<string>("Kiosk Under Maintenance");
  const [message, setMessage] = useState<string>(
    "This self-service terminal is undergoing routine service. Please visit another campus kiosk."
  );
  const [countdownMinutes, setCountdownMinutes] = useState<string>("15");
  const [saving, setSaving] = useState<boolean>(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeOverlaysList, setActiveOverlaysList] = useState<ActiveOverlayItem[]>([]);

  useEffect(() => {
    const unsub = onValue(ref(database, "machines"), (snap) => {
      setMachines(snap.exists() ? Object.values(snap.val()) : []);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onValue(ref(database, "overlays"), (snap) => {
      const activeList: ActiveOverlayItem[] = [];
      if (snap.exists()) {
        const val = snap.val();
        if (val.global?.active) {
          activeList.push({
            scopeKey: "global",
            scopeLabel: "All Kiosks (Global Fleet)",
            overlay: val.global,
          });
        }
        if (val.machines && typeof val.machines === "object") {
          for (const [mId, mOverlay] of Object.entries(val.machines)) {
            const ov = mOverlay as MachineOverlay;
            if (ov?.active) {
              const matched = machines.find((m) => m.machineId === mId);
              activeList.push({
                scopeKey: mId,
                scopeLabel: matched ? `${matched.name} (${mId})` : `Kiosk (${mId})`,
                overlay: ov,
              });
            }
          }
        }
      }
      setActiveOverlaysList(activeList);
    });
    return () => unsub();
  }, [machines]);

  useEffect(() => {
    const currentPath = targetScope === "global" ? "overlays/global" : `overlays/machines/${targetScope}`;
    const unsub = onValue(ref(database, currentPath), (snap) => {
      if (snap.exists()) {
        const val = snap.val() as MachineOverlay;
        setOverlayActive(val.active ?? true);
        setOverlayType(val.type || "MAINTENANCE");
        setTitle(val.title || "Kiosk Under Maintenance");
        setMessage(val.message || "");
        setCountdownMinutes(String(val.countdownSeconds ? Math.round(val.countdownSeconds / 60) : 15));
      } else {
        setOverlayActive(true);
        setOverlayType("MAINTENANCE");
        setTitle("Kiosk Under Maintenance");
        setMessage("This self-service terminal is undergoing routine service. Please visit another campus kiosk.");
        setCountdownMinutes("15");
      }
    });
    return () => unsub();
  }, [targetScope]);

  const countdownNum = parseInt(countdownMinutes, 10) || 0;

  const handleApplyOverlay = async (activate: boolean = overlayActive) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: MachineOverlay = {
        active: activate,
        type: overlayType,
        title: title.trim() || "Kiosk Under Maintenance",
        message: message.trim(),
        countdownSeconds: countdownNum > 0 ? countdownNum * 60 : null,
        updatedAt: Date.now(),
      };
      const targetPath = targetScope === "global" ? "overlays/global" : `overlays/machines/${targetScope}`;
      await set(ref(database, targetPath), payload);
      setOverlayActive(activate);
      setSuccessMsg(
        activate
          ? `Overlay activated on ${targetScope === "global" ? "All Kiosks" : targetScope}!`
          : `Overlay removed from ${targetScope === "global" ? "All Kiosks" : targetScope}!`
      );
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save overlay");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSpecificOverlay = async (scopeKey: string) => {
    try {
      const targetPath = scopeKey === "global" ? "overlays/global" : `overlays/machines/${scopeKey}`;
      await set(ref(database, targetPath), { active: false, updatedAt: Date.now() });
      setSuccessMsg(`Overlay removed from ${scopeKey === "global" ? "All Kiosks" : scopeKey}!`);
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to remove overlay");
    }
  };

  const handleRemoveAllOverlays = async () => {
    if (!confirm("Remove ALL active overlays across every kiosk?")) return;
    setSaving(true);
    try {
      await set(ref(database, "overlays/global"), { active: false, updatedAt: Date.now() });
      const snap = await get(ref(database, "overlays/machines"));
      if (snap.exists()) {
        for (const mId of Object.keys(snap.val())) {
          await set(ref(database, `overlays/machines/${mId}/active`), false);
          await set(ref(database, `overlays/machines/${mId}/updatedAt`), Date.now());
        }
      }
      setOverlayActive(false);
      setSuccessMsg("All overlays removed fleet-wide! Kiosks restored to OTP screen.");
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Error clearing overlays");
    } finally {
      setSaving(false);
    }
  };

  const scopeOptions = [
    { id: "global", label: "All Kiosks (Global Fleet)" },
    ...machines.map((m) => ({ id: m.machineId, label: `${m.name} (${m.machineId})` })),
  ];

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Remote Kiosk Overlays"
        description="Display full-screen service alerts, countdown timers, or maintenance screens on kiosks in realtime."
        actions={
          activeOverlaysList.length > 0 ? (
            <Button variant="danger" size="sm" isPending={saving} onPress={handleRemoveAllOverlays} className="gap-1.5">
              <Trash2 className="w-4 h-4" />
              <span>Clear All ({activeOverlaysList.length})</span>
            </Button>
          ) : undefined
        }
      />

      {successMsg && <AdminAlert status="success" description={successMsg} onDismiss={() => setSuccessMsg(null)} />}
      {errorMsg && <AdminAlert status="danger" description={errorMsg} onDismiss={() => setErrorMsg(null)} />}

      {/* Live Active Overlays */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-muted animate-pulse" />
            <Card.Title className="text-sm font-bold">Fleet Status &amp; Live Overlays</Card.Title>
          </div>
          <Chip size="sm" variant="soft" color={activeOverlaysList.length === 0 ? "success" : "warning"}>
            <Chip.Label className="text-[10px] font-bold">
              {activeOverlaysList.length === 0
                ? "All Operational"
                : `${activeOverlaysList.length} Active`}
            </Chip.Label>
          </Chip>
        </Card.Header>
        <Card.Content className="px-4 sm:px-5 pb-4">
          {activeOverlaysList.length === 0 ? (
            <p className="text-xs text-muted">
              No kiosk is currently displaying an overlay. All kiosks are showing normal OTP screens.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeOverlaysList.map((item) => (
                <Surface
                  key={item.scopeKey}
                  variant="secondary"
                  className="rounded-xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-foreground truncate">{item.scopeLabel}</span>
                      <Chip size="sm" variant="soft" color="warning">
                        <Chip.Label className="text-[10px] font-bold">
                          {item.overlay.type || "MAINTENANCE"}
                        </Chip.Label>
                      </Chip>
                    </div>
                    <p className="text-[11px] font-semibold text-muted truncate">{item.overlay.title}</p>
                    {item.overlay.countdownSeconds && (
                      <span className="text-[10px] text-warning inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />~{Math.round(item.overlay.countdownSeconds / 60)} min countdown
                      </span>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="danger-soft"
                    onPress={() => handleRemoveSpecificOverlay(item.scopeKey)}
                    className="gap-1 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </Button>
                </Surface>
              ))}
            </div>
          )}
        </Card.Content>
      </Card>

      {/* Form + Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        <Card variant="default" className="lg:col-span-7 shadow-xs">
          <Card.Header className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3">
            <Card.Title className="text-sm sm:text-base font-bold">Configure Kiosk Overlay</Card.Title>
            <Card.Description className="text-xs text-muted">
              Pushes immediately to the target kiosk or entire fleet.
            </Card.Description>
          </Card.Header>
          <Separator />
          <Card.Content className="px-4 sm:px-6 py-5 flex flex-col gap-4">
            <AdminSelect
              label="Target Kiosk Scope"
              value={targetScope}
              onChange={setTargetScope}
              options={scopeOptions}
            />
            <AdminSelect
              label="Overlay Alert Type"
              value={overlayType}
              onChange={(v) => setOverlayType(v as OverlayType)}
              options={OVERLAY_TYPES}
            />
            <AdminTextField
              label="Overlay Title"
              value={title}
              onChange={setTitle}
              placeholder="e.g. Kiosk Under Maintenance"
            />
            <AdminTextArea
              label="Message Details"
              rows={3}
              value={message}
              onChange={setMessage}
              placeholder="Explain why the kiosk is paused..."
            />
            <div className="max-w-xs">
              <AdminTextField
                label="Return Countdown (Minutes)"
                type="number"
                min={0}
                max={180}
                value={countdownMinutes}
                onChange={setCountdownMinutes}
                description={countdownNum > 0 ? `~${countdownNum} minutes countdown` : "No countdown timer"}
              />
            </div>

            <Separator />

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <Button
                variant="danger-soft"
                size="sm"
                isPending={saving}
                onPress={() => handleApplyOverlay(false)}
                className="gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Deactivate Overlay</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                isPending={saving}
                onPress={() => handleApplyOverlay(true)}
                className="gap-1.5"
              >
                {saving ? <RotateCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>Dispatch to {targetScope === "global" ? "All Kiosks" : "Selected"}</span>
              </Button>
            </div>
          </Card.Content>
        </Card>

        {/* Live Preview */}
        <Card variant="default" className="lg:col-span-5 shadow-xs">
          <Card.Header className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-muted" />
              <Card.Title className="text-sm font-bold">Live Kiosk Preview</Card.Title>
            </div>
            <Card.Description className="text-xs text-muted">
              Real-time simulation of the kiosk terminal display
            </Card.Description>
          </Card.Header>
          <Card.Content className="px-4 sm:px-6 pb-5 flex flex-col gap-4">
            <div className="w-full bg-gradient-to-b from-[#fcd462] via-[#fae07c] to-[#f3f4f7] rounded-2xl p-4 relative overflow-hidden flex flex-col items-center justify-center min-h-[320px]">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-neutral-950 text-white px-3 py-0.5 rounded-b-lg flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-neutral-700" />
                <span className="text-[9px] font-semibold text-neutral-200 truncate max-w-[160px]">
                  {targetScope === "global" ? "All Kiosks" : targetScope}
                </span>
                <div className="w-1 h-1 rounded-full bg-amber-400 animate-pulse" />
              </div>

              <Card variant="default" className="w-full max-w-[260px] shadow-md mt-4">
                <Card.Content className="p-5 text-center flex flex-col items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-700 flex items-center justify-center">
                    {overlayType === "SERVICE_DISABLED" ? (
                      <PowerOff className="w-5 h-5" />
                    ) : overlayType === "PAPER_OUT" ? (
                      <AlertCircle className="w-5 h-5 text-danger" />
                    ) : (
                      <Wrench className="w-5 h-5" />
                    )}
                  </div>
                  <Chip size="sm" variant="soft" color="warning">
                    <Chip.Label className="text-[9px] font-bold uppercase">{overlayType}</Chip.Label>
                  </Chip>
                  <h4 className="font-bold text-sm text-foreground leading-tight">
                    {title || "Kiosk Under Maintenance"}
                  </h4>
                  <p className="text-[11px] text-muted line-clamp-3 leading-relaxed">
                    {message || "Routine maintenance in progress..."}
                  </p>
                  {countdownNum > 0 && (
                    <Chip size="sm" variant="soft" color="default">
                      <Clock className="w-3 h-3 mr-1" />
                      <Chip.Label className="text-[10px]">~{countdownNum} min</Chip.Label>
                    </Chip>
                  )}
                </Card.Content>
              </Card>
            </div>

            <Surface variant="secondary" className="rounded-xl p-3 text-[11px] text-muted">
              <strong className="text-foreground">Fast Recovery:</strong> Clicking{" "}
              <strong>Deactivate Overlay</strong> immediately returns the target kiosk to the OTP keypad.
            </Surface>
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}
