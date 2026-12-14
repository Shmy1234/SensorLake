"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Database,
  Download,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { AskPanel } from "@/components/ai/AskPanel";
import { authClient } from "@/server/auth/client";

const NAV_ITEMS = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/library", label: "Library", icon: FolderOpen },
  { href: "/app/recordings", label: "Recordings", icon: Database },
  { href: "/app/query-lab", label: "Query lab", icon: SlidersHorizontal },
  { href: "/app/chunk-replay", label: "Chunk replay", icon: PlayCircle },
  { href: "/app/benchmarks", label: "Benchmarks", icon: BarChart3 },
  { href: "/app/download", label: "Download", icon: Download },
  { href: "/app/ask", label: "Ask AI", icon: Sparkles },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  user,
  usage,
  recordings,
  turnstileSiteKey = "",
  children,
}: {
  user: { name: string; email: string; isGuest: boolean };
  usage: { used: number; limit: number; remaining: number };
  recordings: Array<{ id: string; label: string }>;
  turnstileSiteKey?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "j") {
        event.preventDefault();
        setAskOpen((v) => !v);
      } else if (event.key === "Escape") {
        setPaletteOpen(false);
        setAskOpen(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleSignOut(): Promise<void> {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  }

  const filteredNav = NAV_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(paletteQuery.trim().toLowerCase()),
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <aside
        aria-label="App navigation"
        className={`hidden shrink-0 flex-col border-r border-[var(--divider)] bg-[var(--surface)] transition-all duration-150 md:flex ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--divider)] px-3">
          <BrandMark href="/app" compact={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/app"
                ? pathname === "/app"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={`flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--surface-2)] text-[var(--accent)]"
                    : "text-[var(--secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed ? <span>{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--divider)] p-3">
          {!collapsed ? (
            <div className="mb-2 min-w-0 text-xs text-[var(--secondary)]">
              <p className="truncate font-medium text-[var(--text)]">{user.name}</p>
              {user.isGuest ? (
                <p className="truncate">Shared guest demo</p>
              ) : (
                <p className="flex min-w-0 font-mono text-[11px]" title={user.email}>
                  <span className="truncate">{user.email.split("@")[0]}</span>
                  {user.email.includes("@") ? (
                    <span className="max-w-[60%] shrink-0 truncate">@{user.email.split("@").slice(1).join("@")}</span>
                  ) : null}
                </p>
              )}
            </div>
          ) : null}
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Sign out</span> : null}
          </button>
        </div>
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="flex w-64 flex-col border-r border-[var(--divider)] bg-[var(--surface)] p-4">
            <div className="flex items-center justify-between pb-4">
              <BrandMark href="/app" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/app"
                    ? pathname === "/app"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                      active
                        ? "bg-[var(--surface-2)] text-[var(--accent)]"
                        : "text-[var(--secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-4 flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--divider)] px-3 text-sm text-[var(--text)]"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
          <button
            type="button"
            aria-label="Close overlay"
            className="flex-1 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--divider)] bg-[var(--bg)]/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--divider)] bg-[var(--surface)] md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3 text-sm text-[var(--secondary)] hover:text-[var(--text)] cursor-pointer"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline">Jump to page...</span>
              <kbd className="rounded border border-[var(--divider)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px]">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {user.isGuest ? (
              <Link
                href="/sign-up"
                className="hidden rounded-lg border border-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-2)] sm:inline-flex"
              >
                Guest demo · Duplicate to my workspace
              </Link>
            ) : null}
            <div className="hidden items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--secondary)] lg:flex">
              <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>AI {usage.remaining}/{usage.limit}</span>
            </div>
            <button
              type="button"
              onClick={() => setAskOpen((v) => !v)}
              aria-expanded={askOpen}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--divider)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Ask</span>
              <kbd
                aria-hidden="true"
                className="hidden rounded border border-[var(--divider)] bg-[var(--surface-2)] px-1 py-0.5 font-mono text-[11px] sm:inline"
              >
                Ctrl+J
              </kbd>
            </button>
            <ThemeToggle />
          </div>
        </header>

        <div className="flex min-w-0 flex-1">
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div key={pathname} className="page-in">{children}</div>
          </main>

          {askOpen ? (
            <aside
              aria-label="Ask SensorLake copilot"
              className="fixed inset-y-0 right-0 z-40 w-full max-w-md overflow-y-auto border-l border-[var(--divider)] bg-[var(--surface)] p-5 shadow-xl lg:static lg:z-auto lg:w-96 lg:shadow-none"
            >
              <div className="mb-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAskOpen(false)}
                  aria-label="Close Ask panel"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--secondary)] hover:bg-[var(--surface-2)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <AskPanel
                recordings={recordings}
                initialUsage={usage}
                compact
                isGuest={user.isGuest}
                turnstileSiteKey={turnstileSiteKey}
              />
            </aside>
          ) : null}
        </div>
      </div>

      {paletteOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              autoFocus
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              placeholder="Go to page..."
              className="w-full rounded-lg border border-[var(--divider)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)]"
            />
            <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto">
              {filteredNav.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <button
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        setPaletteQuery("");
                        router.push(item.href);
                      }}
                      className="flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[var(--text)] hover:bg-[var(--surface-2)] cursor-pointer"
                    >
                      <Icon className="h-4 w-4 text-[var(--accent)]" />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
