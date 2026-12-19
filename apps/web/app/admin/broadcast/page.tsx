"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Megaphone,
  Send,
  MessageSquare,
  Mail,
  CheckCircle2,
  Square,
  Bold,
  Italic,
  Strikethrough,
  Code,
  Clock,
} from "lucide-react";
import { database, ref, onValue } from "@/lib/firebase";
import {
  AdminAlert,
  AdminCheckbox,
  AdminEmptyState,
  AdminPageHeader,
  AdminProgress,
  AdminSearchField,
  AdminTextArea,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
} from "@/components/admin/AdminUI";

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
  const [progress, setProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });
  const [results, setResults] = useState<DeliveryResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cancelRef = useRef<boolean>(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const unsub = onValue(ref(database, "users"), (snap) => {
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

  const toggleUser = (uid: string, checked: boolean) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (checked) next.add(uid);
      else next.delete(uid);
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

  const wrapFormatting = (prefix: string, suffix = prefix) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const selected = message.slice(start, end) || "text";
    setMessage(message.slice(0, start) + prefix + selected + suffix + message.slice(end));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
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
    setMessage(message.slice(0, start) + token + message.slice(end));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 10);
  };

  const handleStartBroadcast = async () => {
    setErrorMsg(null);
    const targets = users.filter((u) => selectedUids.has(u.uid));
    if (targets.length === 0) return setErrorMsg("Select at least one user from the list.");
    if (!message.trim()) return setErrorMsg("Enter a broadcast message.");
    if (!viaWhatsapp && !viaEmail) return setErrorMsg("Enable at least one channel.");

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
        setStatusText(`Sending batch ${b + 1} of ${totalBatches} (${slice.length} users)...`);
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
        if (!res.ok || !data.success) throw new Error(data.error || `Batch ${b + 1} failed`);
        if (Array.isArray(data.results)) setResults((prev) => [...prev, ...data.results]);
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
        setStatusText(`Broadcast finished: ${targets.length} user(s) processed at 10 users / 5s.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Broadcast aborted due to an error.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Broadcast Messaging"
        description="Send WhatsApp and/or Email announcements safely throttled at 10 users per 5 seconds."
        badge={
          <Chip size="sm" variant="soft" color="warning">
            <Clock className="w-3 h-3 mr-1" />
            <Chip.Label className="font-bold text-[10px]">10 users / 5s</Chip.Label>
          </Chip>
        }
      />

      {errorMsg && <AdminAlert status="danger" description={errorMsg} onDismiss={() => setErrorMsg(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Recipient List */}
        <Card variant="default" className="lg:col-span-6 shadow-xs flex flex-col max-h-[600px]">
          <Card.Header className="px-4 sm:px-5 pt-4 pb-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <Card.Title className="text-sm font-bold">
                Recipients ({selectedUids.size} / {users.length})
              </Card.Title>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" isDisabled={isSending} onPress={selectAllFiltered} className="h-7 text-[11px]">
                  Select All
                </Button>
                <Button size="sm" variant="tertiary" isDisabled={isSending} onPress={selectWithWhatsapp} className="h-7 text-[11px]">
                  Has WA
                </Button>
                <Button size="sm" variant="ghost" isDisabled={isSending} onPress={() => setSelectedUids(new Set())} className="h-7 text-[11px]">
                  Clear
                </Button>
              </div>
            </div>
            <AdminSearchField value={search} onChange={setSearch} placeholder="Search name, email, or WhatsApp..." />
          </Card.Header>

          <Separator />

          <Card.Content className="p-2 flex-1 overflow-y-auto flex flex-col gap-1">
            {filteredUsers.length === 0 ? (
              <AdminEmptyState icon={<Megaphone className="w-5 h-5" />} title="No matching users" />
            ) : (
              filteredUsers.map((u) => {
                const checked = selectedUids.has(u.uid);
                return (
                  <Surface
                    key={u.uid}
                    variant={checked ? "secondary" : "transparent"}
                    className="rounded-xl px-3 py-2"
                  >
                    <AdminCheckbox
                      isSelected={checked}
                      isDisabled={isSending}
                      onChange={(val) => toggleUser(u.uid, val)}
                      className="w-full"
                    >
                      <div className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-foreground block truncate">{u.displayName}</span>
                          <span className="text-[11px] text-muted block truncate">{u.email || "No email"}</span>
                        </div>
                        <Chip size="sm" variant="soft" color={u.whatsappNumber ? "success" : "default"} className="shrink-0">
                          <Chip.Label className="font-mono text-[10px]">
                            {u.whatsappNumber ? `+${u.whatsappNumber}` : "No WA"}
                          </Chip.Label>
                        </Chip>
                      </div>
                    </AdminCheckbox>
                  </Surface>
                );
              })
            )}
          </Card.Content>
        </Card>

        {/* Composer */}
        <Card variant="default" className="lg:col-span-6 shadow-xs">
          <Card.Header className="flex flex-row items-center gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
            <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
            <div>
              <Card.Title className="text-sm font-bold">Compose Broadcast</Card.Title>
              <Card.Description className="text-[11px] text-muted">
                WhatsApp formatting &amp; personalization supported
              </Card.Description>
            </div>
          </Card.Header>
          <Separator />
          <Card.Content className="px-4 sm:px-5 py-4 flex flex-col gap-4">
            <AdminTextField
              label="Email Subject"
              value={subject}
              onChange={setSubject}
              isDisabled={isSending}
            />

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">Message Content</span>
                <div className="flex flex-wrap items-center gap-1">
                  <Button isIconOnly size="sm" variant="tertiary" onPress={() => wrapFormatting("*")} aria-label="Bold" className="h-7 w-7">
                    <Bold className="w-3.5 h-3.5" />
                  </Button>
                  <Button isIconOnly size="sm" variant="tertiary" onPress={() => wrapFormatting("_")} aria-label="Italic" className="h-7 w-7">
                    <Italic className="w-3.5 h-3.5" />
                  </Button>
                  <Button isIconOnly size="sm" variant="tertiary" onPress={() => wrapFormatting("~")} aria-label="Strike" className="h-7 w-7">
                    <Strikethrough className="w-3.5 h-3.5" />
                  </Button>
                  <Button isIconOnly size="sm" variant="tertiary" onPress={() => wrapFormatting("```")} aria-label="Mono" className="h-7 w-7">
                    <Code className="w-3.5 h-3.5" />
                  </Button>
                  <Button size="sm" variant="secondary" onPress={() => insertToken("{{customerName}}")} className="h-7 text-[10px] font-mono">
                    + {"{{customerName}}"}
                  </Button>
                </div>
              </div>
              <AdminTextArea
                textareaRef={textareaRef}
                rows={7}
                value={message}
                onChange={setMessage}
                isDisabled={isSending}
                placeholder="Write your broadcast message..."
              />
            </div>

            <Surface variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                Delivery Channels
              </span>
              <div className="flex flex-wrap gap-4">
                <AdminCheckbox isSelected={viaWhatsapp} isDisabled={isSending} onChange={setViaWhatsapp}>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <MessageSquare className="w-3.5 h-3.5 text-accent" />
                    WhatsApp
                  </span>
                </AdminCheckbox>
                <AdminCheckbox isSelected={viaEmail} isDisabled={isSending} onChange={setViaEmail}>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    Email
                  </span>
                </AdminCheckbox>
              </div>
            </Surface>

            {(isSending || statusText) && (
              <Surface variant="secondary" className="rounded-xl p-3.5">
                <AdminProgress
                  label={statusText}
                  value={progress.total > 0 ? (progress.done / progress.total) * 100 : 0}
                  valueLabel={progress.total > 0 ? `${progress.done} / ${progress.total}` : ""}
                />
              </Surface>
            )}

            <div className="flex gap-2">
              <Button
                variant="primary"
                fullWidth
                isPending={isSending}
                isDisabled={selectedUids.size === 0}
                onPress={handleStartBroadcast}
                className="gap-1.5"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isSending ? "Sending Batches..." : `Send to ${selectedUids.size} User(s)`}
                </span>
              </Button>
              {isSending && (
                <Button variant="danger" onPress={() => { cancelRef.current = true; }} className="gap-1.5 shrink-0">
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </Button>
              )}
            </div>
          </Card.Content>
        </Card>
      </div>

      {results.length > 0 && (
        <Card variant="default" className="shadow-xs">
          <Card.Header className="flex flex-row items-center gap-2 px-4 sm:px-5 pt-4 pb-3">
            <CheckCircle2 className="w-4 h-4 text-success" />
            <Card.Title className="text-sm font-bold">Delivery Log ({results.length})</Card.Title>
          </Card.Header>
          <Separator />
          <Card.Content className="p-3 max-h-60 overflow-y-auto flex flex-col gap-1.5">
            {results.map((r, idx) => (
              <Surface key={`${r.uid}_${idx}`} variant="secondary" className="rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">{r.name}</span>
                <div className="flex flex-wrap gap-1.5">
                  {viaWhatsapp && (
                    <Chip size="sm" variant="soft" color={r.whatsappOk ? "success" : "danger"}>
                      <Chip.Label className="font-mono text-[10px]">
                        WA: {r.whatsappOk ? "Sent" : r.whatsappError || "Failed"}
                      </Chip.Label>
                    </Chip>
                  )}
                  {viaEmail && (
                    <Chip size="sm" variant="soft" color={r.emailOk ? "success" : "danger"}>
                      <Chip.Label className="font-mono text-[10px]">
                        Email: {r.emailOk ? "Sent" : "Failed"}
                      </Chip.Label>
                    </Chip>
                  )}
                </div>
              </Surface>
            ))}
          </Card.Content>
        </Card>
      )}
    </div>
  );
}
