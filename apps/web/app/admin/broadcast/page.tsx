"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Megaphone,
  Search,
  Send,
  MessageSquare,
  Mail,
  CheckCircle2,
  AlertCircle,
  Square,
  Bold,
  Italic,
  Strikethrough,
  Code,
  Clock,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";

interface BroadcastUser {
  uid: string;
  displayName: string;
  email: string;
  whatsappNumber?: string;
}

interface DeliveryResult {
  uid: string;
  name: string;
  whatsappOk: boolean;
  emailOk: boolean;
  whatsappError?: string;
}

const BATCH_SIZE = 10;
const BATCH_DELAY_MS = 5000;

export default function AdminBroadcastPage() {
  const [users, setUsers] = useState<BroadcastUser[]>([]);
  const [search, setSearch] = useState<string>("");
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());

  const [subject, setSubject] = useState<string>("PrintMart Campus Update");
  const [message, setMessage] = useState<string>(
    "Hi *{{customerName}}*,\n\nImportant update from *PrintMart*: "
  );
  const [viaWhatsapp, setViaWhatsapp] = useState<boolean>(true);
  const [viaEmail, setViaEmail] = useState<boolean>(false);

  const [isSending, setIsSending] = useState<boolean>(false);
  const [statusText, setStatusText] = useState<string>("");
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [results, setResults] = useState<DeliveryResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cancelRef = useRef<boolean>(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const usersRef = ref(database, "users");
    const unsub = onValue(usersRef, (snap) => {
      if (snap.exists()) {
        const list = Object.entries(snap.val()).map(([uid, val]: [string, any]) => ({
          uid: val.uid || uid,
          displayName: val.displayName || "Customer",
          email: val.email || "",
          whatsappNumber: val.whatsappNumber || "",
        }));
        setUsers(list);
      } else {
        setUsers([]);
      }
    });
    return () => unsub();
  }, []);

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.whatsappNumber || "").toLowerCase().includes(q)
    );
  });

  const toggleUser = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      filteredUsers.forEach((u) => next.add(u.uid));
      return next;
    });
  };

  const selectWithWhatsapp = () => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      filteredUsers.forEach((u) => {
        if (u.whatsappNumber) next.add(u.uid);
      });
      return next;
    });
  };

  const clearSelection = () => setSelectedUids(new Set());

  const wrapFormatting = (prefix: string, suffix = prefix) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const selected = message.slice(start, end) || "text";
    const next =
      message.slice(0, start) + prefix + selected + suffix + message.slice(end);
    setMessage(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length
      );
    }, 10);
  };

  const insertToken = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setMessage((prev) => prev + token);
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const next = message.slice(0, start) + token + message.slice(end);
    setMessage(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 10);
  };

  const handleStartBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const targets = users.filter((u) => selectedUids.has(u.uid));
    if (targets.length === 0) {
      setErrorMsg("Select at least one user from the list.");
      return;
    }
    if (!message.trim()) {
      setErrorMsg("Enter a broadcast message.");
      return;
    }
    if (!viaWhatsapp && !viaEmail) {
      setErrorMsg("Enable at least one channel (WhatsApp or Email).");
      return;
    }

    cancelRef.current = false;
    setIsSending(true);
    setResults([]);
    setProgress({ done: 0, total: targets.length });

    const totalBatches = Math.ceil(targets.length / BATCH_SIZE);

    try {
      for (let b = 0; b < totalBatches; b++) {
        if (cancelRef.current) {
          setStatusText("Broadcast stopped by admin.");
          break;
        }

        const slice = targets.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
        setStatusText(
          `Sending batch ${b + 1} of ${totalBatches} (${slice.length} users)...`
        );

        const res = await fetch("/api/admin/broadcast", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipients: slice.map((u) => ({
              uid: u.uid,
              name: u.displayName,
              email: u.email,
              whatsappNumber: u.whatsappNumber,
            })),
            subject,
            message,
            viaWhatsapp,
            viaEmail,
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          throw new Error(data.error || `Batch ${b + 1} failed`);
        }

        if (Array.isArray(data.results)) {
          setResults((prev) => [...prev, ...data.results]);
        }

        const completedCount = Math.min(targets.length, (b + 1) * BATCH_SIZE);
        setProgress({ done: completedCount, total: targets.length });

        if (b < totalBatches - 1 && !cancelRef.current) {
          for (let sec = 5; sec > 0; sec--) {
            if (cancelRef.current) break;
            setStatusText(
              `Batch ${b + 1}/${totalBatches} complete (${completedCount}/${targets.length}). Next batch in ${sec}s...`
            );
            await new Promise((r) => setTimeout(r, 1000));
          }
        }
      }

      if (!cancelRef.current) {
        setStatusText(
          `Broadcast finished: ${targets.length} user(s) processed at 10 users / 5s.`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Broadcast aborted due to an error.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-6xl font-sans">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
            Broadcast Messaging
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Select users and send announcements via WhatsApp and/or Email, throttled safely to 10 users per 5 seconds.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold self-start sm:self-auto">
          <Clock className="w-3.5 h-3.5" />
          <span>Throttle: 10 users / 5 seconds</span>
        </span>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: User Selection List */}
        <div className="lg:col-span-6 bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs flex flex-col gap-3 max-h-[620px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-neutral-900">
              Select Users ({selectedUids.size} / {users.length} selected)
            </h2>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={selectAllFiltered}
                disabled={isSending}
                className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[11px] font-bold cursor-pointer border-0"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={selectWithWhatsapp}
                disabled={isSending}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0c831f] text-[11px] font-bold cursor-pointer border-0"
              >
                Has WhatsApp
              </button>
              <button
                type="button"
                onClick={clearSelection}
                disabled={isSending}
                className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-600 text-[11px] font-bold cursor-pointer border-0"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or WhatsApp number..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
            />
          </div>

          <div className="overflow-y-auto divide-y divide-neutral-100 border border-neutral-100 rounded-xl flex-1">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-400">
                No matching users found.
              </div>
            ) : (
              filteredUsers.map((u) => {
                const checked = selectedUids.has(u.uid);
                return (
                  <label
                    key={u.uid}
                    className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-neutral-50 transition-colors ${
                      checked ? "bg-emerald-50/40" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isSending}
                      onChange={() => toggleUser(u.uid)}
                      className="w-4 h-4 accent-[#0c831f] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold text-neutral-900 block truncate">
                        {u.displayName}
                      </span>
                      <span className="text-[11px] text-neutral-500 block truncate">
                        {u.email || "No email"}
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        u.whatsappNumber
                          ? "bg-emerald-50 text-[#0c831f]"
                          : "bg-neutral-100 text-neutral-400"
                      }`}
                    >
                      {u.whatsappNumber ? `+${u.whatsappNumber}` : "No WA"}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Composer & Throttle Controls */}
        <form
          onSubmit={handleStartBroadcast}
          className="lg:col-span-6 bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs flex flex-col gap-4"
        >
          <div className="flex items-center gap-2.5 pb-2 border-b border-neutral-100">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0c831f] flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Compose Broadcast Message
              </h2>
              <p className="text-[11px] text-neutral-500">
                Supports WhatsApp formatting and personalization variables
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-neutral-700 block">
              Email Subject (used if Email channel is checked)
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={isSending}
              className="w-full h-9 px-3 text-xs bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-neutral-700">
                Message Content
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => wrapFormatting("*")}
                  className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer border-0"
                  title="Bold (*text*)"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapFormatting("_")}
                  className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer border-0"
                  title="Italic (_text_)"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapFormatting("~")}
                  className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer border-0"
                  title="Strikethrough (~text~)"
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => wrapFormatting("```")}
                  className="p-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-neutral-700 cursor-pointer border-0"
                  title="Monospace (```text```)"
                >
                  <Code className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertToken("{{customerName}}")}
                  className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0c831f] text-[10px] font-mono font-bold cursor-pointer border-0"
                >
                  + {"{{customerName}}"}
                </button>
              </div>
            </div>

            <textarea
              ref={textareaRef}
              rows={7}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={isSending}
              placeholder="Write your broadcast message..."
              className="w-full p-3 text-xs bg-neutral-50 rounded-xl border border-neutral-200 focus:border-[#0c831f] focus:bg-white outline-none resize-y font-sans leading-relaxed"
            />
          </div>

          {/* Delivery Channel Checkboxes */}
          <div className="bg-neutral-50 p-3.5 rounded-xl space-y-2 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">
              Delivery Channels
            </span>
            <div className="flex flex-wrap gap-5">
              <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viaWhatsapp}
                  disabled={isSending}
                  onChange={(e) => setViaWhatsapp(e.target.checked)}
                  className="w-4 h-4 accent-[#0c831f]"
                />
                <MessageSquare className="w-3.5 h-3.5 text-[#0c831f]" />
                <span>WhatsApp (via Render Gateway)</span>
              </label>

              <label className="inline-flex items-center gap-2 font-semibold text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viaEmail}
                  disabled={isSending}
                  onChange={(e) => setViaEmail(e.target.checked)}
                  className="w-4 h-4 accent-[#0c831f]"
                />
                <Mail className="w-3.5 h-3.5 text-blue-600" />
                <span>Email</span>
              </label>
            </div>
          </div>

          {/* Live Batch Progress */}
          {(isSending || statusText) && (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                <span>{statusText}</span>
                {progress.total > 0 && (
                  <span>
                    {progress.done} / {progress.total}
                  </span>
                )}
              </div>
              {progress.total > 0 && (
                <div className="w-full h-2 bg-emerald-200/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0c831f] transition-all duration-300"
                    style={{
                      width: `${Math.round((progress.done / progress.total) * 100)}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isSending || selectedUids.size === 0}
              className="flex-1 h-10 bg-[#0c831f] hover:bg-[#0a6e1a] text-white font-bold text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isSending
                  ? "Sending Batches (10 / 5s)..."
                  : `Send Broadcast to ${selectedUids.size} User(s)`}
              </span>
            </button>

            {isSending && (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="px-4 h-10 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Delivery Log */}
      {results.length > 0 && (
        <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#0c831f]" />
            <h3 className="text-sm font-bold text-neutral-900">
              Broadcast Delivery Log ({results.length})
            </h3>
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 text-xs">
            {results.map((r, idx) => (
              <div
                key={`${r.uid}_${idx}`}
                className="py-2 flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-neutral-900">{r.name}</span>
                <div className="flex items-center gap-2 text-[11px] font-mono">
                  {viaWhatsapp && (
                    <span
                      className={`px-2 py-0.5 rounded ${
                        r.whatsappOk
                          ? "bg-emerald-50 text-[#0c831f]"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      WA: {r.whatsappOk ? "Sent" : r.whatsappError || "Failed"}
                    </span>
                  )}
                  {viaEmail && (
                    <span
                      className={`px-2 py-0.5 rounded ${
                        r.emailOk
                          ? "bg-emerald-50 text-[#0c831f]"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      Email: {r.emailOk ? "Sent" : "Skipped/Failed"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
