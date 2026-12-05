"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BarChart3,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  SlidersHorizontal,
  Truck,
  X,
  type LucideIcon,
} from "lucide-react";
import { canAccessPath } from "@/lib/navigation";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { useIdentity } from "./identity-provider";

type NavItem = { href: string; label: string; short: string; icon: LucideIcon };

const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Sales",
    items: [
      { href: "/dashboard", label: "Sales Dashboard", short: "Sales", icon: LayoutDashboard },
    ],
  },
  {
    title: "Raw Inventory",
    items: [
      { href: "/inventory", label: "Stock Overview", short: "Stock", icon: Package },
      { href: "/inventory/receive", label: "Receive Stock", short: "Receive", icon: Truck },
      { href: "/inventory/release", label: "Release Stock", short: "Release", icon: ArrowUpRight },
      { href: "/inventory/approvals", label: "Approvals", short: "Approve", icon: ClipboardCheck },
      { href: "/inventory/adjustments", label: "Adjustments", short: "Adjust", icon: SlidersHorizontal },
      { href: "/inventory/ledger", label: "Stock Ledger", short: "Ledger", icon: History },
      { href: "/inventory/reports", label: "Reports & Alerts", short: "Reports", icon: BarChart3 },
    ],
  },
  {
    title: "Account",
    items: [{ href: "/admin", label: "Admin", short: "Admin", icon: Settings }],
  },
];

/**
 * Thumb-reachable shortcuts per role, most frequent work first. The drawer
 * still holds the full menu; these are the four tasks staff do all day.
 */
const quickLinks: Record<Role, string[]> = {
  owner: ["/dashboard", "/inventory", "/inventory/receive", "/inventory/release"],
  manager: ["/inventory/approvals", "/inventory", "/inventory/receive", "/inventory/release"],
  storekeeper: ["/inventory", "/inventory/receive", "/inventory/release", "/inventory/adjustments"],
  auditor: ["/inventory", "/inventory/ledger", "/inventory/reports", "/inventory/adjustments"],
  kitchen_staff: ["/inventory"],
};

const roleLabel: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  storekeeper: "Storekeeper",
  kitchen_staff: "Kitchen staff",
  auditor: "Auditor",
};

function initials(name: string | null) {
  if (!name) return "HT";
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("") || "HT";
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { role, fullName, canAuthorizeReleases } = useIdentity();

  async function signOut() {
    setSigningOut(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    // Full reload clears the previous user's client cache and navigation.
    window.location.assign("/login");
  }

  // The server layout supplies identity, so the menu is correct on first paint.
  const visibleGroups = groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          canAccessPath(role, item.href) &&
          (item.href !== "/inventory/approvals" || canAuthorizeReleases),
      ),
    }))
    .filter((group) => group.items.length > 0);
  const visibleItems = visibleGroups.flatMap((group) => group.items);

  const pageTitle =
    [...visibleItems]
      .sort((a, b) => b.href.length - a.href.length)
      .find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.label ??
    "Hifeh";

  const bottomItems = quickLinks[role]
    .map((href) => visibleItems.find((item) => item.href === href))
    .filter((item): item is NavItem => Boolean(item));
  const moreActive = !bottomItems.some((item) => item.href === pathname);

  // Close the drawer on navigation and lock the page behind it while open.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  function navLinks(className: string, iconClass: string) {
    return visibleGroups.map((group) => (
      <div key={group.title} className={className}>
        <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-cream/35">
          {group.title}
        </p>
        <div className="grid gap-1">
          {group.items.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition duration-150",
                  active
                    ? "bg-cream text-palm-950 shadow-sm"
                    : "text-cream/70 hover:bg-white/[0.07] hover:text-cream",
                )}
              >
                <Icon
                  className={cn(
                    iconClass,
                    "shrink-0 transition-colors",
                    active ? "text-brand-600" : "text-cream/45 group-hover:text-cream/80",
                  )}
                  aria-hidden
                />
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    ));
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
      {/* Desktop sidebar */}
      <aside className="relative z-20 hidden flex-col border-b border-palm-900/70 bg-palm-950 text-cream lg:sticky lg:top-0 lg:flex lg:h-screen lg:border-b-0">
        <div aria-hidden className="sidebar-texture pointer-events-none absolute inset-0 opacity-40" />

        <div className="relative flex items-center gap-3 px-5 py-5">
          <div className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-cream shadow-lg shadow-black/25 ring-1 ring-white/15">
            <Image
              src="/logo.png"
              alt="Hifeh Tasty Kitchen"
              width={44}
              height={44}
              className="h-9 w-9 object-contain"
              priority
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-semibold leading-none tracking-tight text-cream">
              Hifeh
            </p>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.24em] text-cream/45">
              Tasty Kitchen
            </p>
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className="relative mt-2 flex flex-col gap-5 overflow-y-auto px-4 pb-4"
        >
          {navLinks("", "h-4 w-4")}
        </nav>

        <div className="relative mt-auto border-t border-white/10 p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-300/15 text-xs font-bold text-gold-200">
              {initials(fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-cream">{fullName ?? "User"}</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cream/45">
                {roleLabel[role]}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              aria-label="Sign out"
              title="Sign out"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-cream/55 transition hover:bg-white/10 hover:text-cream disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile app bar */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-cream/90 backdrop-blur-md lg:hidden">
          <div
            className="flex min-h-14 items-center gap-3 px-4"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
          <Link
            href={role === "owner" ? "/dashboard" : "/inventory"}
            className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-black/5"
            aria-label="Hifeh Tasty Kitchen home"
          >
            <Image
              src="/logo.png"
              alt=""
              width={36}
              height={36}
              className="h-7 w-7 object-contain"
            />
          </Link>
          <p className="min-w-0 flex-1 truncate font-display text-base font-semibold tracking-tight text-ink">
            {pageTitle}
          </p>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-white text-ink shadow-sm transition active:scale-95"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </header>

      <main className="min-w-0 px-4 pb-32 pt-5 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto w-full max-w-[1180px]">{children}</div>
      </main>

      {/* Bottom quick navigation */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 shadow-[0_-8px_24px_rgba(28,26,22,0.07)] backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className="mx-auto grid max-w-md"
          style={{ gridTemplateColumns: `repeat(${bottomItems.length + 1}, minmax(0, 1fr))` }}
        >
          {bottomItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 pb-1.5 pt-1 text-[10px] font-semibold transition",
                  active ? "text-brand-700" : "text-stone-500 active:text-stone-800",
                )}
              >
                <span
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-xl transition",
                    active ? "bg-brand-50" : "bg-transparent",
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                {item.short}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open full menu"
            aria-expanded={menuOpen}
            className={cn(
              "flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 pb-1.5 pt-1 text-[10px] font-semibold transition",
              moreActive ? "text-brand-700" : "text-stone-500 active:text-stone-800",
            )}
          >
            <span
              className={cn(
                "grid h-8 w-8 place-items-center rounded-xl",
                moreActive ? "bg-brand-50" : "bg-transparent",
              )}
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden />
            </span>
            More
          </button>
        </div>
      </nav>

      {/* Mobile drawer with the full menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 h-full w-full cursor-default bg-palm-950/60 backdrop-blur-sm"
          />
          <div
            id="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Main navigation"
            className="absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] flex-col bg-palm-950 text-cream shadow-2xl"
          >
            <div
              className="flex items-center gap-3 border-b border-white/10 px-5 pb-4"
              style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-cream">
                <Image
                  src="/logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-8 w-8 object-contain"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-base font-semibold leading-none">Hifeh</p>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-cream/45">
                  Tasty Kitchen
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-cream/70 transition hover:bg-white/10 hover:text-cream"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <nav
              aria-label="All pages"
              className="flex-1 overflow-y-auto px-3 py-4"
            >
              <div className="grid gap-5">{navLinks("", "h-4 w-4")}</div>
            </nav>

            <div
              className="border-t border-white/10 p-4"
              style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
            >
              <div className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-300/15 text-xs font-bold text-gold-200">
                  {initials(fullName)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-cream">{fullName ?? "User"}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cream/45">
                    {roleLabel[role]}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  disabled={signingOut}
                  aria-label="Sign out"
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-cream/60 transition hover:bg-white/10 hover:text-cream disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
