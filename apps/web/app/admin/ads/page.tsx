"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  Film,
  Images,
  UploadCloud,
  CheckCircle2,
  Trash2,
  RotateCw,
  Sparkles,
  ExternalLink,
  QrCode,
  Zap,
  Smartphone,
  Coins,
  Bell,
  AlertCircle,
  Info,
  Wrench,
} from "lucide-react";
import { database, ref, onValue, set } from "@/lib/firebase";
import { MachineRecord, DEFAULT_GLOBAL_PRICING, GlobalPricing } from "@printmart/shared";
import {
  AdminAlert,
  AdminPageHeader,
  AdminRadioOption,
  AdminSelect,
  AdminSwitch,
  AdminTextArea,
  AdminTextField,
  Button,
  Card,
  Chip,
  RadioGroup,
  Separator,
  Surface,
  Tabs,
} from "@/components/admin/AdminUI";

interface AdSettings {
  enabled: boolean;
  mode: "video" | "slides" | "banner" | "vending-qr";
  aspectRatio?: "9:16" | "9:14" | "16:9" | "3:4" | "4:3" | "custom";
  customAspectRatio?: string;
  videoUrl?: string;
  slides?: string[];
  slideDuration?: number;
  title?: string;
  subtitle?: string;
  targetUrl?: string;
  updatedAt?: number;
}

export interface KioskPopupSettings {
  enabled: boolean;
  targetArea: "otp" | "ad" | "both";
  icon: "alert" | "info" | "check" | "bell" | "sparkles" | "wrench";
  title: string;
  description: string;
  buttonText: string;
  buttonEnabled?: boolean;
  updatedAt: number;
}

const POPUP_ICONS = [
  { id: "alert", label: "Alert", icon: AlertCircle },
  { id: "info", label: "Info", icon: Info },
  { id: "check", label: "Success", icon: CheckCircle2 },
  { id: "bell", label: "Notice", icon: Bell },
  { id: "sparkles", label: "Promo", icon: Sparkles },
  { id: "wrench", label: "Maintenance", icon: Wrench },
] as const;

export default function AdminAdsPage() {
  const [machines, setMachines] = useState<MachineRecord[]>([]);
  const [selectedScope, setSelectedScope] = useState<string>("global");

  const [enabled, setEnabled] = useState<boolean>(true);
  const [mode, setMode] = useState<"video" | "slides" | "banner" | "vending-qr">("vending-qr");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "9:14" | "16:9" | "3:4" | "4:3" | "custom">("16:9");
  const [customAspectRatio, setCustomAspectRatio] = useState<string>("16:9");
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [slides, setSlides] = useState<string[]>([]);
  const [slideDuration, setSlideDuration] = useState<string>("5");
  const [title, setTitle] = useState<string>("Print from Your Phone in 30 Seconds");
  const [subtitle, setSubtitle] = useState<string>(
    "Scan the QR code with your camera, upload your document, and enter the OTP on this screen to dispense."
  );
  const [targetUrl, setTargetUrl] = useState<string>("https://itsprintmart.vercel.app");

  const [popupEnabled, setPopupEnabled] = useState<boolean>(false);
  const [popupTargetArea, setPopupTargetArea] = useState<"otp" | "ad" | "both">("otp");
  const [popupIcon, setPopupIcon] = useState<"alert" | "info" | "check" | "bell" | "sparkles" | "wrench">("alert");
  const [popupTitle, setPopupTitle] = useState<string>("Notice");
  const [popupDescription, setPopupDescription] = useState<string>("Please note this announcement on the kiosk.");
  const [popupButtonText, setPopupButtonText] = useState<string>("Okay, Got It");
  const [popupButtonEnabled, setPopupButtonEnabled] = useState<boolean>(true);
  const [popupSaving, setPopupSaving] = useState<boolean>(false);
  const [globalPricing, setGlobalPricing] = useState<GlobalPricing>(DEFAULT_GLOBAL_PRICING);

  const [uploading, setUploading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slideInput, setSlideInput] = useState<string>("");
  const videoInputRef = useRef<HTMLInputElement>(null);
  const slideFileInputRef = useRef<HTMLInputElement>(null);

  const adminQrPreview = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(
    targetUrl.trim() || "https://itsprintmart.vercel.app"
  )}`;

  useEffect(() => {
    const unsub = onValue(ref(database, "pricing/global"), (snap) => {
      if (snap.exists()) setGlobalPricing(snap.val() as GlobalPricing);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onValue(ref(database, "machines"), (snap) => {
      if (snap.exists()) setMachines(Object.values(snap.val()));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const adPath = selectedScope === "global" ? "systemSettings/kioskAds" : `machines/${selectedScope}/adConfig`;
    const unsub = onValue(ref(database, adPath), (snap) => {
      if (snap.exists()) {
        const val = snap.val() as AdSettings;
        setEnabled(val.enabled ?? true);
        setMode(val.mode || "vending-qr");
        setAspectRatio(val.aspectRatio || "16:9");
        setCustomAspectRatio(val.customAspectRatio || "16:9");
        setVideoUrl(val.videoUrl || "");
        setSlides(val.slides || []);
        setSlideDuration(String(val.slideDuration || 5));
        setTitle(val.title || "Print from Your Phone in 30 Seconds");
        setSubtitle(
          val.subtitle ||
            "Scan the QR code with your camera, upload your document, and enter the OTP on this screen to dispense."
        );
        setTargetUrl(val.targetUrl || "https://itsprintmart.vercel.app");
      } else {
        setEnabled(false);
        setVideoUrl("");
        setSlides([]);
        setTargetUrl("https://itsprintmart.vercel.app");
      }
    });
    return () => unsub();
  }, [selectedScope]);

  useEffect(() => {
    const popupPath =
      selectedScope === "global" ? "systemSettings/kioskNoticePopup" : `machines/${selectedScope}/noticePopup`;
    const unsub = onValue(ref(database, popupPath), (snap) => {
      if (snap.exists()) {
        const val = snap.val() as KioskPopupSettings;
        setPopupEnabled(val.enabled ?? false);
        setPopupTargetArea(val.targetArea || "otp");
        setPopupIcon(val.icon || "alert");
        setPopupTitle(val.title || "Notice");
        setPopupDescription(val.description || "");
        setPopupButtonText(val.buttonText || "Okay, Got It");
        setPopupButtonEnabled(val.buttonEnabled !== false);
      } else {
        setPopupEnabled(false);
        setPopupTargetArea("otp");
        setPopupIcon("alert");
        setPopupTitle("Notice");
        setPopupDescription("");
        setPopupButtonText("Okay, Got It");
        setPopupButtonEnabled(true);
      }
    });
    return () => unsub();
  }, [selectedScope]);

  const handleSavePopup = async (enableState: boolean = popupEnabled) => {
    setPopupSaving(true);
    setErrorMsg(null);
    try {
      const popupPath =
        selectedScope === "global" ? "systemSettings/kioskNoticePopup" : `machines/${selectedScope}/noticePopup`;
      await set(ref(database, popupPath), {
        enabled: enableState,
        targetArea: popupTargetArea,
        icon: popupIcon,
        title: popupTitle.trim() || "Notice",
        description: popupDescription.trim(),
        buttonText: popupButtonText.trim() || "Okay, Got It",
        buttonEnabled: popupButtonEnabled,
        updatedAt: Date.now(),
      } satisfies KioskPopupSettings);
      setPopupEnabled(enableState);
      setSuccessMsg(
        enableState
          ? `Notice popup published to ${selectedScope === "global" ? "All Kiosks" : selectedScope}!`
          : `Notice popup dismissed from ${selectedScope === "global" ? "All Kiosks" : selectedScope}!`
      );
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update popup");
    } finally {
      setPopupSaving(false);
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", e.target.files[0]);
      fd.append("ownerUid", "admin_ads");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error("Video upload failed");
      const data = await res.json();
      setVideoUrl(data.document.previewUrl || `/api/document/preview?documentId=${data.document.documentId}`);
      setMode("video");
      setSuccessMsg("Video uploaded successfully!");
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to upload video");
    } finally {
      setUploading(false);
    }
  };

  const handleSlideImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", e.target.files[0]);
      fd.append("ownerUid", "admin_ads");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) throw new Error("Slide upload failed");
      const data = await res.json();
      const url = data.document.previewUrl || `/api/document/preview?documentId=${data.document.documentId}`;
      setSlides((prev) => [...prev, url]);
      setMode("slides");
      setSuccessMsg("Slide added successfully!");
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to upload slide image");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const adPath = selectedScope === "global" ? "systemSettings/kioskAds" : `machines/${selectedScope}/adConfig`;
      await set(ref(database, adPath), {
        enabled,
        mode,
        aspectRatio,
        customAspectRatio: customAspectRatio.trim(),
        videoUrl: videoUrl.trim(),
        slides,
        slideDuration: Number(slideDuration) || 5,
        title: title.trim(),
        subtitle: subtitle.trim(),
        targetUrl: targetUrl.trim(),
        updatedAt: Date.now(),
      } satisfies AdSettings);
      setSuccessMsg(`Ad settings updated for ${selectedScope === "global" ? "All Kiosks" : selectedScope}!`);
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const scopeOptions = [
    { id: "global", label: "Global (All Campus Kiosks)" },
    ...machines.map((m) => ({ id: m.machineId, label: `${m.name || m.machineId} (${m.machineId})` })),
  ];

  const ActivePopupIcon = POPUP_ICONS.find((i) => i.id === popupIcon)?.icon || AlertCircle;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Kiosk Ads & Media"
        description="Configure promotional videos, image slides, vending QR screens, and instant kiosk notice popups."
        actions={
          <>
            <Link href="/kiosk" target="_blank" rel="noopener noreferrer">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <span>Preview Kiosk</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </Link>
            <Button variant="primary" size="sm" isPending={saving} onPress={handleSaveSettings} className="gap-1.5">
              {saving ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Save &amp; Publish</span>
            </Button>
          </>
        }
      />

      {successMsg && <AdminAlert status="success" description={successMsg} onDismiss={() => setSuccessMsg(null)} />}
      {errorMsg && <AdminAlert status="danger" description={errorMsg} onDismiss={() => setErrorMsg(null)} />}

      {/* Target Scope & Master Toggle */}
      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <AdminSelect
            label="Target Kiosk Terminal"
            value={selectedScope}
            onChange={setSelectedScope}
            options={scopeOptions}
          />
          <Surface variant="secondary" className="rounded-xl p-3.5">
            <AdminSwitch
              isSelected={enabled}
              onChange={setEnabled}
              description={enabled ? "Active: displays ad area on right side." : "Disabled: centers OTP keypad."}
            >
              Enable Kiosk Ad Area
            </AdminSwitch>
          </Surface>
        </Card.Content>
      </Card>

      {/* Ad Format & Media */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
          <Card.Title className="text-sm sm:text-base font-bold">Ad Format &amp; Media</Card.Title>
          <Card.Description className="text-xs text-muted">
            Select what media renders on the right-hand screen of the kiosk.
          </Card.Description>
        </Card.Header>
        <Card.Content className="px-4 sm:px-5 pb-5 flex flex-col gap-5">
          <Tabs selectedKey={mode} onSelectionChange={(k: any) => setMode(String(k) as any)}>
            <Tabs.ListContainer>
              <Tabs.List aria-label="Ad format tabs">
                <Tabs.Tab id="vending-qr" className="gap-1.5"><QrCode className="w-3.5 h-3.5" /><span>Vending QR</span><Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="video" className="gap-1.5"><Film className="w-3.5 h-3.5" /><span>Video Ad</span><Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="slides" className="gap-1.5"><Images className="w-3.5 h-3.5" /><span>Slides</span><Tabs.Indicator /></Tabs.Tab>
                <Tabs.Tab id="banner" className="gap-1.5"><Sparkles className="w-3.5 h-3.5" /><span>Banner</span><Tabs.Indicator /></Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>

          {/* Aspect Ratio */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">Ad Area Aspect Ratio</span>
              <Chip size="sm" variant="soft" color="accent">
                <Chip.Label className="font-mono text-[11px] font-bold">
                  {aspectRatio === "custom" ? customAspectRatio : aspectRatio}
                </Chip.Label>
              </Chip>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["9:16", "9:14", "16:9", "3:4", "4:3", "custom"] as const).map((ratio) => (
                <Button
                  key={ratio}
                  size="sm"
                  variant={aspectRatio === ratio ? "primary" : "tertiary"}
                  onPress={() => setAspectRatio(ratio)}
                >
                  {ratio}
                </Button>
              ))}
            </div>
            {aspectRatio === "custom" && (
              <div className="max-w-xs pt-1">
                <AdminTextField
                  value={customAspectRatio}
                  onChange={setCustomAspectRatio}
                  placeholder="e.g. 1:1, 21:9, 1080/1920"
                />
              </div>
            )}
          </div>

          <Separator />

          {/* Mode: Vending QR */}
          {mode === "vending-qr" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                <div className="flex-1">
                  <AdminTextField
                    label="Website Homescreen URL (QR Destination)"
                    value={targetUrl}
                    onChange={setTargetUrl}
                    placeholder="https://itsprintmart.vercel.app"
                  />
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onPress={() => setTargetUrl("https://itsprintmart.vercel.app")}>
                    Default Vercel
                  </Button>
                  <Link href="/admin/pricing">
                    <Button variant="tertiary" size="sm" className="gap-1.5">
                      <Coins className="w-3.5 h-3.5" />
                      <span>Edit Rates</span>
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <Surface variant="secondary" className="rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-muted block">B&amp;W</span>
                  <span className="text-base sm:text-lg font-black tabular-nums">
                    ₹{((globalPricing.bwPerSidePaise ?? 150) / 100).toFixed(2)}
                  </span>
                </Surface>
                <Surface variant="secondary" className="rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-accent block">Color</span>
                  <span className="text-base sm:text-lg font-black text-accent tabular-nums">
                    ₹{((globalPricing.colorPerSidePaise ?? 500) / 100).toFixed(2)}
                  </span>
                </Surface>
                <Surface variant="secondary" className="rounded-xl p-3">
                  <span className="text-[10px] font-bold uppercase text-muted block">Fee</span>
                  <span className="text-base sm:text-lg font-black tabular-nums">
                    ₹{((globalPricing.serviceChargePaise || 0) / 100).toFixed(2)}
                  </span>
                </Surface>
              </div>

              <Surface variant="secondary" className="rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#fbf9f3]">
                <div className="space-y-1.5 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Live QR Ad Preview</span>
                  </div>
                  <h3 className="text-base font-bold text-foreground">{title || "Print from Your Phone"}</h3>
                  <p className="text-xs text-muted max-w-sm">{subtitle}</p>
                </div>
                <Surface variant="default" className="p-3 rounded-xl shadow-xs flex flex-col items-center gap-1 shrink-0">
                  <img src={adminQrPreview} alt="QR Preview" className="w-24 h-24 object-contain" />
                  <span className="text-[10px] font-semibold text-accent inline-flex items-center gap-1">
                    <Smartphone className="w-3 h-3" />
                    Scan to Print
                  </span>
                </Surface>
              </Surface>
            </div>
          )}

          {/* Mode: Video */}
          {mode === "video" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                <div className="flex-1">
                  <AdminTextField
                    label="Video URL or File Upload"
                    value={videoUrl}
                    onChange={setVideoUrl}
                    placeholder="https://example.com/promo.mp4 or /api/document/preview?..."
                  />
                </div>
                <input ref={videoInputRef} type="file" accept="video/mp4,video/webm" onChange={handleVideoUpload} className="hidden" />
                <Button variant="primary" size="sm" isPending={uploading} onPress={() => videoInputRef.current?.click()} className="gap-1.5 shrink-0">
                  <UploadCloud className="w-4 h-4" />
                  <span>Upload MP4</span>
                </Button>
              </div>
              {videoUrl && (
                <div className="w-full max-w-md aspect-video rounded-2xl overflow-hidden bg-black">
                  <video src={videoUrl} autoPlay loop muted playsInline className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          )}

          {/* Mode: Slides */}
          {mode === "slides" && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                <div className="flex-1">
                  <AdminTextField
                    label="Add Slide Image URL"
                    value={slideInput}
                    onChange={setSlideInput}
                    placeholder="https://example.com/slide1.png"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onPress={() => {
                      if (!slideInput.trim()) return;
                      setSlides((prev) => [...prev, slideInput.trim()]);
                      setSlideInput("");
                    }}
                  >
                    Add URL
                  </Button>
                  <input ref={slideFileInputRef} type="file" accept="image/*" onChange={handleSlideImageUpload} className="hidden" />
                  <Button variant="primary" size="sm" isPending={uploading} onPress={() => slideFileInputRef.current?.click()} className="gap-1.5">
                    <UploadCloud className="w-4 h-4" />
                    <span>Upload</span>
                  </Button>
                </div>
              </div>

              <div className="max-w-xs">
                <AdminTextField
                  label="Slide Rotation Speed (Seconds)"
                  type="number"
                  min={2}
                  max={30}
                  value={slideDuration}
                  onChange={setSlideDuration}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {slides.map((url, i) => (
                  <div key={i} className="relative rounded-xl overflow-hidden aspect-video bg-surface-secondary group">
                    <img src={url} alt={`Slide ${i + 1}`} className="w-full h-full object-cover" />
                    <Button
                      isIconOnly
                      size="sm"
                      variant="danger"
                      aria-label="Remove slide"
                      onPress={() => setSlides((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-1.5 right-1.5 h-7 w-7"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Headline & Subtitle */}
          <Separator />
          <div className="flex flex-col gap-3">
            <AdminTextField label="Promotional Headline" value={title} onChange={setTitle} />
            <AdminTextArea label="Promotional Subtitle" rows={2} value={subtitle} onChange={setSubtitle} />
          </div>
        </Card.Content>
      </Card>

      {/* Notice Popup Controller */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-neutral-900 text-amber-300 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <Card.Title className="text-sm sm:text-base font-bold">Live Kiosk Notice Popup</Card.Title>
              <Card.Description className="text-xs text-muted">
                Broadcast an instant popup over OTP keypad, Ad area, or both.
              </Card.Description>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Chip size="sm" variant="soft" color={popupEnabled ? "success" : "default"}>
              <Chip.Label className="text-[10px] font-bold">
                {popupEnabled ? "Popup Active" : "Popup Off"}
              </Chip.Label>
            </Chip>
            <Button
              size="sm"
              variant={popupEnabled ? "danger-soft" : "primary"}
              isPending={popupSaving}
              onPress={() => handleSavePopup(!popupEnabled)}
            >
              {popupEnabled ? "Disable" : "Enable"}
            </Button>
          </div>
        </Card.Header>
        <Separator />
        <Card.Content className="px-4 sm:px-5 py-5 flex flex-col gap-5">
          {/* Target Area */}
          <RadioGroup
            value={popupTargetArea}
            onChange={(v: string) => setPopupTargetArea(v as any)}
            className="flex flex-col gap-2"
          >
            <span className="text-xs font-semibold text-foreground">Target Area to Blur &amp; Cover</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { v: "otp", label: "OTP Area Only", desc: "Covers left keypad panel" },
                { v: "ad", label: "Ad Area Only", desc: "Covers right media panel" },
                { v: "both", label: "Both Areas", desc: "Full kiosk card overlay" },
              ].map((opt) => (
                <Surface
                  key={opt.v}
                  variant={popupTargetArea === opt.v ? "tertiary" : "secondary"}
                  className="rounded-xl p-3"
                >
                  <AdminRadioOption value={opt.v} description={opt.desc}>
                    {opt.label}
                  </AdminRadioOption>
                </Surface>
              ))}
            </div>
          </RadioGroup>

          {/* Icon Selector */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">Popup Icon</span>
            <div className="flex flex-wrap gap-1.5">
              {POPUP_ICONS.map((item) => {
                const Icon = item.icon;
                return (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={popupIcon === item.id ? "primary" : "tertiary"}
                    onPress={() => setPopupIcon(item.id)}
                    className="gap-1.5"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </Button>
                );
              })}
            </div>
          </div>

          <Surface variant="secondary" className="rounded-xl p-3.5">
            <AdminSwitch
              isSelected={popupButtonEnabled}
              onChange={setPopupButtonEnabled}
              description={popupButtonEnabled ? "Users can tap to dismiss." : "Sticky notice with no dismiss button."}
            >
              Show Dismiss Button
            </AdminSwitch>
          </Surface>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <AdminTextField label="Popup Title" value={popupTitle} onChange={setPopupTitle} />
            <AdminTextField
              label="Button Text"
              value={popupButtonText}
              onChange={setPopupButtonText}
              isDisabled={!popupButtonEnabled}
            />
          </div>

          <AdminTextArea
            label="Popup Message"
            rows={2}
            value={popupDescription}
            onChange={setPopupDescription}
            placeholder="e.g. Paper tray is being restocked. Dispensing will resume shortly."
          />

          {/* Live Visual Simulation */}
          <Surface variant="secondary" className="rounded-2xl p-4 flex items-center justify-center">
            <div className="w-full max-w-lg bg-surface rounded-xl shadow-sm overflow-hidden flex relative h-44">
              <div className="w-2/5 p-3 flex flex-col justify-between items-center relative">
                <span className="text-[10px] font-bold text-muted uppercase">OTP Area</span>
                <div className="w-16 h-6 bg-surface-tertiary rounded" />
                <div className="w-20 h-12 bg-neutral-900 rounded" />
                {popupTargetArea === "otp" && (
                  <div className="absolute inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-2 z-10">
                    <Card className="w-full max-w-[130px] shadow-md">
                      <Card.Content className="p-2.5 text-center items-center flex flex-col gap-1">
                        <ActivePopupIcon className="w-4 h-4 text-accent" />
                        <span className="text-[9px] font-bold truncate w-full">{popupTitle}</span>
                        {popupButtonEnabled && (
                          <Chip size="sm" variant="primary" color="default">
                            <Chip.Label className="text-[8px]">{popupButtonText}</Chip.Label>
                          </Chip>
                        )}
                      </Card.Content>
                    </Card>
                  </div>
                )}
              </div>

              <div className="w-3/5 p-3 flex flex-col justify-center items-center relative bg-[#fbf9f3]">
                <span className="text-[10px] font-bold text-muted uppercase">Ad Area</span>
                {popupTargetArea === "ad" && (
                  <div className="absolute inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-2 z-10">
                    <Card className="w-full max-w-[155px] shadow-md">
                      <Card.Content className="p-2.5 text-center items-center flex flex-col gap-1">
                        <ActivePopupIcon className="w-4 h-4 text-accent" />
                        <span className="text-[10px] font-bold truncate w-full">{popupTitle}</span>
                        <span className="text-[8px] text-muted line-clamp-2">{popupDescription}</span>
                        {popupButtonEnabled && (
                          <Chip size="sm" variant="primary" color="default">
                            <Chip.Label className="text-[8px]">{popupButtonText}</Chip.Label>
                          </Chip>
                        )}
                      </Card.Content>
                    </Card>
                  </div>
                )}
              </div>

              {popupTargetArea === "both" && (
                <div className="absolute inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 z-20">
                  <Card className="w-full max-w-[210px] shadow-lg">
                    <Card.Content className="p-3.5 text-center items-center flex flex-col gap-1.5">
                      <ActivePopupIcon className="w-5 h-5 text-accent" />
                      <span className="text-xs font-bold">{popupTitle}</span>
                      <span className="text-[9px] text-muted line-clamp-2">{popupDescription}</span>
                      {popupButtonEnabled && (
                        <Chip size="sm" variant="primary" color="default">
                          <Chip.Label className="text-[9px]">{popupButtonText}</Chip.Label>
                        </Chip>
                      )}
                    </Card.Content>
                  </Card>
                </div>
              )}
            </div>
          </Surface>

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="tertiary" size="sm" isDisabled={popupSaving || !popupEnabled} onPress={() => handleSavePopup(false)}>
              Dismiss Popup
            </Button>
            <Button variant="primary" size="sm" isPending={popupSaving} onPress={() => handleSavePopup(true)} className="gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Publish Popup</span>
            </Button>
          </div>
        </Card.Content>
      </Card>
    </div>
  );
}
