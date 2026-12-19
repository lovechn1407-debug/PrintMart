"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  MessageSquare,
} from "lucide-react";
import { ref, onValue, update, remove, database } from "@/lib/firebase";
import { ErrorLog } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminPageHeader,
  AdminStatCard,
  Button,
  Card,
  Chip,
  Surface,
  Table,
  Tabs,
} from "@/components/admin/AdminUI";

export default function AdminErrorsPage() {
  const [errors, setErrors] = useState<ErrorLog[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>("ALL");

  useEffect(() => {
    const unsub = onValue(ref(database, "errorLogs"), (snap) => {
      if (snap.exists()) {
        const result: ErrorLog[] = [];
        const machinesMap = snap.val() as Record<string, Record<string, ErrorLog>>;
        Object.entries(machinesMap).forEach(([machineId, errs]) => {
          if (errs && typeof errs === "object") {
            Object.values(errs).forEach((err) => {
              if (err && typeof err === "object") result.push({ ...err, machineId });
            });
          }
        });
        setErrors(result.sort((a, b) => b.timestamp - a.timestamp));
      } else {
        setErrors([]);
      }
    });
    return () => unsub();
  }, []);

  const markResolved = async (machineId: string, errorId: string) => {
    await update(ref(database, `errorLogs/${machineId}/${errorId}`), {
      resolved: true,
      resolvedAt: Date.now(),
    });
  };

  const markBypassed = async (machineId: string, errorId: string) => {
    await update(ref(database, `errorLogs/${machineId}/${errorId}`), {
      bypassed: true,
      bypassedAt: Date.now(),
    });
  };

  const clearResolvedLogs = async () => {
    if (!confirm("Remove all resolved error logs?")) return;
    for (const err of errors.filter((e) => e.resolved)) {
      if (err.machineId && err.errorId) {
        await remove(ref(database, `errorLogs/${err.machineId}/${err.errorId}`));
      }
    }
  };

  const activeErrors = errors.filter((e) => !e.resolved);
  const resolvedErrors = errors.filter((e) => e.resolved);
  const criticalCount = activeErrors.filter((e) => e.severity === "CRITICAL").length;

  const filteredErrors = errors.filter((e) => {
    if (filterStatus === "ACTIVE") return !e.resolved;
    if (filterStatus === "RESOLVED") return Boolean(e.resolved);
    return true;
  });

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Hardware & Spooler Errors"
        description="Realtime diagnostic alerts from Windows print spoolers, hardware sensors, and kiosk connectivity."
        actions={
          <>
            <Link href="/admin/affections">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Affections &amp; Refunds</span>
              </Button>
            </Link>
            <Link href="/admin/whatsapp">
              <Button variant="tertiary" size="sm" className="gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp Alerts</span>
              </Button>
            </Link>
            {resolvedErrors.length > 0 && (
              <Button variant="danger-soft" size="sm" onPress={clearResolvedLogs} className="gap-1.5">
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Resolved</span>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <AdminStatCard
          label="Active Faults"
          value={activeErrors.length}
          tone={activeErrors.length > 0 ? "danger" : "success"}
          icon={activeErrors.length > 0 ? <AlertTriangle className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
        />
        <AdminStatCard
          label="Critical Alerts"
          value={criticalCount}
          tone="danger"
          icon={<ShieldAlert className="w-5 h-5" />}
        />
        <AdminStatCard
          label="Resolved Issues"
          value={resolvedErrors.length}
          tone="success"
          icon={<ShieldCheck className="w-5 h-5" />}
        />
      </div>

      <Tabs selectedKey={filterStatus} onSelectionChange={(k: any) => setFilterStatus(String(k))}>
        <Tabs.ListContainer>
          <Tabs.List aria-label="Filter error logs">
            <Tabs.Tab id="ALL">All Logs ({errors.length})<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="ACTIVE">Active ({activeErrors.length})<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="RESOLVED">Resolved ({resolvedErrors.length})<Tabs.Indicator /></Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>

      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-0">
          {filteredErrors.length === 0 ? (
            <AdminEmptyState
              icon={<CheckCircle2 className="w-6 h-6 text-success" />}
              title="All Hardware Operational"
              description="No active hardware faults or spooler errors detected."
            />
          ) : (
            <>
              <div className="hidden md:block">
                <AdminDataTable
                  ariaLabel="Hardware error logs"
                  columns={[
                    { key: "time", label: "Timestamp" },
                    { key: "kiosk", label: "Kiosk ID" },
                    { key: "code", label: "Error Code" },
                    { key: "severity", label: "Severity" },
                    { key: "desc", label: "Description" },
                    { key: "status", label: "Status" },
                    { key: "actions", label: "Actions", className: "text-right" },
                  ]}
                >
                  {filteredErrors.map((err) => (
                    <Table.Row key={err.errorId} id={err.errorId}>
                      <Table.Cell className="text-xs text-muted">
                        {err.timestamp ? new Date(err.timestamp).toLocaleTimeString() : "—"}
                      </Table.Cell>
                      <Table.Cell className="font-mono font-bold text-xs">{err.machineId}</Table.Cell>
                      <Table.Cell className="font-mono font-bold text-xs text-danger">{err.errorCode}</Table.Cell>
                      <Table.Cell>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={err.severity === "CRITICAL" || err.severity === "ERROR" ? "danger" : "warning"}
                        >
                          <Chip.Label className="text-[10px] font-bold">{err.severity}</Chip.Label>
                        </Chip>
                      </Table.Cell>
                      <Table.Cell className="text-xs max-w-xs">{err.description}</Table.Cell>
                      <Table.Cell>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={err.resolved ? "success" : err.bypassed ? "warning" : "danger"}
                        >
                          <Chip.Label className="text-[10px] font-bold">
                            {err.resolved ? "Resolved" : err.bypassed ? "Bypassed" : "Active Fault"}
                          </Chip.Label>
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        {!err.resolved && (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button size="sm" variant="secondary" onPress={() => markResolved(err.machineId, err.errorId)}>
                              Resolve
                            </Button>
                            {!err.bypassed && (
                              <Button size="sm" variant="tertiary" onPress={() => markBypassed(err.machineId, err.errorId)}>
                                Bypass
                              </Button>
                            )}
                          </div>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </AdminDataTable>
              </div>

              <div className="md:hidden flex flex-col gap-2.5 p-3">
                {filteredErrors.map((err) => (
                  <Surface key={err.errorId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono font-bold text-xs text-danger">{err.errorCode}</p>
                        <p className="text-[11px] font-mono text-muted">
                          {err.machineId} • {err.timestamp ? new Date(err.timestamp).toLocaleTimeString() : "—"}
                        </p>
                      </div>
                      <Chip size="sm" variant="soft" color={err.resolved ? "success" : err.bypassed ? "warning" : "danger"}>
                        <Chip.Label className="text-[10px] font-bold">
                          {err.resolved ? "Resolved" : err.bypassed ? "Bypassed" : "Active"}
                        </Chip.Label>
                      </Chip>
                    </div>
                    <p className="text-xs text-foreground">{err.description}</p>
                    {!err.resolved && (
                      <div className="flex gap-2 pt-1">
                        <Button size="sm" variant="primary" className="flex-1" onPress={() => markResolved(err.machineId, err.errorId)}>
                          Mark Resolved
                        </Button>
                        {!err.bypassed && (
                          <Button size="sm" variant="secondary" className="flex-1" onPress={() => markBypassed(err.machineId, err.errorId)}>
                            Bypass
                          </Button>
                        )}
                      </div>
                    )}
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
