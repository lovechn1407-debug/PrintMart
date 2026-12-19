"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Printer,
  Coins,
  TicketPercent,
  Users,
  FileSpreadsheet,
  Receipt,
  AlertTriangle,
  MonitorPlay,
  Settings,
  ShieldCheck,
  Tv,
  ExternalLink,
  LogOut,
  Monitor,
  MessageSquare,
  RotateCcw,
  Megaphone,
  Send,
  FileText,
  Menu,
  MoreHorizontal,
} from "lucide-react";
import { useAuth } from "@/lib/authContext";
import { database, ref, onValue } from "@/lib/firebase";
import {
  Avatar,
  Button,
  Card,
  Chip,
  Drawer,
  Separator,
  Spinner,
  Surface,
} from "@/components/admin/AdminUI";

interface NavItem {
  label: string;
  shortLabel?: string;
  href: string;
  icon: React.ElementType;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "Fleet & Hardware",
    items: [
      { label: "Dashboard", shortLabel: "Home", href: "/admin/dashboard", icon: LayoutDashboard },
      { label: "Vending Machines", shortLabel: "Machines", href: "/admin/machines", icon: Printer },
      { label: "Kiosk Ads & Media", href: "/admin/ads", icon: Tv },
      { label: "Remote Overlays", href: "/admin/overlays", icon: MonitorPlay },
      { label: "Error Monitoring", href: "/admin/errors", icon: AlertTriangle },
      { label: "Affections & Refunds", href: "/admin/affections", icon: RotateCcw },
      { label: "Manual Push", shortLabel: "Push", href: "/admin/manual-push", icon: Send },
    ],
  },
  {
    title: "Pricing & Commerce",
    items: [
      { label: "Pricing", href: "/admin/pricing", icon: Coins },
      { label: "Offers & Coupons", href: "/admin/offers", icon: TicketPercent },
      { label: "Print Jobs", shortLabel: "Jobs", href: "/admin/jobs", icon: FileSpreadsheet },
      { label: "Transactions", href: "/admin/transactions", icon: Receipt },
    ],
  },
  {
    title: "Communications & Access",
    items: [
      { label: "Users & Accounts", href: "/admin/users", icon: Users },
      { label: "Broadcast", href: "/admin/broadcast", icon: Megaphone },
      { label: "Message Templates", href: "/admin/templates", icon: FileText },
      { label: "WhatsApp & Alerts", href: "/admin/whatsapp", icon: MessageSquare },
      { label: "System Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

const mobileQuickTabs: NavItem[] = [
  { label: "Home", href: "/admin/dashboard", icon: LayoutDashboard },
  { label: "Jobs", href: "/admin/jobs", icon: FileSpreadsheet },
  { label: "Machines", href: "/admin/machines", icon: Printer },
  { label: "Push", href: "/admin/manual-push", icon: Send },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading, signInWithGoogle, signOut } = useAuth();
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

  useEffect(() => {
    const machinesRef = ref(database, "machines");
    const unsub = onValue(machinesRef, (snap) => {
      if (snap.exists()) {
        const list = Object.values(snap.val()) as any[];
        setTotalCount(list.length);
        setOnlineCount(list.filter((m) => m.status === "ONLINE").length);
      } else {
        setTotalCount(0);
        setOnlineCount(0);
      }
    });
    return () => unsub();
  }, []);

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setIsDrawerOpen(false);
  }, [pathname]);

  const activeNavLabel =
    navSections
      .flatMap((s) => s.items)
      .find((i) => i.href === pathname)?.label || "Control Plane";

  if (loading) {
    return (
      <div className="admin-v3-shell min-h-dvh flex flex-col items-center justify-center gap-3 bg-background text-foreground font-sans">
        <Spinner color="accent" size="lg" />
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          Loading Admin Control Plane...
        </span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-v3-shell min-h-dvh flex flex-col bg-background text-foreground font-sans">
        <Surface variant="default" className="sticky top-0 z-40 h-14 px-4 sm:px-6 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <img src="/brand/printmart-logo.webp" alt="PrintMart" className="h-7 w-auto object-contain" />
            <Chip size="sm" variant="primary" color="default">
              <Chip.Label className="text-[10px] font-semibold uppercase tracking-wider">
                Admin Portal
              </Chip.Label>
            </Chip>
          </div>
          <Link href="/">
            <Button variant="ghost" size="sm" className="gap-1.5">
              <span>Store</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </Surface>

        <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <Card className="w-full max-w-md shadow-sm" variant="default">
            <Card.Content className="p-6 sm:p-8 flex flex-col items-center text-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                  Administrator Sign In
                </h1>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  Authenticate with your authorized Google account to manage campus kiosks, pricing, orders, and notifications.
                </p>
              </div>
              <Separator />
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onPress={() => signInWithGoogle()}
                className="font-semibold"
              >
                Sign In with Google
              </Button>
            </Card.Content>
          </Card>
        </div>
      </div>
    );
  }

  const rawPhoto = profile?.photoURL || user?.photoURL;
  const userName = profile?.displayName || user?.displayName || "Admin User";
  const userInitials = (userName || user?.email || "A").charAt(0).toUpperCase();

  const renderNavContent = (onSelect?: () => void) => (
    <div className="flex flex-col gap-5">
      {navSections.map((section) => (
        <div key={section.title} className="flex flex-col gap-1">
          <span className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
            {section.title}
          </span>
          <div className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onSelect}
                  className="block"
                >
                  <Button
                    variant={isActive ? "primary" : "ghost"}
                    size="sm"
                    fullWidth
                    className={`justify-start gap-2.5 h-9 px-3 font-medium ${
                      isActive ? "font-semibold shadow-xs" : "text-muted hover:text-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Button>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="admin-v3-shell min-h-dvh flex bg-background text-foreground font-sans">
      {/* ── Desktop Permanent Sidebar (lg+) ── */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-68 shrink-0 sticky top-0 h-dvh bg-surface shadow-xs z-30">
        <div className="h-16 px-4 flex items-center justify-between shrink-0">
          <Link href="/admin/dashboard" className="flex items-center gap-2.5 min-w-0">
            <img src="/brand/printmart-logo.webp" alt="PrintMart" className="h-7 w-auto object-contain shrink-0" />
            <Chip size="sm" variant="soft" color="accent">
              <Chip.Label className="text-[10px] font-bold uppercase tracking-wider">
                Admin
              </Chip.Label>
            </Chip>
          </Link>
        </div>

        <Separator />

        {/* Live Fleet Summary */}
        <div className="px-4 py-3">
          <Surface variant="secondary" className="rounded-xl px-3 py-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-muted">Fleet Online</span>
            <Chip size="sm" variant="soft" color={onlineCount > 0 ? "success" : "warning"}>
              <span className="w-1.5 h-1.5 rounded-full bg-current mr-1" />
              <Chip.Label className="text-[11px] font-bold tabular-nums">
                {onlineCount}/{totalCount}
              </Chip.Label>
            </Chip>
          </Surface>
        </div>

        {/* Scrollable Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {renderNavContent()}
        </nav>

        <Separator />

        {/* Sidebar Footer Profile & Quick Links */}
        <div className="p-3 flex flex-col gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <Link href="/kiosk" target="_blank" rel="noopener noreferrer" className="flex-1">
              <Button variant="secondary" size="sm" fullWidth className="gap-1.5 text-xs">
                <Monitor className="w-3.5 h-3.5" />
                <span>Kiosk</span>
              </Button>
            </Link>
            <Link href="/" className="flex-1">
              <Button variant="tertiary" size="sm" fullWidth className="gap-1.5 text-xs">
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Store</span>
              </Button>
            </Link>
          </div>

          <Surface variant="secondary" className="rounded-xl p-2 flex items-center gap-2.5">
            <Avatar size="sm" color="accent" className="shrink-0">
              {rawPhoto && <Avatar.Image src={rawPhoto} alt={userName} />}
              <Avatar.Fallback>{userInitials}</Avatar.Fallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate">{userName}</p>
              <p className="text-[10px] text-muted truncate">Superadmin</p>
            </div>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              aria-label="Sign out"
              onPress={() => signOut()}
              className="text-muted hover:text-danger shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </Surface>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (compact on mobile/tablet, contextual on desktop) */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-surface/90 backdrop-blur-md shadow-xs px-3.5 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              className="lg:hidden shrink-0"
              aria-label="Open admin menu"
              onPress={() => setIsDrawerOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </Button>

            <Link href="/admin/dashboard" className="lg:hidden flex items-center shrink-0">
              <img src="/brand/printmart-logo.webp" alt="PrintMart" className="h-6 w-auto object-contain" />
            </Link>

            <Separator orientation="vertical" className="h-5 lg:hidden" />

            <span className="text-sm sm:text-base font-bold text-foreground truncate">
              {activeNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Chip
              size="sm"
              variant="soft"
              color={onlineCount > 0 ? "success" : "warning"}
              className="lg:hidden"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current mr-1" />
              <Chip.Label className="text-[10px] font-bold tabular-nums">
                {onlineCount}/{totalCount} Live
              </Chip.Label>
            </Chip>

            <Link href="/kiosk" target="_blank" rel="noopener noreferrer" className="hidden sm:block lg:hidden">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <Monitor className="w-3.5 h-3.5" />
                <span>Kiosk</span>
              </Button>
            </Link>

            <div className="hidden sm:flex lg:hidden items-center gap-1.5">
              <Avatar size="sm" color="accent">
                {rawPhoto && <Avatar.Image src={rawPhoto} alt={userName} />}
                <Avatar.Fallback>{userInitials}</Avatar.Fallback>
              </Avatar>
              <Button
                isIconOnly
                variant="ghost"
                size="sm"
                aria-label="Sign out"
                onPress={() => signOut()}
              >
                <LogOut className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-8 min-w-0">
          {children}
        </main>
      </div>

      {/* ── Mobile Fixed Bottom Quick-Navigation Bar (< lg) ── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-lg shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-5 gap-1">
          {mobileQuickTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = pathname === tab.href;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className="block"
              >
                <Button
                  variant={isActive ? "primary" : "ghost"}
                  size="sm"
                  fullWidth
                  className={`flex-col h-12 gap-0.5 px-1 rounded-xl ${
                    isActive ? "font-bold" : "text-muted"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-[10px] leading-none truncate">{tab.label}</span>
                </Button>
              </Link>
            );
          })}

          <Button
            variant={isDrawerOpen ? "secondary" : "ghost"}
            size="sm"
            fullWidth
            onPress={() => setIsDrawerOpen(true)}
            className="flex-col h-12 gap-0.5 px-1 rounded-xl text-muted"
          >
            <MoreHorizontal className="w-4 h-4 shrink-0" />
            <span className="text-[10px] leading-none">More</span>
          </Button>
        </div>
      </nav>

      {/* ── Mobile / Tablet Slide-Over Drawer (Pure HeroUI v3 Drawer) ── */}
      <Drawer.Backdrop isOpen={isDrawerOpen} onOpenChange={setIsDrawerOpen} variant="blur">
        <Drawer.Content placement="left" className="admin-v3-shell w-[82vw] max-w-[300px]">
          <Drawer.Dialog className="h-full flex flex-col bg-surface text-foreground">
            <Drawer.CloseTrigger />
            <Drawer.Header className="pb-2">
              <div className="flex items-center gap-2.5">
                <img src="/brand/printmart-logo.webp" alt="PrintMart" className="h-6.5 w-auto object-contain" />
                <Chip size="sm" variant="soft" color="accent">
                  <Chip.Label className="text-[10px] font-bold uppercase">Admin</Chip.Label>
                </Chip>
              </div>
              <Drawer.Heading className="sr-only">Admin Navigation Menu</Drawer.Heading>
            </Drawer.Header>

            <Separator />

            <Drawer.Body className="flex-1 overflow-y-auto px-3 py-3">
              <Surface variant="secondary" className="rounded-xl px-3 py-2 flex items-center justify-between mb-4">
                <span className="text-xs font-semibold text-muted">Fleet Status</span>
                <Chip size="sm" variant="soft" color={onlineCount > 0 ? "success" : "warning"}>
                  <Chip.Label className="text-[10px] font-bold tabular-nums">
                    {onlineCount} Online / {totalCount}
                  </Chip.Label>
                </Chip>
              </Surface>

              {renderNavContent(() => setIsDrawerOpen(false))}
            </Drawer.Body>

            <Separator />

            <Drawer.Footer className="flex flex-col gap-2.5 p-3">
              <div className="grid grid-cols-2 gap-2 w-full">
                <Link href="/kiosk" target="_blank" rel="noopener noreferrer" onClick={() => setIsDrawerOpen(false)}>
                  <Button variant="secondary" size="sm" fullWidth className="gap-1.5">
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Kiosk</span>
                  </Button>
                </Link>
                <Link href="/" onClick={() => setIsDrawerOpen(false)}>
                  <Button variant="tertiary" size="sm" fullWidth className="gap-1.5">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Store</span>
                  </Button>
                </Link>
              </div>

              <Surface variant="secondary" className="rounded-xl p-2.5 flex items-center gap-2.5 w-full">
                <Avatar size="sm" color="accent" className="shrink-0">
                  {rawPhoto && <Avatar.Image src={rawPhoto} alt={userName} />}
                  <Avatar.Fallback>{userInitials}</Avatar.Fallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground truncate">{userName}</p>
                  <p className="text-[10px] text-muted truncate">{user.email}</p>
                </div>
                <Button
                  isIconOnly
                  variant="ghost"
                  size="sm"
                  aria-label="Sign out"
                  onPress={() => {
                    setIsDrawerOpen(false);
                    signOut();
                  }}
                >
                  <LogOut className="w-4 h-4 text-danger" />
                </Button>
              </Surface>
            </Drawer.Footer>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </div>
  );
}
