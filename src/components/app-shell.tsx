"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  BarChart3,
  ClipboardCheck,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  SlidersHorizontal,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { canAccessPath } from "@/lib/navigation";
import type { Role } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { useIdentity } from "./identity-provider";

type NavItem = { href: string; label: string; icon: LucideIcon };

const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Sales",
    items: [{ href: "/dashboard", label: "Sales Dashboard", icon: LayoutDashboard }],
  },
  {
    title: "Raw Inventory",
    items: [
      { href: "/inventory", label: "Stock Overview", icon: Package },
      { href: "/inventory/receive", label: "Receive Stock", icon: Truck },
      { href: "/inventory/release", label: "Release Stock", icon: ArrowUpRight },
      { href: "/inventory/approvals", label: "Approvals", icon: ClipboardCheck },
      { href: "/inventory/adjustments", label: "Adjustments", icon: SlidersHorizontal },
      { href: "/inventory/ledger", label: "Stock Ledger", icon: History },
      { href: "/inventory/reports", label: "Reports & Alerts", icon: BarChart3 },
    ],
  },
  {
    title: "Account",
    items: [{ href: "/admin", label: "Admin", icon: Settings }],
  },
];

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

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="relative z-20 flex flex-col border-b border-palm-900/70 bg-palm-950 text-cream lg:sticky lg:top-0 lg:h-screen lg:border-b-0">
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
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            aria-label="Sign out"
            title="Sign out"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-cream/60 transition hover:bg-white/10 hover:text-cream disabled:opacity-50 lg:hidden"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="no-scrollbar relative flex gap-1 overflow-x-auto px-3 pb-3 lg:mt-2 lg:flex-col lg:gap-5 lg:overflow-visible lg:px-4 lg:pb-0"
        >
          {visibleGroups.map((group) => (
            <div key={group.title} className="flex shrink-0 gap-1 lg:block lg:shrink">
              <p className="sr-only lg:not-sr-only lg:mb-1.5 lg:px-3 lg:text-[10px] lg:font-semibold lg:uppercase lg:tracking-[0.2em] lg:text-cream/35">
                {group.title}
              </p>
              {group.items.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition duration-150",
                      active
                        ? "bg-cream text-palm-950 shadow-sm"
                        : "text-cream/65 hover:bg-white/[0.07] hover:text-cream",
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        active ? "text-brand-600" : "text-cream/45 group-hover:text-cream/80",
                      )}
                      aria-hidden
                    />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="relative mt-auto hidden border-t border-white/10 p-4 lg:block">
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

      <main className="min-w-0 px-4 pb-16 pt-6 sm:px-7 lg:px-10 lg:py-9">
        <div className="mx-auto w-full max-w-[1180px]">{children}</div>
      </main>
    </div>
  );
}
