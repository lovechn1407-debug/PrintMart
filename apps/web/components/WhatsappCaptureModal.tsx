"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { MessageSquare, CheckCircle2, Phone, X } from "lucide-react";
import { useAuth } from "@/lib/authContext";
import { database, ref, update } from "@/lib/firebase";

function normalizeWhatsappInput(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 11) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export function WhatsappCaptureModal() {
  const pathname = usePathname();
  const { user, profile, loading, updateProfileState } = useAuth();

  const [phoneInput, setPhoneInput] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<boolean>(false);
  const [dismissedForSession, setDismissedForSession] = useState<boolean>(false);

  const isExcludedRoute =
    pathname?.startsWith("/kiosk") || pathname?.startsWith("/admin");

  const shouldPrompt =
    !loading &&
    Boolean(user) &&
    Boolean(profile) &&
    !profile?.whatsappNumber &&
    !isExcludedRoute &&
    !dismissedForSession;

  useEffect(() => {
    if (shouldPrompt) {
      setError(null);
    }
  }, [shouldPrompt]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const normalized = normalizeWhatsappInput(phoneInput);
    if (!normalized || normalized.length < 10 || normalized.length > 15) {
      setError("Please enter a valid 10-digit WhatsApp mobile number.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await update(ref(database, `users/${user.uid}`), {
        whatsappNumber: normalized,
      });
      updateProfileState({ whatsappNumber: normalized });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err: any) {
      setError(err?.message || "Failed to save WhatsApp number. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!shouldPrompt && !savedToast) return null;

  if (savedToast) {
    return (
      <div className="fixed bottom-5 right-5 z-[160] bg-neutral-950 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in fade-in slide-in-from-bottom-3">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>WhatsApp number saved for print alerts & refunds!</span>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[150] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150 font-sans">
      <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border-0 space-y-4 animate-in zoom-in-95 duration-150 relative">
        <button
          type="button"
          onClick={() => setDismissedForSession(true)}
          aria-label="Remind me later"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors cursor-pointer border-0"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#0c831f] flex items-center justify-center mx-auto">
          <MessageSquare className="w-6 h-6" />
        </div>

        <div className="text-center space-y-1">
          <h3 className="font-bold text-base sm:text-lg text-neutral-900">
            Add Your WhatsApp Number
          </h3>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Get instant print issue notifications, error alerts, and automatic 7-hour refund updates directly on WhatsApp.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-neutral-700 uppercase tracking-wider block">
              WhatsApp Mobile Number
            </label>
            <div className="flex items-center bg-neutral-100 rounded-xl px-3 h-11 focus-within:ring-2 focus-within:ring-[#0c831f] focus-within:bg-white transition-all">
              <Phone className="w-4 h-4 text-neutral-400 shrink-0 mr-2" />
              <span className="text-xs font-bold text-neutral-500 mr-1.5 select-none">+91</span>
              <input
                type="tel"
                inputMode="numeric"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value.replace(/[^\d+\-\s]/g, ""));
                  setError(null);
                }}
                placeholder="9876543210"
                autoFocus
                className="w-full bg-transparent text-sm font-semibold text-neutral-900 outline-none border-0"
              />
            </div>
            {error && (
              <p className="text-[11px] font-semibold text-rose-600 pt-0.5">{error}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition-all cursor-pointer border-0 disabled:opacity-50"
          >
            {saving ? "Saving Number..." : "Save WhatsApp Number"}
          </button>

          <button
            type="button"
            onClick={() => setDismissedForSession(true)}
            className="w-full py-1.5 text-xs font-medium text-neutral-400 hover:text-neutral-600 transition-colors cursor-pointer border-0 bg-transparent"
          >
            Skip for now
          </button>
        </form>
      </div>
    </div>
  );
}
