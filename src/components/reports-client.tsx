"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  FileClock,
  PackageCheck,
  PackageX,
  Scale,
  ScrollText,
} from "lucide-react";
import { Badge, Card, DataTable, EmptyState, LoadMore, PageHeader, StatCard, StockBadge } from "@/components/ui";
import { getJson } from "@/lib/client-api";
import { formatLocalDateTime } from "@/lib/format";
import { reconciliationResult, type ReconcileRow } from "@/lib/reports";
import { cn } from "@/lib/utils";
import type { StockStatus } from "@/lib/status";

type Tab = "stock" | "alerts" | "releases" | "reconcile" | "audit";

type StockItem = {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  reorder_level: number;
  quantity_on_hand: number;
  status: StockStatus;
  last_movement_at: string | null;
};
type StockReport = {
  generated_at: string;
  timezone: string;
  counts: Record<StockStatus, number> & { total: number };
  items: StockItem[];
  low: StockItem[];
};
type ReleasesReport = {
  generated_at: string;
  filters: { status: string | null; from: string | null; to: string | null };
  counts: Record<string, number>;
  totals_by_item: Array<{ item_id: string; item_name: string; quantity: number; unit: string }>;
  releases: Array<{
    id: string;
    reference_no: string;
    requested_at: string;
    status: string;
    requested_by: string;
    collected_by: string;
    reason: string;
    lines: Array<{ id: string; item_id: string; quantity: number; unit: string }>;
  }>;
};
type AuditRow = {
  id: number;
  created_at: string;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: unknown;
};
type AuditReport = {
  generated_at: string;
  rows: AuditRow[];
};

const RELEASE_PAGE_SIZE = 200;
const AUDIT_PAGE_SIZE = 100;
const MAX_ROWS = 500;

const tabs: Array<{ id: Tab; label: string }> = [
  { id: "stock", label: "Stock status" },
  { id: "alerts", label: "Alerts" },
  { id: "releases", label: "Releases" },
  { id: "reconcile", label: "Reconciliation" },
  { id: "audit", label: "Audit log" },
];

const statusBadge: Record<string, string> = {
  pending: "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200",
  authorized: "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200",
  rejected: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200",
  cancelled: "bg-stone-100 text-stone-700 ring-1 ring-inset ring-stone-200",
};

const auditActions = [
  { value: "pos_login_success", label: "Signed in" },
  { value: "release_created", label: "Release requested" },
  { value: "release_authorized", label: "Release authorized" },
  { value: "release_rejected", label: "Release rejected" },
  { value: "release_cancelled", label: "Release cancelled" },
  { value: "receipt_saved", label: "Stock received" },
  { value: "stock_adjustment_requested", label: "Adjustment requested" },
  { value: "stock_adjustment_authorized", label: "Adjustment authorized" },
  { value: "stock_adjustment_rejected", label: "Adjustment rejected" },
  { value: "item_created", label: "Item created" },
  { value: "item_updated", label: "Item updated" },
  { value: "item_deactivated", label: "Item deactivated" },
  { value: "supplier_created", label: "Supplier created" },
  { value: "supplier_updated", label: "Supplier updated" },
];

const auditEntities = [
  { value: "raw_release", label: "Stock release" },
  { value: "raw_adjustment", label: "Stock adjustment" },
  { value: "raw_receipt", label: "Stock receipt" },
  { value: "raw_item", label: "Raw item" },
  { value: "supplier", label: "Supplier" },
  { value: "app_user", label: "Web user" },
];

/** Audit rows store machine names; show a readable label with a safe fallback. */
function humanise(value: string | null | undefined) {
  if (!value) return "—";
  const known = auditActions.find((option) => option.value === value);
  if (known) return known.label;
  return value.replace(/_/g, " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

export function ReportsClient() {
  const [tab, setTab] = useState<Tab>("stock");
  const [releaseStatus, setReleaseStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [auditAction, setAuditAction] = useState("");
  const [auditEntity, setAuditEntity] = useState("");
  const [releaseLimit, setReleaseLimit] = useState(RELEASE_PAGE_SIZE);
  const [auditLimit, setAuditLimit] = useState(AUDIT_PAGE_SIZE);

  useEffect(() => {
    setReleaseLimit(RELEASE_PAGE_SIZE);
  }, [releaseStatus, from, to]);

  useEffect(() => {
    setAuditLimit(AUDIT_PAGE_SIZE);
  }, [auditAction, auditEntity]);

  const stock = useQuery({
    queryKey: ["stock"],
    queryFn: () => getJson<StockReport>("/api/stock"),
    enabled: tab === "stock" || tab === "alerts",
  });
  const releases = useQuery({
    queryKey: ["reports", "releases", releaseStatus, from, to, releaseLimit],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(releaseLimit) });
      if (releaseStatus) params.set("status", releaseStatus);
      if (from && to) {
        params.set("from", from);
        params.set("to", to);
      }
      const query = params.toString();
      return getJson<ReleasesReport>(`/api/reports/releases?${query}`);
    },
    enabled: tab === "releases",
    placeholderData: keepPreviousData,
  });
  const reconcile = useQuery({ queryKey: ["stock", "reconcile"], queryFn: () => getJson<ReconcileRow[]>("/api/stock/reconcile"), enabled: tab === "reconcile" });
  const audit = useQuery({
    queryKey: ["audit", auditAction, auditEntity, auditLimit],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(auditLimit) });
      if (auditAction) params.set("action", auditAction);
      if (auditEntity) params.set("entity_type", auditEntity);
      return getJson<AuditReport>(`/api/audit?${params.toString()}`);
    },
    enabled: tab === "audit",
    placeholderData: keepPreviousData,
  });

  // The alerts tab reuses the same stock snapshot, so every tab resolves.
  const activeQuery = { stock, alerts: stock, releases, reconcile, audit }[tab];
  const error = activeQuery.error as Error | undefined;
  const reconciliation = reconciliationResult(reconcile.data ?? []);
  const releaseRows = releases.data?.releases ?? [];
  const auditRows = audit.data?.rows ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Reports & Alerts"
        description="Stock status, movement history, reconciliation and the audit trail in one place."
      />
      <div className="segmented mb-5 max-sm:grid max-sm:grid-cols-2" role="group" aria-label="Report type">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-pressed={tab === item.id}
            className={cn("segment", tab === item.id && "segment-active")}
          >
            {item.label}
          </button>
        ))}
      </div>
      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error.message}</span>
        </div>
      )}

      {tab === "stock" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Healthy" value={stock.data?.counts.healthy ?? "—"} icon={PackageCheck} tone="palm" hint="Above reorder level" />
            <StatCard label="Low stock" value={stock.data?.counts.low ?? "—"} icon={AlertTriangle} tone="gold" hint="Balance ≤ reorder level" />
            <StatCard label="Out of stock" value={stock.data?.counts.out ?? "—"} icon={PackageX} tone="red" hint="Balance at zero" />
          </div>
          <div className="mt-6">
            <DataTable
              headers={[
                "Item",
                { label: "Category", className: "hidden sm:table-cell" },
                { label: "Unit", className: "hidden sm:table-cell" },
                "Balance",
                { label: "Reorder level", className: "hidden md:table-cell" },
                "Status",
                { label: "Last movement", className: "hidden lg:table-cell" },
              ]}
            >
              {(stock.data?.items ?? []).map((item) => (
                <tr key={item.id}>
                  <td>
                    <p className="font-semibold text-ink">{item.name}</p>
                    <p className="mt-0.5 text-xs text-stone-500 sm:hidden">
                      {item.category ?? "Uncategorised"} · reorder {item.reorder_level} {item.unit}
                    </p>
                  </td>
                  <td className="hidden text-stone-500 sm:table-cell">{item.category ?? "—"}</td>
                  <td className="hidden text-stone-600 sm:table-cell">{item.unit}</td>
                  <td className="num font-medium">{item.quantity_on_hand}</td>
                  <td className="num hidden text-stone-600 md:table-cell">{item.reorder_level}</td>
                  <td><StockBadge status={item.status} /></td>
                  <td className="hidden text-xs text-stone-500 lg:table-cell">{item.last_movement_at ? formatLocalDateTime(item.last_movement_at) : "—"}</td>
                </tr>
              ))}
              {stock.isSuccess && (stock.data?.items.length ?? 0) === 0 && (
                <tr><td colSpan={7} className="px-4 py-6"><EmptyState icon={PackageCheck} title="No items yet" /></td></tr>
              )}
            </DataTable>
          </div>
          {stock.data && (
            <p className="mt-3 text-xs text-stone-500">Generated {formatLocalDateTime(stock.data.generated_at)} · West Africa Time</p>
          )}
        </>
      )}

      {tab === "alerts" && (
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight">Items needing attention</h2>
              <p className="mt-0.5 text-xs text-stone-500">Low when balance ≤ reorder level; Out overrides Low.</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gold-50 text-gold-700">
              <AlertTriangle className="h-4 w-4" aria-hidden />
            </span>
          </div>
          <div className="mt-4">
            <DataTable headers={["Item", "Unit", "Balance", "Reorder level", "Status"]}>
              {(stock.data?.low ?? []).map((item) => (
                <tr key={item.id}>
                  <td className="font-semibold text-ink">{item.name}</td>
                  <td className="text-stone-600">{item.unit}</td>
                  <td className="num font-medium">{item.quantity_on_hand}</td>
                  <td className="num text-stone-600">{item.reorder_level}</td>
                  <td><StockBadge status={item.status} /></td>
                </tr>
              ))}
              {stock.isSuccess && (stock.data?.low ?? []).length === 0 && (
                <tr><td colSpan={5} className="px-4 py-6"><EmptyState title="No alerts" hint="All items are above reorder level." /></td></tr>
              )}
            </DataTable>
          </div>
          <p className="mt-3 text-xs text-stone-500">Alerts also appear at the top of Stock Overview.</p>
        </Card>
      )}

      {tab === "releases" && (
        <>
          <Card>
            <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
              <label className="text-sm">
                <span className="field-label">Status</span>
                <select value={releaseStatus} onChange={(event) => setReleaseStatus(event.target.value)} className="field w-full sm:w-auto">
                  <option value="">All</option>
                  <option value="pending">Pending</option>
                  <option value="authorized">Authorized</option>
                  <option value="rejected">Rejected</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
                <label className="text-sm">
                  <span className="field-label">From (WAT)</span>
                  <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="field w-full sm:w-auto" />
                </label>
                <label className="text-sm">
                  <span className="field-label">To (WAT)</span>
                  <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="field w-full sm:w-auto" />
                </label>
              </div>
            </div>
          </Card>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {Object.entries(releases.data?.counts ?? {}).map(([status, count]) => (
              <StatCard key={status} label={status.charAt(0).toUpperCase() + status.slice(1)} value={count} tone="plain" />
            ))}
          </div>
          <div className="mt-6">
            <DataTable
              headers={[
                "Reference",
                "Status",
                "Lines",
                { label: "Date (WAT)", className: "hidden sm:table-cell" },
                { label: "Requested by", className: "hidden md:table-cell" },
                { label: "Collected by", className: "hidden lg:table-cell" },
                { label: "Reason", className: "hidden lg:table-cell" },
              ]}
            >
              {releaseRows.map((release) => (
                <tr key={release.id}>
                  <td>
                    <p className="font-semibold text-ink">{release.reference_no}</p>
                    <p className="mt-0.5 text-xs text-stone-500 sm:hidden">
                      {formatLocalDateTime(release.requested_at)} · {release.requested_by}
                    </p>
                  </td>
                  <td><Badge className={statusBadge[release.status] ?? "bg-stone-100 text-stone-700"}>{release.status}</Badge></td>
                  <td className="num">{release.lines?.length ?? 0}</td>
                  <td className="hidden text-stone-500 sm:table-cell">{formatLocalDateTime(release.requested_at)}</td>
                  <td className="hidden md:table-cell">{release.requested_by}</td>
                  <td className="hidden lg:table-cell">{release.collected_by}</td>
                  <td className="hidden text-stone-600 lg:table-cell">{release.reason}</td>
                </tr>
              ))}
              {releases.isSuccess && releaseRows.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6"><EmptyState icon={FileClock} title="No releases in range" hint="Try a wider date range or a different status." /></td></tr>
              )}
            </DataTable>
            {releaseRows.length > 0 && (
              <LoadMore
                shown={releaseRows.length}
                hasMore={releaseRows.length >= releaseLimit && releaseLimit < MAX_ROWS}
                isLoading={releases.isFetching}
                onClick={() => setReleaseLimit((current) => Math.min(current + RELEASE_PAGE_SIZE, MAX_ROWS))}
              />
            )}
          </div>
          {(releases.data?.totals_by_item.length ?? 0) > 0 && (
            <Card className="mt-4">
              <h2 className="font-display text-lg font-semibold tracking-tight">Quantity released by item</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {releases.data?.totals_by_item.map((total) => (
                  <li key={total.item_id} className="flex justify-between rounded-xl bg-stone-50 px-3.5 py-2.5 text-sm">
                    <span>{total.item_name}</span>
                    <span className="num font-semibold">{total.quantity} {total.unit}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {tab === "reconcile" && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge className={reconcile.isSuccess ? (reconciliation.passed ? "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200" : "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200") : "bg-stone-100 text-stone-700"}>
              {reconcile.isSuccess ? (reconciliation.passed ? "Balanced" : "Investigate") : "Awaiting data"}
            </Badge>
            <span className="text-sm text-stone-500">{reconciliation.checked} items checked</span>
          </div>
          <DataTable headers={["Item", "Ledger sum", "Recorded balance", "Difference"]}>
            {(reconcile.data ?? []).map((row) => (
              <tr key={row.item_id}>
                <td className="font-semibold text-ink">{row.item_name}</td>
                <td className="num">{Number(row.ledger_balance)}</td>
                <td className="num">{Number(row.recorded_balance)}</td>
                <td className={cn("num", Number(row.difference) !== 0 ? "font-semibold text-red-600" : "text-palm-700")}>
                  {Number(row.difference)}
                </td>
              </tr>
            ))}
            {reconcile.isSuccess && (reconcile.data ?? []).length === 0 && (
              <tr><td colSpan={4} className="px-4 py-6"><EmptyState icon={Scale} title="No items to reconcile" /></td></tr>
            )}
          </DataTable>
          <p className="mt-3 text-xs text-stone-500">
            A difference of zero means the recorded balance matches the movement history.
          </p>
        </>
      )}

      {tab === "audit" && (
        <>
          <Card>
            <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
              <label className="text-sm">
                <span className="field-label">Action</span>
                <select
                  value={auditAction}
                  onChange={(event) => setAuditAction(event.target.value)}
                  className="field w-full sm:w-auto"
                >
                  <option value="">All actions</option>
                  {auditActions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="field-label">Record type</span>
                <select
                  value={auditEntity}
                  onChange={(event) => setAuditEntity(event.target.value)}
                  className="field w-full sm:w-auto"
                >
                  <option value="">All records</option>
                  {auditEntities.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <span className="pb-2.5 text-xs text-stone-500">
                Newest entries first. Load more to go further back.
              </span>
            </div>
          </Card>
          <div className="mt-4">
            <DataTable
              headers={[
                "Action",
                { label: "Date/time (WAT)", className: "hidden sm:table-cell" },
                { label: "Actor role", className: "hidden md:table-cell" },
                { label: "Entity", className: "hidden lg:table-cell" },
                { label: "Entity id", className: "hidden xl:table-cell" },
                { label: "Details", className: "hidden lg:table-cell" },
              ]}
            >
              {auditRows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <p className="font-medium text-ink">{humanise(row.action)}</p>
                    <p className="mt-0.5 text-xs text-stone-500 sm:hidden">
                      {formatLocalDateTime(row.created_at)} · {row.actor_role ?? "system"}
                    </p>
                  </td>
                  <td className="hidden text-stone-500 sm:table-cell">{formatLocalDateTime(row.created_at)}</td>
                  <td className="hidden md:table-cell">{row.actor_role ?? "system"}</td>
                  <td className="hidden lg:table-cell">{humanise(row.entity_type)}</td>
                  <td className="hidden font-mono text-xs xl:table-cell">{row.entity_id ?? "—"}</td>
                  <td className="hidden max-w-xs truncate text-xs text-stone-500 lg:table-cell" title={row.details == null ? undefined : JSON.stringify(row.details)}>
                    {row.details == null ? "—" : JSON.stringify(row.details)}
                  </td>
                </tr>
              ))}
              {audit.isSuccess && auditRows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6"><EmptyState icon={ScrollText} title="No audit rows" /></td></tr>
              )}
            </DataTable>
            {auditRows.length > 0 && (
              <LoadMore
                shown={auditRows.length}
                hasMore={auditRows.length >= auditLimit && auditLimit < MAX_ROWS}
                isLoading={audit.isFetching}
                onClick={() => setAuditLimit((current) => Math.min(current + AUDIT_PAGE_SIZE, MAX_ROWS))}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
