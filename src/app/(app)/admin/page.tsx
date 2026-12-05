import { Coins, Settings2, ShieldCheck, TimerReset, UserRound } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { UsersPanel } from "@/components/users-panel";
import { authorizerAllowed } from "@/lib/auth";
import { businessTimezone, currencyCode, refreshSeconds, staleMinutes } from "@/lib/env";
import { requirePageAccess } from "@/lib/page-auth";

const roleSummary = [
  { role: "Owner", access: "Sales, stock, approvals when enabled, and admin" },
  { role: "Manager", access: "Stock, releases and approvals" },
  { role: "Storekeeper", access: "Receive, release and ledger" },
  { role: "Kitchen staff", access: "Stock status only" },
  { role: "Auditor", access: "Read-only reports, ledger and adjustments" },
];

export default async function AdminPage() {
  const identity = await requirePageAccess("/admin");
  const ownerApprovals = await authorizerAllowed(identity.role);
  const currency = currencyCode();

  const configuration = [
    {
      icon: ShieldCheck,
      label: "Owner approvals",
      value: ownerApprovals ? "On — owners can authorize" : "Off — managers authorize",
    },
    {
      icon: TimerReset,
      label: "Dashboard refresh",
      value: `Every ${refreshSeconds()} seconds`,
    },
    {
      icon: TimerReset,
      label: "Delay warning",
      value: `After ${staleMinutes()} minutes without a sale`,
    },
    {
      icon: Coins,
      label: "Time zone & currency",
      value: `${businessTimezone()} · ${currency === "NGN" ? "Naira (₦)" : currency}`,
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Admin"
        description="Who can use this app, what each role can do, and how the store is configured."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight">Configuration</h2>
              <p className="mt-0.5 text-xs text-stone-500">Current live settings.</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <Settings2 className="h-4 w-4" aria-hidden />
            </span>
          </div>
          <ul className="mt-4 grid gap-3">
            {configuration.map((item) => (
              <li key={item.label} className="flex items-start gap-3 rounded-xl bg-stone-50 px-3.5 py-3">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                <div>
                  <p className="text-xs text-stone-500">{item.label}</p>
                  <p className="mt-0.5 text-sm font-medium text-ink">{item.value}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight">Roles</h2>
              <p className="mt-0.5 text-xs text-stone-500">Menu and pages follow these rules.</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-palm-50 text-palm-700">
              <UserRound className="h-4 w-4" aria-hidden />
            </span>
          </div>
          <ul className="mt-4 grid gap-3">
            {roleSummary.map((item) => (
              <li key={item.role} className="rounded-xl border border-line px-3.5 py-3">
                <p className="text-sm font-semibold text-ink">{item.role}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{item.access}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <UsersPanel />
    </>
  );
}
