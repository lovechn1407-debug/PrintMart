"use client";

import React, { useEffect, useState } from "react";
import { Eye, RefreshCw, FileSpreadsheet } from "lucide-react";
import { ref, onValue, update, database } from "@/lib/firebase";
import { formatRupees, PrintJob } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminSearchField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
  Table,
  Tabs,
} from "@/components/admin/AdminUI";

export default function AdminJobsPage() {
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedJob, setSelectedJob] = useState<PrintJob | null>(null);

  useEffect(() => {
    const unsub = onValue(ref(database, "printJobs"), (snap) => {
      if (snap.exists()) {
        const all = Object.values(snap.val()) as PrintJob[];
        setJobs(all.sort((a, b) => b.createdAt - a.createdAt));
      } else {
        setJobs([]);
      }
    });
    return () => unsub();
  }, []);

  const filteredJobs = jobs.filter((j) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      (j.jobId || "").toLowerCase().includes(q) ||
      (j.documentName || "").toLowerCase().includes(q) ||
      (j.machineId || "").toLowerCase().includes(q) ||
      (j.orderId || "").toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (statusFilter === "ALL") return true;
    if (statusFilter === "COMPLETED") return j.printing?.status === "COMPLETED";
    if (statusFilter === "PRINTING") return j.printing?.status === "PRINTING";
    if (statusFilter === "FAILED")
      return j.preparation?.status === "PRELOAD_FAILED" || j.printing?.status === "FAILED";
    return true;
  });

  const retryPreload = async (jobId: string) => {
    await update(ref(database, `printJobs/${jobId}/preparation`), {
      status: "PRELOAD_QUEUED",
      preloadStartedAt: Date.now(),
      errorMessage: null,
    });
  };

  const preloadColor = (s?: string) =>
    s === "READY" ? "success" : s === "PRELOAD_FAILED" ? "danger" : "warning";

  const printColor = (s?: string) =>
    s === "COMPLETED" ? "success" : s === "PRINTING" ? "accent" : s === "FAILED" ? "danger" : "default";

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Print Jobs Fleet Tracker"
        description="Monitor background document preloads, hardware spooler status, and OTP verification records."
        badge={
          <Chip size="sm" variant="soft" color="default">
            <Chip.Label className="font-bold tabular-nums">{jobs.length} Total</Chip.Label>
          </Chip>
        }
      />

      {/* Search & Filter Tabs */}
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <AdminSearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search Job ID, Order ID, document, or machine..."
          className="md:max-w-md"
        />

        <Tabs
          selectedKey={statusFilter}
          onSelectionChange={(k: any) => setStatusFilter(String(k))}
          className="w-full md:w-auto"
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="Filter print jobs">
              <Tabs.Tab id="ALL">
                All Jobs
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="COMPLETED">
                Completed
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="PRINTING">
                Printing
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="FAILED">
                Failed
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </div>

      {/* Data View */}
      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-0">
          {filteredJobs.length === 0 ? (
            <AdminEmptyState
              icon={<FileSpreadsheet className="w-6 h-6" />}
              title="No matching print jobs"
              description="Try changing your search query or status filter."
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <AdminDataTable
                  ariaLabel="Print jobs list"
                  columns={[
                    { key: "job", label: "Job ID & Time" },
                    { key: "doc", label: "Document & Order" },
                    { key: "machine", label: "Machine" },
                    { key: "qty", label: "Qty" },
                    { key: "amount", label: "Amount" },
                    { key: "preload", label: "Preload Status" },
                    { key: "print", label: "Print Status" },
                    { key: "audit", label: "Audit", className: "text-right" },
                  ]}
                >
                  {filteredJobs.map((job) => (
                    <Table.Row key={job.jobId} id={job.jobId}>
                      <Table.Cell>
                        <div className="flex flex-col">
                          <span className="font-mono font-bold text-xs text-foreground">{job.jobId}</span>
                          <span className="text-[11px] text-muted">
                            {job.createdAt ? new Date(job.createdAt).toLocaleTimeString() : "—"}
                          </span>
                        </div>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-col max-w-[240px]">
                          <span className="font-semibold text-xs text-foreground truncate">{job.documentName}</span>
                          <span className="text-[11px] text-muted font-mono truncate">{job.orderId}</span>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="font-mono text-xs text-muted">{job.machineId}</Table.Cell>
                      <Table.Cell className="text-xs font-semibold tabular-nums">
                        {job.configuration?.totalPagesToPrint || 1}p × {job.configuration?.copies || 1}c
                      </Table.Cell>
                      <Table.Cell className="text-xs font-bold tabular-nums">
                        {formatRupees(job.pricing?.finalPayablePaise || 0)}
                      </Table.Cell>
                      <Table.Cell>
                        <Chip size="sm" variant="soft" color={preloadColor(job.preparation?.status)}>
                          <Chip.Label className="text-[10px] font-bold">
                            {job.preparation?.status || "CREATED"}
                          </Chip.Label>
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        <Chip size="sm" variant="soft" color={printColor(job.printing?.status)}>
                          <Chip.Label className="text-[10px] font-bold">
                            {job.printing?.status || "QUEUED"}
                          </Chip.Label>
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            aria-label="Inspect job"
                            onPress={() => setSelectedJob(job)}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                          {job.preparation?.status === "PRELOAD_FAILED" && (
                            <Button
                              isIconOnly
                              size="sm"
                              variant="secondary"
                              aria-label="Retry preload"
                              onPress={() => retryPreload(job.jobId)}
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-warning" />
                            </Button>
                          )}
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </AdminDataTable>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden flex flex-col gap-2.5 p-3">
                {filteredJobs.map((job) => (
                  <Surface key={job.jobId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">{job.documentName}</p>
                        <p className="text-[11px] font-mono text-muted">{job.jobId}</p>
                      </div>
                      <span className="text-sm font-extrabold text-foreground tabular-nums shrink-0">
                        {formatRupees(job.pricing?.finalPayablePaise || 0)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                      <span className="font-mono">{job.machineId}</span>
                      <span>{job.configuration?.totalPagesToPrint || 1}p × {job.configuration?.copies || 1}c</span>
                      <span>{job.createdAt ? new Date(job.createdAt).toLocaleTimeString() : "—"}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Chip size="sm" variant="soft" color={preloadColor(job.preparation?.status)}>
                          <Chip.Label className="text-[10px] font-bold">
                            {job.preparation?.status || "CREATED"}
                          </Chip.Label>
                        </Chip>
                        <Chip size="sm" variant="soft" color={printColor(job.printing?.status)}>
                          <Chip.Label className="text-[10px] font-bold">
                            {job.printing?.status || "QUEUED"}
                          </Chip.Label>
                        </Chip>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {job.preparation?.status === "PRELOAD_FAILED" && (
                          <Button size="sm" variant="secondary" onPress={() => retryPreload(job.jobId)} className="gap-1">
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry</span>
                          </Button>
                        )}
                        <Button size="sm" variant="tertiary" onPress={() => setSelectedJob(job)}>
                          Audit
                        </Button>
                      </div>
                    </div>
                  </Surface>
                ))}
              </div>
            </>
          )}
        </Card.Content>
      </Card>

      {/* Audit Modal */}
      <AdminModal
        isOpen={Boolean(selectedJob)}
        onOpenChange={(open) => {
          if (!open) setSelectedJob(null);
        }}
        title="Print Job Audit Record"
        subtitle={selectedJob ? <span className="font-mono">{selectedJob.jobId}</span> : undefined}
        size="md"
        footer={
          <Button variant="primary" size="sm" onPress={() => setSelectedJob(null)}>
            Close Audit View
          </Button>
        }
      >
        {selectedJob && (
          <Surface variant="secondary" className="rounded-xl p-4 flex flex-col gap-3 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-muted">Document Name</span>
              <span className="font-bold text-foreground text-right truncate">{selectedJob.documentName}</span>
            </div>
            <Separator />
            <div className="flex justify-between gap-3">
              <span className="text-muted">Order ID</span>
              <span className="font-mono font-bold text-foreground">{selectedJob.orderId}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Target Kiosk</span>
              <span className="font-mono font-bold text-foreground">{selectedJob.machineId}</span>
            </div>
            <div className="flex justify-between gap-3 items-center">
              <span className="text-muted">OTP Consumed</span>
              <Chip size="sm" variant="soft" color={selectedJob.otpConsumed ? "success" : "warning"}>
                <Chip.Label className="text-[10px] font-bold">
                  {selectedJob.otpConsumed ? "YES (Dispensed)" : "NO (Awaiting)"}
                </Chip.Label>
              </Chip>
            </div>
            <div className="flex justify-between gap-3 items-center">
              <span className="text-muted">Payment Status</span>
              <Chip size="sm" variant="soft" color="success">
                <Chip.Label className="text-[10px] font-bold">
                  {selectedJob.payment?.status || "PAID"}
                </Chip.Label>
              </Chip>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Total Payable</span>
              <span className="font-extrabold text-foreground tabular-nums">
                {formatRupees(selectedJob.pricing?.finalPayablePaise || 0)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Spooler Job ID</span>
              <span className="font-mono text-foreground">
                {selectedJob.printing?.spoolerJobId || "Not Spooled Yet"}
              </span>
            </div>
          </Surface>
        )}
      </AdminModal>
    </div>
  );
}
