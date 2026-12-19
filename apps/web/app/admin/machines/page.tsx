"use client";

import React, { useEffect, useState } from "react";
import {
  Printer,
  Plus,
  RefreshCw,
  Power,
  Sliders,
  RotateCcw,
  RotateCw,
  Copy,
  Check,
  Trash2,
  KeyRound,
  Sparkles,
} from "lucide-react";
import { ref, onValue, set, update, remove, database } from "@/lib/firebase";
import { MachineAction, MachineCommand } from "@printmart/shared";
import {
  AdminAlert,
  AdminDataTable,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminSearchField,
  AdminSwitch,
  AdminTextField,
  Button,
  Card,
  Chip,
  Separator,
  Surface,
  Table,
} from "@/components/admin/AdminUI";

export default function AdminMachinesPage() {
  const [machines, setMachines] = useState<any[]>([]);
  const [printerStatuses, setPrinterStatuses] = useState<Record<string, any>>({});
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedMachine, setSelectedMachine] = useState<any | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);

  const [newName, setNewName] = useState<string>("");
  const [newLocation, setNewLocation] = useState<string>("");
  const [newAutoPair, setNewAutoPair] = useState<boolean>(true);
  const [justAddedMachine, setJustAddedMachine] = useState<{ name: string; pairCode: string } | null>(null);

  const [editName, setEditName] = useState<string>("");
  const [editLocation, setEditLocation] = useState<string>("");
  const [editAutoPair, setEditAutoPair] = useState<boolean>(true);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [editSavedSuccess, setEditSavedSuccess] = useState<boolean>(false);
  const [regeneratingCode, setRegeneratingCode] = useState<boolean>(false);
  const [commandLoading, setCommandLoading] = useState<boolean>(false);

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
    return () => {
      unsubMachines();
      unsubPrinter();
    };
  }, []);

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const filteredMachines = machines.filter((m) => {
    const q = searchQuery.toLowerCase();
    return (
      (m.name || "").toLowerCase().includes(q) ||
      (m.machineId || "").toLowerCase().includes(q) ||
      (m.location || "").toLowerCase().includes(q) ||
      (m.pairCode || "").includes(searchQuery)
    );
  });

  const handleRegisterMachine = async () => {
    if (!newName.trim()) return;
    const pairCode = String(Math.floor(100000 + Math.random() * 900000));
    const randomSuffix = Math.floor(10 + Math.random() * 90);
    const slug = newName.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    const machineId = `MCH-${slug || "KIOSK"}-${randomSuffix}`;

    const newMachine = {
      machineId,
      name: newName.trim(),
      location: newLocation.trim() || "Main Campus Hall",
      pairCode,
      autoPairEnabled: newAutoPair,
      pairedAt: Date.now(),
      pairingStatus: "paired",
      status: "ONLINE",
      lastHeartbeat: Date.now(),
      agentVersion: "1.0.0",
      createdAt: Date.now(),
      pricingOverride: { enabled: false, bwPerSidePaise: 150, colorPerSidePaise: 500 },
    };

    await set(ref(database, `machines/${machineId}`), newMachine);
    await set(ref(database, `machinePrinterStatus/${machineId}`), {
      connection: "ONLINE",
      printerName: "Canon / HP High-Speed Kiosk Spooler",
      printerState: "READY",
      paperStatus: "OK",
      paperPercentage: 100,
      blackInkPercentage: 95,
      cyanInkPercentage: 90,
      magentaInkPercentage: 88,
      yellowInkPercentage: 92,
      updatedAt: Date.now(),
      isSimulator: false,
    });

    setJustAddedMachine({ name: newMachine.name, pairCode });
    setNewName("");
    setNewLocation("");
    setNewAutoPair(true);
    setIsAddOpen(false);
  };

  const handleToggleAutoPair = async (machineId: string, currentVal: boolean) => {
    const newVal = !currentVal;
    await update(ref(database, `machines/${machineId}`), {
      autoPairEnabled: newVal,
      updatedAt: Date.now(),
    });
    if (selectedMachine?.machineId === machineId) {
      setSelectedMachine((prev: any) => ({ ...prev, autoPairEnabled: newVal }));
      setEditAutoPair(newVal);
    }
  };

  const handleRegeneratePairCode = async (machineId: string) => {
    try {
      setRegeneratingCode(true);
      const newCode = String(Math.floor(100000 + Math.random() * 900000));
      await update(ref(database, `machines/${machineId}`), {
        pairCode: newCode,
        updatedAt: Date.now(),
      });
      if (selectedMachine?.machineId === machineId) {
        setSelectedMachine((prev: any) => ({ ...prev, pairCode: newCode }));
      }
    } finally {
      setRegeneratingCode(false);
    }
  };

  const handleSaveMachineDetails = async () => {
    if (!selectedMachine || !editName.trim()) return;
    try {
      setSavingEdit(true);
      await update(ref(database, `machines/${selectedMachine.machineId}`), {
        name: editName.trim(),
        location: editLocation.trim(),
        autoPairEnabled: editAutoPair,
        updatedAt: Date.now(),
      });
      setSelectedMachine((prev: any) => ({
        ...prev,
        name: editName.trim(),
        location: editLocation.trim(),
        autoPairEnabled: editAutoPair,
      }));
      setEditSavedSuccess(true);
      setTimeout(() => setEditSavedSuccess(false), 2500);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteMachine = async (machineId: string) => {
    if (!confirm(`Are you sure you want to remove machine ${machineId}?`)) return;
    await remove(ref(database, `machines/${machineId}`));
    await remove(ref(database, `machinePrinterStatus/${machineId}`));
    if (selectedMachine?.machineId === machineId) {
      setSelectedMachine(null);
      setIsDetailOpen(false);
    }
  };

  const handleSeedDefault = async () => {
    const machineId = "MCH-CAMPUS-01";
    await set(ref(database, `machines/${machineId}`), {
      machineId,
      name: "Central Library Kiosk A",
      location: "Ground Floor, Central Library",
      pairCode: "123456",
      autoPairEnabled: true,
      pairedAt: Date.now(),
      pairingStatus: "paired",
      status: "ONLINE",
      lastHeartbeat: Date.now(),
      agentVersion: "1.0.0",
      createdAt: Date.now(),
    });
    await set(ref(database, `machinePrinterStatus/${machineId}`), {
      connection: "ONLINE",
      printerName: "HP LaserJet Enterprise Kiosk",
      printerState: "READY",
      paperStatus: "OK",
      paperPercentage: 95,
      blackInkPercentage: 90,
      cyanInkPercentage: 85,
      magentaInkPercentage: 80,
      yellowInkPercentage: 88,
      updatedAt: Date.now(),
    });
  };

  const handleSendCommand = async (action: MachineAction, payload = {}) => {
    if (!selectedMachine) return;
    try {
      setCommandLoading(true);
      const commandId = `CMD_${Date.now()}`;
      const cmd: MachineCommand = {
        commandId,
        action,
        payload,
        status: "PENDING",
        issuedBy: "admin",
        issuedAt: Date.now(),
      };
      await set(ref(database, `machineCommands/${selectedMachine.machineId}/${commandId}`), cmd);
      if (action === "DISABLE") {
        await update(ref(database, `machines/${selectedMachine.machineId}`), { status: "DISABLED" });
        setSelectedMachine({ ...selectedMachine, status: "DISABLED" });
      } else if (action === "ENABLE") {
        await update(ref(database, `machines/${selectedMachine.machineId}`), { status: "ONLINE" });
        setSelectedMachine({ ...selectedMachine, status: "ONLINE" });
      }
    } catch (err) {
      console.error("Failed to send command:", err);
    } finally {
      setCommandLoading(false);
    }
  };

  const openControl = (machine: any) => {
    setSelectedMachine(machine);
    setEditName(machine.name || "");
    setEditLocation(machine.location || "");
    setEditAutoPair(machine.autoPairEnabled !== false);
    setIsDetailOpen(true);
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Vending Machines Management"
        description="Register kiosks, monitor live hardware telemetry, manage auto-pair rules, and send remote commands."
        actions={
          <>
            {machines.length === 0 && (
              <Button variant="secondary" size="sm" onPress={handleSeedDefault} className="gap-1.5">
                <Sparkles className="w-4 h-4" />
                <span>Seed Default</span>
              </Button>
            )}
            <Button variant="primary" size="sm" onPress={() => setIsAddOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" />
              <span>Add Machine</span>
            </Button>
          </>
        }
      />

      {justAddedMachine && (
        <AdminAlert
          status="success"
          title={`Machine "${justAddedMachine.name}" Registered`}
          description={`Pair Code: ${justAddedMachine.pairCode} — Enter this code in Kiosk Settings to pair.`}
          onDismiss={() => setJustAddedMachine(null)}
        />
      )}

      <AdminSearchField
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search by machine name, ID, location, or pair code..."
      />

      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-0">
          {filteredMachines.length === 0 ? (
            <AdminEmptyState
              icon={<Printer className="w-6 h-6" />}
              title="No vending machines found"
              description="Click Add Machine to register your first kiosk terminal."
            />
          ) : (
            <>
              <div className="hidden lg:block">
                <AdminDataTable
                  ariaLabel="Vending machines list"
                  columns={[
                    { key: "name", label: "Machine & ID" },
                    { key: "location", label: "Location" },
                    { key: "pair", label: "Pair Code" },
                    { key: "autopair", label: "Auto-Pair" },
                    { key: "status", label: "Status" },
                    { key: "printer", label: "Printer Telemetry" },
                    { key: "active", label: "Last Active" },
                    { key: "actions", label: "Actions", className: "text-right" },
                  ]}
                >
                  {filteredMachines.map((machine) => {
                    const printer = printerStatuses[machine.machineId];
                    const pairCode = machine.pairCode || "123456";
                    const isAutoPair = machine.autoPairEnabled !== false;
                    return (
                      <Table.Row key={machine.machineId} id={machine.machineId}>
                        <Table.Cell>
                          <div className="flex flex-col">
                            <span className="font-semibold text-xs text-foreground">{machine.name}</span>
                            <span className="font-mono text-[11px] text-muted">{machine.machineId}</span>
                          </div>
                        </Table.Cell>
                        <Table.Cell className="text-xs text-muted">{machine.location}</Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center gap-1.5">
                            <Chip size="sm" variant="soft" color="accent">
                              <Chip.Label className="font-mono font-bold text-xs">{pairCode}</Chip.Label>
                            </Chip>
                            <Button isIconOnly size="sm" variant="ghost" aria-label="Copy pair code" onPress={() => handleCopy(pairCode)}>
                              {copiedCode === pairCode ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                            </Button>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <AdminSwitch
                            isSelected={isAutoPair}
                            onChange={() => handleToggleAutoPair(machine.machineId, isAutoPair)}
                            ariaLabel="Toggle auto-pair"
                          />
                        </Table.Cell>
                        <Table.Cell>
                          <Chip
                            size="sm"
                            variant="soft"
                            color={machine.status === "ONLINE" ? "success" : machine.status === "DISABLED" ? "danger" : "warning"}
                          >
                            <Chip.Label className="text-[10px] font-bold">{machine.status || "ONLINE"}</Chip.Label>
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          {printer ? (
                            <div className="flex flex-col text-[11px] max-w-[200px]">
                              <span className="font-medium text-foreground truncate">{printer.printerName || "Kiosk Spooler"}</span>
                              <span className="text-muted">
                                {printer.hardwareDisplay || printer.printerState || "READY"} • Paper:{" "}
                                {printer.paperEmpty === true ? "EMPTY" : printer.paperEmpty === false ? "LOADED" : printer.paperStatus || "OK"}
                                {typeof printer.lifetimePageCount === "number" ? ` • ${printer.lifetimePageCount.toLocaleString()}p` : ""}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted">Ready</span>
                          )}
                        </Table.Cell>
                        <Table.Cell className="text-[11px] text-muted">
                          {machine.lastHeartbeat ? new Date(machine.lastHeartbeat).toLocaleTimeString() : "Just now"}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button size="sm" variant="secondary" onPress={() => openControl(machine)}>
                              Control
                            </Button>
                            <Button
                              isIconOnly
                              size="sm"
                              variant="danger-soft"
                              aria-label="Delete machine"
                              onPress={() => handleDeleteMachine(machine.machineId)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </AdminDataTable>
              </div>

              <div className="lg:hidden flex flex-col gap-2.5 p-3">
                {filteredMachines.map((machine) => {
                  const printer = printerStatuses[machine.machineId];
                  const pairCode = machine.pairCode || "123456";
                  const isAutoPair = machine.autoPairEnabled !== false;
                  return (
                    <Surface key={machine.machineId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">{machine.name}</p>
                          <p className="text-[11px] font-mono text-muted">{machine.machineId}</p>
                          <p className="text-[11px] text-muted mt-0.5">{machine.location}</p>
                        </div>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={machine.status === "ONLINE" ? "success" : machine.status === "DISABLED" ? "danger" : "warning"}
                        >
                          <Chip.Label className="text-[10px] font-bold">{machine.status || "ONLINE"}</Chip.Label>
                        </Chip>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Chip size="sm" variant="soft" color="accent">
                            <Chip.Label className="font-mono font-bold text-xs">{pairCode}</Chip.Label>
                          </Chip>
                          <Button isIconOnly size="sm" variant="ghost" aria-label="Copy" onPress={() => handleCopy(pairCode)}>
                            {copiedCode === pairCode ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                          </Button>
                        </div>
                        <AdminSwitch
                          isSelected={isAutoPair}
                          onChange={() => handleToggleAutoPair(machine.machineId, isAutoPair)}
                          ariaLabel="Toggle auto-pair"
                        >
                          <span className="text-[11px] text-muted">Auto-Pair</span>
                        </AdminSwitch>
                      </div>

                      {printer && (
                        <p className="text-[11px] text-muted">
                          {printer.printerName || "Spooler"} • {printer.hardwareDisplay || printer.printerState || "READY"} • Paper:{" "}
                          {printer.paperEmpty ? "EMPTY" : printer.paperStatus || "OK"}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <Button size="sm" variant="primary" className="flex-1" onPress={() => openControl(machine)}>
                          Control &amp; Telemetry
                        </Button>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="danger-soft"
                          aria-label="Delete"
                          onPress={() => handleDeleteMachine(machine.machineId)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </Surface>
                  );
                })}
              </div>
            </>
          )}
        </Card.Content>
      </Card>

      {/* Add Machine Modal */}
      <AdminModal
        isOpen={isAddOpen}
        onOpenChange={setIsAddOpen}
        title="Add Vending Machine"
        subtitle="Enter machine name and location. A 6-digit pair code is auto-generated."
        size="md"
        footer={
          <>
            <Button variant="tertiary" size="sm" onPress={() => setIsAddOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" isDisabled={!newName.trim()} onPress={handleRegisterMachine}>
              Confirm &amp; Generate Pair Code
            </Button>
          </>
        }
      >
        <AdminTextField
          label="Vending Machine Name"
          placeholder="e.g. Central Library Kiosk A"
          value={newName}
          onChange={setNewName}
          description="Friendly display name for students and operators"
        />
        <AdminTextField
          label="Physical Location"
          placeholder="e.g. Ground Floor, Central Library"
          value={newLocation}
          onChange={setNewLocation}
          description="Where this kiosk is physically installed"
        />
        <Surface variant="secondary" className="rounded-xl p-3.5">
          <AdminSwitch
            isSelected={newAutoPair}
            onChange={setNewAutoPair}
            description="Auto-pair on reboot; turn off to require manual pair code on every startup."
          >
            Auto-Pair on Startup
          </AdminSwitch>
        </Surface>
      </AdminModal>

      {/* Machine Control & Telemetry Modal */}
      <AdminModal
        isOpen={isDetailOpen && Boolean(selectedMachine)}
        onOpenChange={setIsDetailOpen}
        size="lg"
        title={
          selectedMachine && (
            <div className="flex flex-wrap items-center gap-2">
              <span>{selectedMachine.name}</span>
              <Chip size="sm" variant="soft" color={selectedMachine.status === "ONLINE" ? "success" : "danger"}>
                <Chip.Label className="text-[10px] font-bold">{selectedMachine.status}</Chip.Label>
              </Chip>
            </div>
          )
        }
        subtitle={
          selectedMachine && (
            <span className="font-mono text-[11px]">
              {selectedMachine.machineId} • Pair Code: {selectedMachine.pairCode || "123456"} • {selectedMachine.location}
            </span>
          )
        }
        footer={
          <Button variant="primary" size="sm" onPress={() => setIsDetailOpen(false)}>Close</Button>
        }
      >
        {selectedMachine && (() => {
          const printer = printerStatuses[selectedMachine.machineId];
          const pairCode = selectedMachine.pairCode || "123456";
          return (
            <>
              {/* Identity & Policies */}
              <Surface variant="secondary" className="rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-foreground" />
                    <h4 className="font-bold text-xs sm:text-sm">Machine Identity &amp; Policies</h4>
                  </div>
                  <Chip size="sm" variant="soft" color="accent">
                    <Chip.Label className="text-[10px] font-bold">Admin Only</Chip.Label>
                  </Chip>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <AdminTextField label="Display Name" value={editName} onChange={setEditName} />
                  <AdminTextField label="Physical Location" value={editLocation} onChange={setEditLocation} />
                </div>

                <Surface variant="default" className="rounded-xl p-3">
                  <AdminSwitch
                    isSelected={editAutoPair}
                    onChange={setEditAutoPair}
                    description={
                      editAutoPair
                        ? "Terminal automatically pairs on startup using its saved code."
                        : "Staff must enter the 6-digit pair code on every startup."
                    }
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5" />
                      Startup Auto-Pair Mode
                    </span>
                  </AdminSwitch>
                </Surface>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip size="sm" variant="soft" color="accent">
                      <Chip.Label className="font-mono font-bold text-xs">{pairCode}</Chip.Label>
                    </Chip>
                    <Button size="sm" variant="ghost" onPress={() => handleCopy(pairCode)} className="gap-1">
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedCode === pairCode ? "Copied" : "Copy"}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="tertiary"
                      isPending={regeneratingCode}
                      onPress={() => handleRegeneratePairCode(selectedMachine.machineId)}
                      className="gap-1"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>New Code</span>
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    {editSavedSuccess && (
                      <span className="text-xs font-bold text-success">Saved!</span>
                    )}
                    <Button size="sm" variant="primary" isPending={savingEdit} onPress={handleSaveMachineDetails}>
                      Save Details
                    </Button>
                  </div>
                </div>
              </Surface>

              {/* Hardware Telemetry */}
              <Surface variant="secondary" className="rounded-2xl p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Printer className="w-4 h-4 text-foreground" />
                    <h4 className="font-bold text-xs sm:text-sm">Printer Hardware Telemetry</h4>
                  </div>
                  {printer?.modelFirmware && (
                    <span className="text-[11px] font-mono text-muted">{printer.modelFirmware}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">Connection</span>
                    <span className={`font-bold ${printer?.connection === "ONLINE" ? "text-success" : "text-danger"}`}>
                      {printer?.connection || "DISCONNECTED"}
                    </span>
                  </Surface>
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">Paper Empty</span>
                    <span
                      className={`font-bold ${
                        printer?.paperEmpty === true || printer?.paperStatus === "EMPTY"
                          ? "text-danger"
                          : printer?.paperEmpty === false || printer?.paperStatus === "OK"
                          ? "text-success"
                          : "text-foreground"
                      }`}
                    >
                      {printer?.paperEmpty === true || printer?.paperStatus === "EMPTY"
                        ? "YES (Empty)"
                        : printer?.paperEmpty === false || printer?.paperStatus === "OK"
                        ? "NO (Loaded)"
                        : printer?.paperStatus || "N/A"}
                    </span>
                  </Surface>
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">Toner / Ink</span>
                    <span className="font-bold text-foreground">
                      {printer?.tonerStatus === "EMPTY"
                        ? "REPLACE TONER"
                        : printer?.tonerStatus === "LOW"
                        ? "LOW TONER"
                        : printer?.tonerLevels?.blackPercent != null
                        ? `${printer.tonerLevels.blackPercent}% Left`
                        : printer?.tonerStatus || "UNKNOWN"}
                    </span>
                  </Surface>
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">LCD / State</span>
                    <span className="font-bold text-foreground">
                      {printer?.hardwareDisplay || printer?.printerState || "UNKNOWN"}
                      {typeof printer?.hardwareCode === "number" ? ` (#${printer.hardwareCode})` : ""}
                    </span>
                  </Surface>
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">Lifetime Pages</span>
                    <span className="font-bold text-foreground tabular-nums">
                      {typeof printer?.lifetimePageCount === "number"
                        ? printer.lifetimePageCount.toLocaleString()
                        : "N/A"}
                    </span>
                  </Surface>
                  <Surface variant="default" className="rounded-xl p-2.5">
                    <span className="text-muted block text-[10px] uppercase font-bold">Spooler / Tray</span>
                    <span className="font-bold text-foreground">
                      {typeof printer?.spoolerQueueCount === "number" ? `${printer.spoolerQueueCount} Active` : "0 Active"}
                      {printer?.trayPaperSize ? ` • ${printer.trayPaperSize}` : ""}
                    </span>
                  </Surface>
                </div>
              </Surface>

              <Separator />

              {/* Remote Actions */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-xs sm:text-sm text-foreground">Remote Machine Actions</h4>
                <div className="flex flex-wrap gap-2">
                  {selectedMachine.status === "DISABLED" ? (
                    <Button
                      size="sm"
                      variant="primary"
                      isPending={commandLoading}
                      onPress={() => handleSendCommand("ENABLE")}
                      className="gap-1.5"
                    >
                      <Power className="w-4 h-4" />
                      <span>Enable Kiosk</span>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="danger-soft"
                      isPending={commandLoading}
                      onPress={() => handleSendCommand("DISABLE")}
                      className="gap-1.5"
                    >
                      <Power className="w-4 h-4" />
                      <span>Disable Kiosk</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="secondary"
                    isPending={commandLoading}
                    onPress={() => handleSendCommand("RESTART_AGENT")}
                    className="gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart Agent</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="tertiary"
                    isPending={commandLoading}
                    onPress={() => handleSendCommand("REFRESH_STATUS")}
                    className="gap-1.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Refresh Status</span>
                  </Button>
                </div>
              </div>
            </>
          );
        })()}
      </AdminModal>
    </div>
  );
}
