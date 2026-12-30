"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/format";
import { normalizePaymentMethod, PAYMENT_METHODS, type PaymentMethodKey } from "@/lib/pos-mapping";

/**
 * Recharts is split into this module so the dashboard shell, KPI cards and
 * period switcher can render before the (large) charting bundle arrives.
 */

/** Charts need numeric sizes, so mirror the `sm` breakpoint in JS. */
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 639px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return narrow;
}

type Payment = { method: string; total: number };
type TopItem = { name: string; quantity: number };
type CategoryTotal = { name: string; total: number };
type Cashier = { name: string; total: number } & Record<PaymentMethodKey, number>;

// 15% shorter than the original 256px charts; the cashier chart reserves room
// for its method legend underneath.
const CHART_HEIGHT = "h-[218px]";
const CASHIER_CHART_HEIGHT = "h-[188px]";
const LABEL_STYLE = { fontSize: 10.5, fill: "#4F4739", fontWeight: 600 };

/**
 * Ranked dimensions get a single-hue ramp: colour carries rank, not identity.
 * Payment methods are nominal, so they share one fixed categorical palette
 * across Cashier performance and Payment breakdown.
 */
const PALM_RAMP = ["#1F4E3D", "#26624B", "#357C5F", "#57997C", "#85B99F", "#B3D5C2"];
const GOLD_RAMP = ["#775013", "#966710", "#B98514", "#D5A023", "#E4B944", "#EED383"];
const METHOD_COLOURS: Record<PaymentMethodKey, string> = {
  cash: "#C74B1E",
  transfer: "#357C5F",
  card: "#D5A023",
  other: "#9C9486",
};
const METHOD_LABELS: Record<PaymentMethodKey, string> = {
  cash: "Cash",
  transfer: "Transfer",
  card: "Card",
  other: "Other",
};

const compactFormatter = new Intl.NumberFormat("en-NG", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const countFormatter = new Intl.NumberFormat("en-NG");

function moneyTick(value: number) {
  return `₦${compactFormatter.format(value)}`;
}

function rampAt(ramp: string[], index: number) {
  return ramp[Math.min(index, ramp.length - 1)];
}

function prettify(value: string) {
  return value.replace(/_/g, " ").replace(/^\w/, (character) => character.toUpperCase());
}

type TooltipEntry = { name?: string | number; value?: number | string };

function ChartTooltip({
  active,
  payload,
  label,
  total,
  money = true,
  shareLabel = "of total",
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  total: number;
  money?: boolean;
  shareLabel?: string;
}) {
  if (!active || !payload?.length) return null;
  const entry = payload[0];
  const value = Number(entry.value ?? 0);
  const share = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div className="rounded-xl border border-line bg-paper-raised px-3 py-2 shadow-card">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">
        {prettify(String(label ?? entry.name ?? ""))}
      </p>
      <p className="mt-1 text-sm font-semibold text-stone-900">
        {money ? formatMoney(value) : `${countFormatter.format(value)} sold`}
      </p>
      <p className="mt-0.5 text-[11px] text-stone-500">
        {share}% {shareLabel}
      </p>
    </div>
  );
}

function MethodLegend({ methods }: { methods: PaymentMethodKey[] }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-600">
      {methods.map((method) => (
        <span key={method} className="inline-flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: METHOD_COLOURS[method] }}
            aria-hidden
          />
          {METHOD_LABELS[method]}
        </span>
      ))}
    </div>
  );
}

function CashierTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: Array<{ payload?: Cashier }>;
  total: number;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const share = total > 0 ? Math.round((row.total / total) * 100) : 0;
  const methods: PaymentMethodKey[] = [...PAYMENT_METHODS, ...(row.other > 0 ? (["other"] as const) : [])];
  return (
    <div className="min-w-[172px] rounded-xl border border-line bg-paper-raised px-3 py-2 shadow-card">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">
        {prettify(row.name)}
      </p>
      <div className="mt-1.5 space-y-1">
        {methods.map((method) => (
          <div key={method} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-stone-600">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: METHOD_COLOURS[method] }}
                aria-hidden
              />
              {METHOD_LABELS[method]}
            </span>
            <span className="font-semibold text-stone-900">{formatMoney(row[method])}</span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-line pt-1.5 text-xs">
        <span className="font-semibold text-stone-700">Total</span>
        <span className="font-semibold text-stone-900">{formatMoney(row.total)}</span>
      </div>
      <p className="mt-0.5 text-[11px] text-stone-500">{share}% of paid sales</p>
    </div>
  );
}

export function CashierChart({ data }: { data: Cashier[] }) {
  const total = data.reduce((sum, row) => sum + row.total, 0);
  const narrow = useNarrow();
  const hasOther = data.some((row) => row.other > 0);
  const methods: PaymentMethodKey[] = [...PAYMENT_METHODS, ...(hasOther ? (["other"] as const) : [])];
  const lastMethod = methods[methods.length - 1];
  const leader = data[0];

  // Recharts passes the bar index (not the row payload) to label content.
  // Anchoring to the last stacked segment puts the total at the bar's end.
  function CashierTotalLabel({
    x,
    y,
    width,
    height,
    index,
  }: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    index?: number;
  }) {
    const total = data[index ?? 0]?.total ?? 0;
    return (
      <text
        x={(x ?? 0) + (width ?? 0) + 8}
        y={(y ?? 0) + (height ?? 0) / 2}
        dominantBaseline="central"
        style={LABEL_STYLE}
      >
        {moneyTick(total)}
      </text>
    );
  }

  return (
    <>
      <div
        className={CASHIER_CHART_HEIGHT}
        role="img"
        aria-label={`Cashier paid sales by payment method, ranked. ${leader.name} leads with ${formatMoney(leader.total)}: ${formatMoney(leader.cash)} cash, ${formatMoney(leader.transfer)} transfer, ${formatMoney(leader.card)} card.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: narrow ? 48 : 64, bottom: 4, left: 0 }}
            barCategoryGap="26%"
          >
            <CartesianGrid horizontal={false} stroke="#EFE7D8" />
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="name"
              width={narrow ? 78 : 104}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: narrow ? 10 : 11, fill: "#6B604F" }}
            />
            <Tooltip
              content={<CashierTooltip total={total} />}
              cursor={{ fill: "#FAF6EE" }}
            />
            {methods.map((method) => (
              <Bar
                key={method}
                dataKey={method}
                stackId="methods"
                fill={METHOD_COLOURS[method]}
                radius={method === lastMethod ? [0, 6, 6, 0] : undefined}
                barSize={narrow ? 14 : 18}
                isAnimationActive={false}
              >
                {method === lastMethod && (
                  <LabelList content={<CashierTotalLabel />} />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <MethodLegend methods={methods} />
    </>
  );
}

export function CategoryChart({ data }: { data: CategoryTotal[] }) {
  const total = data.reduce((sum, row) => sum + row.total, 0);
  const narrow = useNarrow();
  return (
    <div
      className={CHART_HEIGHT}
      role="img"
      aria-label={`Sales by category, ranked by paid dish revenue. ${data[0].name} leads.`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: narrow ? 48 : 64, bottom: 4, left: 0 }}
          barCategoryGap="26%"
        >
          <CartesianGrid horizontal={false} stroke="#EFE7D8" />
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={narrow ? 84 : 112}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: narrow ? 10 : 11, fill: "#6B604F" }}
          />
          <Tooltip
            content={<ChartTooltip total={total} shareLabel="of dish revenue" />}
            cursor={{ fill: "#FAF6EE" }}
          />
          <Bar
            dataKey="total"
            radius={[0, 6, 6, 0]}
            barSize={narrow ? 12 : 16}
            isAnimationActive={false}
          >
            {data.map((category, index) => (
              <Cell key={`${category.name}-${index}`} fill={rampAt(PALM_RAMP, index)} />
            ))}
            <LabelList
              dataKey="total"
              position="right"
              offset={8}
              formatter={(value: number) => moneyTick(Number(value))}
              style={LABEL_STYLE}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopDishesChart({ data, itemsSold }: { data: TopItem[]; itemsSold: number }) {
  const narrow = useNarrow();
  return (
    <div
      className={CHART_HEIGHT}
      role="img"
      aria-label={`Top dishes by quantity. ${data[0].name} leads with ${data[0].quantity} sold.`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: narrow ? 40 : 56, bottom: 4, left: 0 }}
          barCategoryGap="22%"
        >
          <CartesianGrid horizontal={false} stroke="#EFE7D8" />
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="name"
            width={narrow ? 88 : 118}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: narrow ? 9.5 : 10.5, fill: "#6B604F" }}
          />
          <Tooltip
            content={<ChartTooltip total={itemsSold} money={false} shareLabel="of items sold" />}
            cursor={{ fill: "#FAF6EE" }}
          />
          <Bar
            dataKey="quantity"
            radius={[0, 5, 5, 0]}
            barSize={narrow ? 10 : 12}
            isAnimationActive={false}
          >
            {data.map((dish, index) => (
              <Cell key={`${dish.name}-${index}`} fill={rampAt(GOLD_RAMP, index)} />
            ))}
            <LabelList
              dataKey="quantity"
              position="right"
              offset={8}
              formatter={(value: number) => countFormatter.format(Number(value))}
              style={LABEL_STYLE}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PaymentChart({ data }: { data: Payment[] }) {
  const total = data.reduce((sum, row) => sum + row.total, 0);
  const narrow = useNarrow();
  return (
    <div
      className={CHART_HEIGHT}
      role="img"
      aria-label={`Payment methods share of paid revenue. ${prettify(data[0].method)} is the largest method.`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="total"
            nameKey="method"
            innerRadius={narrow ? 40 : 48}
            outerRadius={narrow ? 64 : 76}
            paddingAngle={2}
            isAnimationActive={false}
          >
            {data.map((payment) => (
              <Cell
                key={payment.method}
                fill={METHOD_COLOURS[normalizePaymentMethod(payment.method)]}
                stroke="#FFFCF5"
                strokeWidth={2}
              />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip total={total} shareLabel="of paid revenue" />} />
          <Legend
            verticalAlign="bottom"
            height={30}
            iconType="circle"
            iconSize={8}
            formatter={(value: string) => METHOD_LABELS[normalizePaymentMethod(String(value))]}
            wrapperStyle={{ fontSize: 12, color: "#6B604F" }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
