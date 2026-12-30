"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  ChartBar,
  ChartColumn,
  Clock3,
  Lock,
  Package,
  ReceiptText,
  RefreshCw,
  TrendingUp,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { cn } from "@/lib/utils";
import { formatLocalDateTime, formatMoney, freshnessMeta, type Freshness } from "@/lib/format";
import type { CashierTotal, DashboardPayload } from "@/lib/dashboard";
import type { Role } from "@/lib/roles";
import { SALES_PERIODS, type SalesPeriod } from "@/lib/sales-periods";

type Payment = { method: string; total: number };
type TopItem = { name: string; quantity: number };
type CategoryTotal = { name: string; total: number };
type Cashier = CashierTotal;
type Sync = { last_synced_at: string | null; freshness: Freshness; stale_threshold_minutes: number };

type Dashboard = {
  restricted: boolean;
  viewer: { role: Role; full_view: boolean };
  period: { period: SalesPeriod; label: string; rangeLabel: string; day: string };
  sales?: {
    total: number;
    paid_orders: number;
    average_order: number | null;
    items_sold?: number;
  };
  payments?: Payment[];
  top_items?: TopItem[];
  categories?: CategoryTotal[];
  cashiers?: Cashier[];
  sync?: Sync;
  generated_at?: string;
};

async function get<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Request failed");
  }
  return response.json() as Promise<T>;
}

// Recharts is heavy; load it on demand so the shell and KPI cards paint first.
const chartLoading = () => <ChartSkeleton />;
const CashierChart = dynamic(
  () => import("./dashboard-charts").then((module) => module.CashierChart),
  { ssr: false, loading: chartLoading },
);
const CategoryChart = dynamic(
  () => import("./dashboard-charts").then((module) => module.CategoryChart),
  { ssr: false, loading: chartLoading },
);
const TopDishesChart = dynamic(
  () => import("./dashboard-charts").then((module) => module.TopDishesChart),
  { ssr: false, loading: chartLoading },
);
const PaymentChart = dynamic(
  () => import("./dashboard-charts").then((module) => module.PaymentChart),
  { ssr: false, loading: chartLoading },
);

const CHART_HEIGHT = "h-[218px]";

function PanelHeader({
  title,
  hint,
  icon: Icon,
  tone,
}: {
  title: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="font-display text-base font-semibold tracking-tight">{title}</h2>
        <p className="mt-0.5 text-xs text-stone-500">{hint}</p>
      </div>
      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", tone)}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
    </div>
  );
}

function ChartSkeleton() {
  return <div className={cn("mt-4 animate-pulse rounded-xl bg-stone-100", CHART_HEIGHT)} />;
}

export function DashboardClient({ initialData }: { initialData?: DashboardPayload }) {
  const [period, setPeriod] = useState<SalesPeriod>("today");
  const dashboard = useQuery({
    queryKey: ["dashboard", period],
    queryFn: () => get<Dashboard>(`/api/dashboard?period=${period}`),
    // Today's payload is rendered on the server, so the first paint needs no fetch.
    initialData: period === "today" ? initialData : undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    // Live for today; wider periods change more slowly and scan more rows.
    refetchInterval: period === "today" ? 60_000 : period === "all" ? 600_000 : 300_000,
  });

  const data = dashboard.data;
  const fullView = data?.viewer.full_view ?? false;
  const payments = data?.payments ?? [];
  const topItems = data?.top_items ?? [];
  const categories = data?.categories ?? [];
  const cashiers = data?.cashiers ?? [];
  const sales = data?.sales;
  const freshness = data?.sync?.freshness ?? "stale";
  const meta = freshnessMeta[freshness];
  const activePeriod = SALES_PERIODS.find((item) => item.key === period) ?? SALES_PERIODS[0];
  const loading = dashboard.isPending && !data;
  const updating = dashboard.isPlaceholderData;
  const error = dashboard.error as Error | undefined;
  const salesLabel = activePeriod.key === "today" ? "Today's sales" : `${activePeriod.label} sales`;

  const cashierTotal = cashiers.reduce((sum, row) => sum + row.total, 0);
  const categoryTotal = categories.reduce((sum, row) => sum + row.total, 0);
  const itemsSold = sales?.items_sold ?? 0;
  const topDishes = topItems.slice(0, 8);

  const cashierHint =
    cashiers.length > 0
      ? `Cash, transfer & card · ${cashiers[0].name} leads (${Math.round((cashiers[0].total / (cashierTotal || 1)) * 100)}%)`
      : "Paid sales by cashier and payment method";
  const categoryHint =
    categories.length > 0
      ? `Leader: ${categories[0].name} · ${Math.round((categories[0].total / (categoryTotal || 1)) * 100)}% of dish revenue`
      : "Share of paid dish revenue";

  async function refresh() {
    await dashboard.refetch();
    toast.success("Dashboard refreshed");
  }

  if (data?.restricted) {
    return (
      <>
        <PageHeader eyebrow="Overview" title="Sales Dashboard" description="Not available for your role" />
        <EmptyState
          icon={Lock}
          title="Sales figures are restricted"
          hint="Kitchen staff see stock status only. Ask a manager or the owner for sales data."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Sales Dashboard"
        description="Paid sales from the till, refreshed on their own. No manual imports."
        action={
          <div className="flex items-center gap-2">
            <Badge className={meta.badge}>
              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden />
              {meta.label}
            </Badge>
            <button onClick={refresh} disabled={dashboard.isFetching} className="btn btn-secondary">
              <RefreshCw
                className={cn("h-4 w-4", dashboard.isFetching && "animate-spin")}
                aria-hidden
              />
              <span className="hidden sm:inline">
                {dashboard.isFetching ? "Refreshing…" : "Refresh"}
              </span>
            </button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="segmented max-sm:grid max-sm:grid-cols-2 max-sm:gap-1.5" role="group" aria-label="Sales period">
          {SALES_PERIODS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setPeriod(option.key)}
              aria-pressed={period === option.key}
              className={cn("segment justify-center", period === option.key && "segment-active")}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className={cn("text-xs text-stone-500", updating && "animate-pulse")}>
          {updating ? "Updating…" : (data?.period.rangeLabel ?? "")}
        </span>
      </div>

      {freshness === "stale" && data && (
        <div className="alert alert-warning mb-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Sales data may be delayed. Last synced:{" "}
            {data.sync?.last_synced_at ? formatLocalDateTime(data.sync.last_synced_at) : "never"}.
          </span>
        </div>
      )}

      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error.message}. Check the connection and try again.</span>
        </div>
      )}

      <div
        className={cn("grid grid-cols-2 gap-3 xl:grid-cols-4", updating && "opacity-60")}
        aria-busy={updating}
      >
        <StatCard
          label={salesLabel}
          value={sales ? formatMoney(sales.total) : "—"}
          hint="Paid orders only"
          icon={Banknote}
          tone="brand"
          compact
        />
        <StatCard
          label="Paid orders"
          value={sales?.paid_orders ?? "—"}
          hint={data?.period.rangeLabel ?? activePeriod.label}
          icon={ReceiptText}
          tone="palm"
          compact
        />
        <StatCard
          label="Average order"
          value={sales?.average_order == null ? "—" : formatMoney(sales.average_order)}
          hint="Across paid orders"
          icon={TrendingUp}
          tone="gold"
          compact
        />
        <StatCard
          label="Items sold"
          value={sales?.items_sold ?? "—"}
          hint="Dishes sold in this period"
          icon={Package}
          tone="plain"
          compact
        />
      </div>

      {fullView && (
        <>
          <div className={cn("mt-6 grid gap-4 xl:grid-cols-12", updating && "opacity-60")}>
            <Card className="p-4 xl:col-span-7">
              <PanelHeader
                title="Cashier performance"
                hint={cashierHint}
                icon={ChartColumn}
                tone="bg-brand-50 text-brand-700"
              />
              {loading ? (
                <ChartSkeleton />
              ) : cashiers.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No cashier sales in this period" />
                </div>
              ) : (
                <div className="mt-4">
                  <CashierChart data={cashiers} />
                </div>
              )}
            </Card>

            <Card className="p-4 xl:col-span-5">
              <PanelHeader
                title="Sales by category"
                hint={categoryHint}
                icon={ChartBar}
                tone="bg-palm-50 text-palm-700"
              />
              {loading ? (
                <ChartSkeleton />
              ) : categories.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No category sales yet" hint="Categories appear once dishes are paid." />
                </div>
              ) : (
                <div className="mt-4">
                  <CategoryChart data={categories} />
                </div>
              )}
            </Card>
          </div>

          <div className={cn("mt-6 grid gap-4 xl:grid-cols-12", updating && "opacity-60")}>
            <Card className="p-4 xl:col-span-7">
              <PanelHeader
                title="Top dishes"
                hint="Best sellers by quantity"
                icon={UtensilsCrossed}
                tone="bg-gold-50 text-gold-700"
              />
              {loading ? (
                <ChartSkeleton />
              ) : topDishes.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No dish lines in this period" hint="Dish sales appear once orders are paid." />
                </div>
              ) : (
                <div className="mt-4">
                  <TopDishesChart data={topDishes} itemsSold={itemsSold} />
                </div>
              )}
            </Card>

            <Card className="p-4 xl:col-span-5">
              <PanelHeader
                title="Payment breakdown"
                hint={
                  payments.length > 0
                    ? `${payments.length} payment methods · share of paid revenue`
                    : "How guests paid in this period"
                }
                icon={Banknote}
                tone="bg-stone-100 text-stone-600"
              />
              {loading ? (
                <ChartSkeleton />
              ) : payments.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No payments in this period" hint="Paid orders will appear here." />
                </div>
              ) : (
                <div className="mt-4">
                  <PaymentChart data={payments} />
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-stone-500">
        <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>
          Times shown in West Africa Time (WAT). Paid orders only; combo components are excluded from
          dish and category sales. Today refreshes every minute, wider periods every 5–10 minutes.
        </span>
      </p>
    </>
  );
}
