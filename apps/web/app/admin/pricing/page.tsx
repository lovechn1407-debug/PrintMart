"use client";

import React, { useEffect, useState } from "react";
import { Coins, Save, Sparkles, FileText } from "lucide-react";
import { ref, onValue, set, database } from "@/lib/firebase";
import { DEFAULT_GLOBAL_PRICING, GlobalPricing } from "@printmart/shared";
import {
  AdminAlert,
  AdminPageHeader,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
} from "@/components/admin/AdminUI";

const PRESETS = [
  { title: "Standard Campus", subtitle: "Default", bw: "1.50", col: "5.00" },
  { title: "Subsidized Student", subtitle: "Budget", bw: "1.00", col: "3.00" },
  { title: "Express / Commercial", subtitle: "Premium", bw: "2.00", col: "6.00" },
];

export default function AdminPricingPage() {
  const [pricing, setPricing] = useState<GlobalPricing>(DEFAULT_GLOBAL_PRICING);
  const [bwRupees, setBwRupees] = useState<string>("1.50");
  const [colorRupees, setColorRupees] = useState<string>("5.00");
  const [serviceChargeRupees, setServiceChargeRupees] = useState<string>("0.00");
  const [saving, setSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onValue(ref(database, "pricing/global"), (snapshot) => {
      if (snapshot.exists()) {
        const val = snapshot.val() as GlobalPricing;
        setPricing(val);
        setBwRupees((val.bwPerSidePaise / 100).toFixed(2));
        setColorRupees((val.colorPerSidePaise / 100).toFixed(2));
        setServiceChargeRupees(((val.serviceChargePaise || 0) / 100).toFixed(2));
      }
    });
    return () => unsub();
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      setSavedSuccess(false);
      setErrorMsg(null);
      const updatedPricing: GlobalPricing = {
        bwPerSidePaise: Math.round(parseFloat(bwRupees || "0") * 100),
        colorPerSidePaise: Math.round(parseFloat(colorRupees || "0") * 100),
        paperSizeMultipliers: pricing.paperSizeMultipliers || { A4: 1.0, Letter: 1.0, A3: 2.0 },
        serviceChargePaise: Math.round(parseFloat(serviceChargeRupees || "0") * 100),
      };
      await set(ref(database, "pricing/global"), updatedPricing);
      setPricing(updatedPricing);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save pricing rates");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6 max-w-4xl">
      <AdminPageHeader
        title="Pricing & Currency Rates"
        description="Configure global per-page print rates. All transactions calculate strictly in integer paise."
        actions={
          <Button variant="primary" size="sm" isPending={saving} onPress={handleSave} className="gap-1.5">
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving..." : "Save Pricing Rates"}</span>
          </Button>
        }
      />

      {savedSuccess && (
        <AdminAlert
          status="success"
          title="Global Pricing Updated"
          description="New per-page rates are saved and broadcast live to all kiosks."
          onDismiss={() => setSavedSuccess(false)}
        />
      )}

      {errorMsg && (
        <AdminAlert
          status="danger"
          title="Save Error"
          description={errorMsg}
          onDismiss={() => setErrorMsg(null)}
        />
      )}

      {/* Presets */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="px-4 sm:px-6 pt-4 sm:pt-5 pb-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-warning" />
            <Card.Title className="text-sm sm:text-base font-bold">Campus Pricing Presets</Card.Title>
          </div>
          <Card.Description className="text-xs text-muted">
            Tap a preset to populate standard rates quickly.
          </Card.Description>
        </Card.Header>
        <Card.Content className="px-4 sm:px-6 pb-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {PRESETS.map((p) => {
            const active = bwRupees === p.bw && colorRupees === p.col;
            return (
              <Button
                key={p.title}
                variant={active ? "primary" : "secondary"}
                className="h-auto py-3 px-4 flex-col items-start text-left gap-1"
                onPress={() => {
                  setBwRupees(p.bw);
                  setColorRupees(p.col);
                }}
              >
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="text-xs font-bold">{p.title}</span>
                  <Chip size="sm" variant="soft" color={active ? "default" : "accent"}>
                    <Chip.Label className="text-[10px]">{p.subtitle}</Chip.Label>
                  </Chip>
                </div>
                <span className={`text-[11px] ${active ? "text-white/90" : "text-muted"}`}>
                  ₹{p.bw} B&amp;W • ₹{p.col} Color
                </span>
              </Button>
            );
          })}
        </Card.Content>
      </Card>

      {/* Base Rates */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center gap-3 px-4 sm:px-6 pt-4 sm:pt-5 pb-3">
          <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <Card.Title className="text-sm sm:text-base font-bold">Base Rates Per Printed Side</Card.Title>
            <Card.Description className="text-xs text-muted">
              Unit pricing charged per sheet side at any terminal
            </Card.Description>
          </div>
        </Card.Header>
        <Separator />
        <Card.Content className="px-4 sm:px-6 py-5 flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <AdminTextField
              label="Black & White Rate (₹ / side)"
              type="number"
              step="0.25"
              min="0.25"
              prefix="₹"
              value={bwRupees}
              onChange={setBwRupees}
              description={`Calculated strictly as ${Math.round(parseFloat(bwRupees || "0") * 100)} paise`}
              inputClassName="font-bold tabular-nums"
            />
            <AdminTextField
              label="Full Color Rate (₹ / side)"
              type="number"
              step="0.50"
              min="0.50"
              prefix="₹"
              value={colorRupees}
              onChange={setColorRupees}
              description={`Calculated strictly as ${Math.round(parseFloat(colorRupees || "0") * 100)} paise`}
              inputClassName="font-bold tabular-nums"
            />
          </div>

          <Separator />

          <div className="max-w-sm">
            <AdminTextField
              label="Platform / Service Fee (₹)"
              type="number"
              step="0.50"
              min="0"
              prefix="₹"
              value={serviceChargeRupees}
              onChange={setServiceChargeRupees}
              description="Optional fixed convenience fee per checkout. Set 0.00 for none."
              inputClassName="font-bold tabular-nums"
            />
          </div>
        </Card.Content>
      </Card>

      {/* Multipliers */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="px-4 sm:px-6 pt-4 sm:pt-5 pb-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-foreground" />
            <Card.Title className="text-sm sm:text-base font-bold">Paper Size Multipliers</Card.Title>
          </div>
        </Card.Header>
        <Card.Content className="px-4 sm:px-6 pb-5 grid grid-cols-3 gap-3">
          {[
            { label: "Standard A4", value: "1.0×" },
            { label: "Letter", value: "1.0×" },
            { label: "Large A3", value: "2.0×" },
          ].map((item) => (
            <Surface key={item.label} variant="secondary" className="rounded-xl p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted block">
                {item.label}
              </span>
              <span className="text-base font-black text-foreground mt-0.5 block">{item.value}</span>
            </Surface>
          ))}
        </Card.Content>
      </Card>
    </div>
  );
}
