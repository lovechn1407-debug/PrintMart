"use client";

import React, { useEffect, useState } from "react";
import { Mail, UserCheck, Shield, Coins, CheckCircle2, Users } from "lucide-react";
import { ref, onValue, update, database } from "@/lib/firebase";
import { formatRupees } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminPageHeader,
  AdminSearchField,
  AdminStatCard,
  Avatar,
  Button,
  Card,
  Chip,
  Surface,
  Table,
} from "@/components/admin/AdminUI";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");

  useEffect(() => {
    const unsub = onValue(ref(database, "users"), (snap) => {
      if (snap.exists()) {
        const list = Object.entries(snap.val()).map(([uid, val]: [string, any]) => ({
          ...val,
          uid: val.uid || uid,
          accountStatus: val.accountStatus || "active",
          role: val.role || "customer",
        }));
        setUsers(list);
      } else {
        setUsers([]);
      }
    });
    return () => unsub();
  }, []);

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.toLowerCase();
    return (
      (u.displayName || "").toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      (u.uid || "").toLowerCase().includes(q)
    );
  });

  const toggleAccountStatus = async (uid: string, currentStatus: string) => {
    await update(ref(database, `users/${uid}`), {
      accountStatus: currentStatus === "active" ? "suspended" : "active",
    });
  };

  const toggleUserRole = async (uid: string, currentRole: string) => {
    await update(ref(database, `users/${uid}`), {
      role: currentRole === "admin" ? "customer" : "admin",
    });
  };

  const toggleVerifiedBadge = async (uid: string, currentStatus?: boolean) => {
    await update(ref(database, `users/${uid}`), { isVerified: !currentStatus });
  };

  const activeCount = users.filter((u) => u.accountStatus === "active").length;
  const adminCount = users.filter((u) => u.role === "admin").length;
  const totalSpent = users.reduce((sum, u) => sum + (u.stats?.totalSpentPaise || 0), 0);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="User Accounts & Roles"
        description="Manage customer accounts, grant administrative access, toggle verified creator badges, and audit spend."
        badge={
          <Chip size="sm" variant="soft" color="default">
            <Chip.Label className="font-bold tabular-nums">{users.length} Registered</Chip.Label>
          </Chip>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <AdminStatCard
          label="Active Customers"
          value={activeCount}
          tone="accent"
          icon={<UserCheck className="w-5 h-5" />}
        />
        <AdminStatCard
          label="Admin Operators"
          value={adminCount}
          tone="default"
          icon={<Shield className="w-5 h-5" />}
        />
        <AdminStatCard
          label="Total Customer Volume"
          value={formatRupees(totalSpent)}
          tone="warning"
          icon={<Coins className="w-5 h-5" />}
        />
      </div>

      <AdminSearchField
        value={searchQuery}
        onChange={setSearchQuery}
        placeholder="Search by customer name, email address, or UID..."
      />

      <Card variant="default" className="shadow-xs">
        <Card.Content className="p-0">
          {filteredUsers.length === 0 ? (
            <AdminEmptyState
              icon={<Users className="w-6 h-6" />}
              title="No matching accounts"
              description="Try searching with a different name, email, or UID."
            />
          ) : (
            <>
              <div className="hidden lg:block">
                <AdminDataTable
                  ariaLabel="User accounts"
                  columns={[
                    { key: "profile", label: "User Profile" },
                    { key: "role", label: "Role" },
                    { key: "status", label: "Status" },
                    { key: "docs", label: "Docs" },
                    { key: "pages", label: "Pages" },
                    { key: "spend", label: "Spend" },
                    { key: "since", label: "Joined" },
                    { key: "actions", label: "Actions", className: "text-right" },
                  ]}
                >
                  {filteredUsers.map((u) => {
                    const isActive = u.accountStatus === "active";
                    const isAdminRole = u.role === "admin";
                    const initials = (u.displayName || u.email || "U").charAt(0).toUpperCase();
                    return (
                      <Table.Row key={u.uid} id={u.uid}>
                        <Table.Cell>
                          <div className="flex items-center gap-2.5">
                            <Avatar size="sm" color="accent" className="shrink-0">
                              {u.photoURL && <Avatar.Image src={u.photoURL} alt={u.displayName || "User"} />}
                              <Avatar.Fallback>{initials}</Avatar.Fallback>
                            </Avatar>
                            <div className="flex flex-col min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-xs text-foreground truncate">
                                  {u.displayName || "Anonymous User"}
                                </span>
                                {u.isVerified && (
                                  <img
                                    src="/brand/verified-badge.webp"
                                    alt="Verified"
                                    className="w-3.5 h-3.5 object-contain shrink-0"
                                  />
                                )}
                              </div>
                              <span className="text-[11px] text-muted flex items-center gap-1 truncate">
                                <Mail className="w-3 h-3 shrink-0" />
                                {u.email || "No email"}
                              </span>
                              {u.whatsappNumber && (
                                <span className="text-[10px] font-mono font-semibold text-accent">
                                  WA: +{u.whatsappNumber}
                                </span>
                              )}
                            </div>
                          </div>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={isAdminRole ? "accent" : "default"}>
                            <Chip.Label className="text-[10px] font-bold">
                              {isAdminRole ? "Admin" : "Customer"}
                            </Chip.Label>
                          </Chip>
                        </Table.Cell>
                        <Table.Cell>
                          <Chip size="sm" variant="soft" color={isActive ? "success" : "danger"}>
                            <Chip.Label className="text-[10px] font-bold">
                              {isActive ? "Active" : "Suspended"}
                            </Chip.Label>
                          </Chip>
                        </Table.Cell>
                        <Table.Cell className="text-xs tabular-nums">{u.stats?.totalDocuments || 0}</Table.Cell>
                        <Table.Cell className="text-xs tabular-nums">{u.stats?.totalPages || 0}p</Table.Cell>
                        <Table.Cell className="text-xs font-bold tabular-nums">
                          {formatRupees(u.stats?.totalSpentPaise || 0)}
                        </Table.Cell>
                        <Table.Cell className="text-[11px] text-muted">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "Recent"}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant={u.isVerified ? "primary" : "tertiary"}
                              onPress={() => toggleVerifiedBadge(u.uid, u.isVerified)}
                              className="h-7 px-2.5 text-[11px] gap-1"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{u.isVerified ? "Verified" : "Verify"}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onPress={() => toggleUserRole(u.uid, u.role)}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              {isAdminRole ? "Demote" : "Make Admin"}
                            </Button>
                            <Button
                              size="sm"
                              variant={isActive ? "danger-soft" : "primary"}
                              onPress={() => toggleAccountStatus(u.uid, u.accountStatus)}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              {isActive ? "Suspend" : "Activate"}
                            </Button>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </AdminDataTable>
              </div>

              <div className="lg:hidden flex flex-col gap-2.5 p-3">
                {filteredUsers.map((u) => {
                  const isActive = u.accountStatus === "active";
                  const isAdminRole = u.role === "admin";
                  const initials = (u.displayName || u.email || "U").charAt(0).toUpperCase();
                  return (
                    <Surface key={u.uid} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar size="sm" color="accent" className="shrink-0">
                            {u.photoURL && <Avatar.Image src={u.photoURL} alt={u.displayName || "User"} />}
                            <Avatar.Fallback>{initials}</Avatar.Fallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-bold text-foreground truncate">
                                {u.displayName || "Anonymous"}
                              </p>
                              {u.isVerified && (
                                <img src="/brand/verified-badge.webp" alt="Verified" className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-muted truncate">{u.email || "No email"}</p>
                            {u.whatsappNumber && (
                              <p className="text-[10px] font-mono font-semibold text-accent">WA: +{u.whatsappNumber}</p>
                            )}
                          </div>
                        </div>
                        <Chip size="sm" variant="soft" color={isActive ? "success" : "danger"}>
                          <Chip.Label className="text-[10px] font-bold">
                            {isActive ? "Active" : "Suspended"}
                          </Chip.Label>
                        </Chip>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                        <Chip size="sm" variant="soft" color={isAdminRole ? "accent" : "default"}>
                          <Chip.Label className="text-[10px] font-bold">
                            {isAdminRole ? "Admin" : "Customer"}
                          </Chip.Label>
                        </Chip>
                        <span>{u.stats?.totalDocuments || 0} docs</span>
                        <span>• {u.stats?.totalPages || 0} pages</span>
                        <span className="font-bold text-foreground">{formatRupees(u.stats?.totalSpentPaise || 0)}</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant={u.isVerified ? "primary" : "tertiary"}
                          onPress={() => toggleVerifiedBadge(u.uid, u.isVerified)}
                          className="gap-1 flex-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{u.isVerified ? "Verified" : "Verify"}</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onPress={() => toggleUserRole(u.uid, u.role)}
                          className="flex-1"
                        >
                          {isAdminRole ? "Demote" : "Admin"}
                        </Button>
                        <Button
                          size="sm"
                          variant={isActive ? "danger-soft" : "primary"}
                          onPress={() => toggleAccountStatus(u.uid, u.accountStatus)}
                          className="flex-1"
                        >
                          {isActive ? "Suspend" : "Activate"}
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
    </div>
  );
}
