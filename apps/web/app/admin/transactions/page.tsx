"use client";

import React, { useEffect, useState } from "react";
import { Coins, Copy, Check, CreditCard, Receipt } from "lucide-react";
import { ref, onValue, database } from "@/lib/firebase";
import { formatRupees, PrintJob } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminPageHeader,
  AdminSearchField,
  AdminStatCard,
  Button,
  Card,
  Chip,
  Surface,
  Table,
} from "@/components/admin/AdminUI";

export default function AdminTransactionsPage() {
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onValue(ref(database, "printJobs"), (snap) => {
      if (snap.exists()) {
        const all = Object.values(snap.val()) as PrintJob[];
        setJobs(
          all
            .filter((j) => j.payment?.status === "PAID")
            .sort((a, b) => b.createdAt - a.createdAt)
        );
      } else {
        setJobs([]);
      }
    });
    return () => unsub();
  }, []);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filtered = jobs.filter((j) => {
    const q = searchQuery.toLowerCase();
    return (
      (j.orderId || "").toLowerCase().includes(q) ||
      (j.payment?.cfPaymentId || "").toLowerCase().includes(q) ||
      (j.userId || "").toLowerCase().includes(q) ||
      (j.machineId || "").toLowerCase().includes(q)
    );
  });

  const totalSettled = jobs.reduce((sum, j) => sum + (j.pricing?.finalPayablePaise || 0), 0);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Transactions & Settlements"
        description="Verified gateway payment records, order references, and automated Cashfree settlement logs."
        badge={
          <Chip size="sm" variant="soft" color="success">
            <Chip.Label className="font-bold tabular-nums">{jobs.length} Verified</Chip.Label>
          </Chip>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <AdminStatCard
          label="Total Settled Volume"
          value={formatRupees(totalSettled)}
          tone="accent"
          icon={<Coins className="w-5 h-5" />}
        />
        <AdminStatCard
          label="Settlement Gateway"
          value="Cashfree PG v2"
          tone="default"
          icon={<CreditCard className="w-5 h-5" />}
          meta={
            <Chip size="sm" variant="soft" color="success">
              <Chip.Label className="text-[10px] font-bold">Active / Verified</Chip.Label>
            </Chip>
          }
        />
      </div>

      <AdminSearchField
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search by Order ID, Cashfree Payment ID, or User UID..."
      />

      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-0">
          {filtered.length === 0 ? (
            <AdminEmptyState
              icon={<Receipt className="w-6 h-6" />}
              title="No payment records found"
              description="Verified Cashfree transactions matching your query will appear here."
            />
          ) : (
            <>
              <div className="hidden md:block">
                <AdminDataTable
                  ariaLabel="Verified transactions"
                  columns={[
                    { key: "order", label: "Order ID & Date" },
                    { key: "ref", label: "Payment Reference" },
                    { key: "uid", label: "Customer UID" },
                    { key: "job", label: "Job ID" },
                    { key: "amount", label: "Amount" },
                    { key: "status", label: "Status", className: "text-right" },
                  ]}
                >
                  {filtered.map((j) => {
                    const payId = j.payment?.cfPaymentId || "DEMO_SANDBOX";
                    return (
                      <Table.Row key={j.orderId} id={j.orderId}>
                        <Table.Cell>
                          <div className="flex flex-col">
                            <span className="font-mono font-bold text-xs text-foreground">{j.orderId}</span>
                            <span className="text-[11px] text-muted">
                              {j.createdAt ? new Date(j.createdAt).toLocaleString() : "—"}
                            </span>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center gap-1.5">
                            <Chip size="sm" variant="soft" color="default">
                              <Chip.Label className="font-mono text-[11px]">{payId}</Chip.Label>
                            </Chip>
                            <Button
                              isIconOnly
                              size="sm"
                              variant="ghost"
                              aria-label="Copy payment reference"
                              onPress={() => handleCopy(payId)}
                            >
                              {copiedId === payId ? (
                                <Check className="w-3.5 h-3.5 text-success" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-muted" />
                              )}
                            </Button>
                          </div>
                        </Table.Cell>
                        <Table.Cell className="font-mono text-[11px] text-muted max-w-[160px] truncate">
                          {j.userId}
                        </Table.Cell>
                        <Table.Cell className="font-mono text-xs text-foreground">
                          {j.jobId}
                        </Table.Cell>
                        <Table.Cell className="font-extrabold text-xs sm:text-sm tabular-nums">
                          {formatRupees(j.pricing?.finalPayablePaise || 0)}
                        </Table.Cell>
                        <Table.Cell className="text-right">
                          <Chip size="sm" variant="soft" color="success">
                            <Chip.Label className="text-[10px] font-bold">Verified Paid</Chip.Label>
                          </Chip>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </AdminDataTable>
              </div>

              <div className="md:hidden flex flex-col gap-2.5 p-3">
                {filtered.map((j) => {
                  const payId = j.payment?.cfPaymentId || "DEMO_SANDBOX";
                  return (
                    <Surface key={j.orderId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-xs text-foreground truncate">{j.orderId}</p>
                          <p className="text-[11px] text-muted">
                            {j.createdAt ? new Date(j.createdAt).toLocaleString() : "—"}
                          </p>
                        </div>
                        <span className="text-sm font-extrabold text-foreground tabular-nums shrink-0">
                          {formatRupees(j.pricing?.finalPayablePaise || 0)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <Chip size="sm" variant="soft" color="default">
                            <Chip.Label className="font-mono text-[10px] truncate max-w-[140px]">{payId}</Chip.Label>
                          </Chip>
                          <Button isIconOnly size="sm" variant="ghost" aria-label="Copy ID" onPress={() => handleCopy(payId)}>
                            {copiedId === payId ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                          </Button>
                        </div>
                        <Chip size="sm" variant="soft" color="success">
                          <Chip.Label className="text-[10px] font-bold">Paid</Chip.Label>
                        </Chip>
                      </div>
                      <p className="text-[10px] font-mono text-muted truncate">Job: {j.jobId} • UID: {j.userId}</p>
                    </Surface>
                  );
                })}
              </div>
            </>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}
