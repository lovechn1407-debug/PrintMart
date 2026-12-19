"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Printer,
  Coins,
  FileSpreadsheet,
  CheckCircle2,
  ArrowUpRight,
  Plus,
  MonitorPlay,
  Copy,
  Check,
} from "lucide-react";
import { ref, onValue, database } from "@/lib/firebase";
import { formatRupees, PrintJob } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminPageHeader,
  AdminStatCard,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
  Table,
} from "@/components/admin/AdminUI";

export default function AdminDashboardPage() {
  const [machines, setMachines] = useState<any[]>([]);
  const [printerStatuses, setPrinterStatuses] = useState<Record<string, any>>({});
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const unsubMachines = onValue(ref(database, "machines"), (snap) => {
      if (snap.exists()) {
        const list = Object.entries(snap.val()).map(([key, val]: [string, any]) => ({
          ...val,
          machineId: val.machineId || key,
        }));
        setMachines(list);
      } else {
        setMachines([]);
      }
    });

    const unsubPrinter = onValue(ref(database, "machinePrinterStatus"), (snap) => {
      if (snap.exists()) setPrinterStatuses(snap.val());
    });

    const unsubJobs = onValue(ref(database, "printJobs"), (snap) => {
      if (snap.exists()) {
        const allJobs = Object.values(snap.val()) as PrintJob[];
        setJobs(allJobs.sort((a, b) => b.createdAt - a.createdAt));
      } else {
        setJobs([]);
      }
    });

    return () => {
      unsubMachines();
      unsubPrinter();
      unsubJobs();
    };
  }, []);

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const onlineMachines = machines.filter((m) => m.status === "ONLINE").length;
  const offlineMachines = machines.filter(
    (m) => m.status === "OFFLINE" || m.status === "DISABLED"
  ).length;
  const totalRevenuePaise = jobs.reduce(
    (sum, j) => (j.payment?.status === "PAID" ? sum + (j.pricing?.finalPayablePaise || 0) : sum),
    0
  );
  const totalPagesPrinted = jobs.reduce(
    (sum, j) => (j.printing?.status === "COMPLETED" ? sum + (j.printing.printedPages || 0) : sum),
    0
  );
  const completedJobs = jobs.filter((j) => j.printing?.status === "COMPLETED").length;
  const activePrintingJobs = jobs.filter((j) => j.printing?.status === "PRINTING").length;

  const preloadChipColor = (status?: string) => {
    if (status === "READY") return "success";
    if (status === "PRELOAD_FAILED") return "danger";
    return "warning";
  };

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="Fleet Operations"
        description="Realtime monitoring of campus kiosks, print spoolers, and settled revenue."
        actions={
          <>
            <Link href="/admin/overlays">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <MonitorPlay className="w-3.5 h-3.5" />
                <span>Overlays</span>
              </Button>
            </Link>
            <Link href="/admin/machines">
              <Button variant="primary" size="sm" className="gap-1.5">
                <Plus className="w-3.5 h-3.5" />
                <span>Manage Machines</span>
              </Button>
            </Link>
          </>
        }
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <AdminStatCard
          label="Vending Fleet"
          value={machines.length}
          tone="accent"
          icon={<Printer className="w-5 h-5" />}
          meta={
            <>
              <Chip size="sm" variant="soft" color="success">
                <Chip.Label className="text-[10px] font-semibold">{onlineMachines} Online</Chip.Label>
              </Chip>
              {offlineMachines > 0 && (
                <Chip size="sm" variant="soft" color="danger">
                  <Chip.Label className="text-[10px] font-semibold">{offlineMachines} Attention</Chip.Label>
                </Chip>
              )}
            </>
          }
        />

        <AdminStatCard
          label="Gross Revenue"
          value={formatRupees(totalRevenuePaise)}
          tone="warning"
          icon={<Coins className="w-5 h-5" />}
          meta={<span className="text-[11px] text-muted">Verified settlements</span>}
        />

        <AdminStatCard
          label="Print Jobs"
          value={jobs.length}
          tone="default"
          icon={<FileSpreadsheet className="w-5 h-5" />}
          meta={
            <>
              <Chip size="sm" variant="soft" color="success">
                <Chip.Label className="text-[10px] font-semibold">{completedJobs} Printed</Chip.Label>
              </Chip>
              {activePrintingJobs > 0 && (
                <Chip size="sm" variant="soft" color="accent">
                  <Chip.Label className="text-[10px] font-semibold">{activePrintingJobs} Active</Chip.Label>
                </Chip>
              )}
            </>
          }
        />

        <AdminStatCard
          label="Total Pages"
          value={totalPagesPrinted.toLocaleString()}
          tone="success"
          icon={<CheckCircle2 className="w-5 h-5" />}
          meta={<span className="text-[11px] text-muted">Dispensed across kiosks</span>}
        />
      </div>

      {/* Vending Machines Fleet */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
          <div className="min-w-0">
            <Card.Title className="text-sm sm:text-base font-bold text-foreground">
              Vending Machines Fleet
            </Card.Title>
            <Card.Description className="text-xs text-muted">
              Live hardware status, pair codes, and connectivity
            </Card.Description>
          </div>
          <Link href="/admin/machines" className="shrink-0">
            <Button variant="ghost" size="sm" className="gap-1 text-accent font-semibold">
              <span>View All ({machines.length})</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </Card.Header>

        <Separator />

        <Card.Content className="p-0">
          {machines.length === 0 ? (
            <AdminEmptyState
              icon={<Printer className="w-6 h-6" />}
              title="No vending machines registered"
              description="Click Manage Machines to register your first kiosk terminal."
              action={
                <Link href="/admin/machines">
                  <Button variant="primary" size="sm">Add Machine</Button>
                </Link>
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <AdminDataTable
                  ariaLabel="Vending machines overview"
                  columns={[
                    { key: "name", label: "Machine & ID" },
                    { key: "location", label: "Location" },
                    { key: "pair", label: "Pair Code" },
                    { key: "autopair", label: "Auto-Pair" },
                    { key: "status", label: "Status" },
                    { key: "printer", label: "Printer" },
                    { key: "action", label: "Action", className: "text-right" },
                  ]}
                >
                  {machines.slice(0, 6).map((m) => {
                    const printer = printerStatuses[m.machineId];
                    const pairCode = m.pairCode || "123456";
                    const isAutoPair = m.autoPairEnabled !== false;
                    return (
                      <Table.Row key={m.machineId} id={m.machineId}>
                        <Table.Cell>
                          <div className="flex flex-col">
                            <span className="font-semibold text-sm text-foreground">{m.name}</span>
                            <span className="font-mono text-[11px] text-muted">{m.machineId}</span>
                          </div>
                        </Table.Cell>
                        <Table.Cell className="text-xs text-muted">
                          {m.location || "Campus Ground Floor"}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center gap-1.5">
                            <Chip size="sm" variant="soft" color="accent">
                              <Chip.Label className="font-mono font-bold text-xs">{pairCode}</Chip.Label>
                            </Chip>
                            <Button
                              isIconOnly
                              size="sm"
                              variant="ghost"
                              aria-label="Copy pair code"
                              onPress={() => handleCopy(pairCode)}
                            >
                              {copiedCode === pairCode ? (
                                <Check className="w-3.5 h-3.5 text-success" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-muted" />
                              )}
                            </Button>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={isAutoPair ? "success" : "warning"}>
                            <Chip.Label className="text-[10px] font-semibold">
                              {isAutoPair ? "ON" : "Manual"}
                            </Chip.Label>
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip
                            size="sm"
                            variant="primary"
                            color={
                              m.status === "ONLINE"
                                ? "success"
                                : m.status === "DISABLED"
                                ? "danger"
                                : "warning"
                            }
                          >
                            <Chip.Label className="text-[10px] font-bold">
                              {m.status || "ONLINE"}
                            </Chip.Label>
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          {printer ? (
                            <div className="flex flex-col text-[11px]">
                              <span className="font-medium text-foreground truncate max-w-[180px]">
                                {printer.printerName || "Kiosk Spooler"}
                              </span>
                              <span className="text-muted">
                                {printer.printerState || "READY"} • Paper:{" "}
                                {printer.paperEmpty ? "EMPTY" : printer.paperStatus || "OK"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">Ready</span>
                          )}
                        </Table.Cell>
                        <Table.Cell className="text-right">
                          <Link href="/admin/machines">
                            <Button size="sm" variant="secondary">Manage</Button>
                          </Link>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </AdminDataTable>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden flex flex-col gap-2.5 p-3">
                {machines.slice(0, 6).map((m) => {
                  const printer = printerStatuses[m.machineId];
                  const pairCode = m.pairCode || "123456";
                  return (
                    <Surface key={m.machineId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">{m.name}</p>
                          <p className="text-[11px] font-mono text-muted">{m.machineId}</p>
                        </div>
                        <Chip
                          size="sm"
                          variant="primary"
                          color={
                            m.status === "ONLINE"
                              ? "success"
                              : m.status === "DISABLED"
                              ? "danger"
                              : "warning"
                          }
                        >
                          <Chip.Label className="text-[10px] font-bold">{m.status || "ONLINE"}</Chip.Label>
                        </Chip>
                      </div>

                      <p className="text-xs text-muted">{m.location || "Campus Ground Floor"}</p>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <Chip size="sm" variant="soft" color="accent">
                            <Chip.Label className="font-mono font-bold text-xs">{pairCode}</Chip.Label>
                          </Chip>
                          <Button
                            isIconOnly
                            size="sm"
                            variant="ghost"
                            aria-label="Copy pair code"
                            onPress={() => handleCopy(pairCode)}
                          >
                            {copiedCode === pairCode ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-muted" />
                            )}
                          </Button>
                        </div>
                        <Link href="/admin/machines">
                          <Button size="sm" variant="tertiary">Manage</Button>
                        </Link>
                      </div>
                      {printer && (
                        <p className="text-[11px] text-muted">
                          {printer.printerName || "Spooler"} • {printer.printerState || "READY"}
                        </p>
                      )}
                    </Surface>
                  );
                })}
              </div>
            </>
          )}
        </Card.Content>
      </Card>

      {/* Recent Print Activity */}
      <Card variant="default" className="shadow-xs">
        <Card.Header className="flex flex-row items-center justify-between gap-3 px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
          <div className="min-w-0">
            <Card.Title className="text-sm sm:text-base font-bold text-foreground">
              Recent Print Activity
            </Card.Title>
            <Card.Description className="text-xs text-muted">
              Latest customer print jobs and preload states
            </Card.Description>
          </div>
          <Link href="/admin/jobs" className="shrink-0">
            <Button variant="ghost" size="sm" className="gap-1 text-accent font-semibold">
              <span>View All</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </Card.Header>

        <Separator />

        <Card.Content className="p-0">
          {jobs.length === 0 ? (
            <AdminEmptyState
              icon={<FileSpreadsheet className="w-6 h-6" />}
              title="No print jobs logged yet"
              description="Customer orders and spooler updates will appear here in realtime."
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block">
                <AdminDataTable
                  ariaLabel="Recent print activity"
                  columns={[
                    { key: "jobId", label: "Job ID" },
                    { key: "doc", label: "Document" },
                    { key: "kiosk", label: "Target Kiosk" },
                    { key: "amount", label: "Amount" },
                    { key: "preload", label: "Preload Status" },
                    { key: "print", label: "Print Status" },
                  ]}
                >
                  {jobs.slice(0, 5).map((j) => (
                    <Table.Row key={j.jobId} id={j.jobId}>
                      <Table.Cell className="font-mono font-bold text-xs text-foreground">
                        {j.jobId}
                      </Table.Cell>
                      <Table.Cell className="font-medium text-xs text-foreground max-w-[220px] truncate">
                        {j.documentName}
                      </Table.Cell>
                      <Table.Cell className="font-mono text-xs text-muted">
                        {j.machineId}
                      </Table.Cell>
                      <Table.Cell className="font-bold text-xs tabular-nums">
                        {formatRupees(j.pricing?.finalPayablePaise || 0)}
                      </Table.Cell>
                      <Table.Cell>
                        <Chip size="sm" variant="soft" color={preloadChipColor(j.preparation?.status)}>
                          <Chip.Label className="text-[10px] font-bold">
                            {j.preparation?.status || "CREATED"}
                          </Chip.Label>
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={j.printing?.status === "COMPLETED" ? "success" : "default"}
                        >
                          <Chip.Label className="text-[10px] font-bold">
                            {j.printing?.status || "QUEUED"}
                          </Chip.Label>
                        </Chip>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </AdminDataTable>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden flex flex-col gap-2.5 p-3">
                {jobs.slice(0, 5).map((j) => (
                  <Surface key={j.jobId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{j.documentName}</p>
                        <p className="text-[11px] font-mono text-muted">{j.jobId} • {j.machineId}</p>
                      </div>
                      <span className="text-sm font-bold text-foreground tabular-nums shrink-0">
                        {formatRupees(j.pricing?.finalPayablePaise || 0)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip size="sm" variant="soft" color={preloadChipColor(j.preparation?.status)}>
                        <Chip.Label className="text-[10px] font-bold">
                          {j.preparation?.status || "CREATED"}
                        </Chip.Label>
                      </Chip>
                      <Chip
                        size="sm"
                        variant="soft"
                        color={j.printing?.status === "COMPLETED" ? "success" : "default"}
                      >
                        <Chip.Label className="text-[10px] font-bold">
                          {j.printing?.status || "QUEUED"}
                        </Chip.Label>
                      </Chip>
                    </div>
                  </Surface>
                ))}
              </div>
            </>
          )}
        </Card.Content>
      </Card>
    </div>
  );
}
