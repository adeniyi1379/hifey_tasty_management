"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Badge, DataTable, EmptyState, LoadMore, PageHeader } from "@/components/ui";
import { getJson } from "@/lib/client-api";
import { formatLocalDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type LedgerRow = {
  id: string;
  occurred_at: string;
  movement_type: "receipt" | "release" | "adjustment";
  item_id: string;
  quantity_change: number;
  unit: string;
  balance_before: number;
  balance_after: number;
  reference_no: string;
  actor: string;
  authorizer: string | null;
  reason: string | null;
};
type Item = { id: string; name: string };

const PAGE_SIZE = 100;
const MAX_ROWS = 500;

const badgeClass: Record<string, string> = {
  receipt: "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200",
  release: "bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200",
  adjustment: "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200",
};

export function LedgerClient() {
  const [itemId, setItemId] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });
  const ledger = useQuery({
    queryKey: ["ledger", itemId, limit],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (itemId) params.set("item_id", itemId);
      return getJson<LedgerRow[]>(`/api/ledger?${params.toString()}`);
    },
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [itemId]);

  const itemNames = new Map((items.data ?? []).map((item) => [item.id, item.name]));
  const rows = ledger.data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Stock Ledger"
        description="Every movement in and out of the store, in order. Rows cannot be edited after they are written."
        action={
          <select
            value={itemId}
            onChange={(event) => setItemId(event.target.value)}
            className="field w-auto"
            aria-label="Filter ledger by item"
          >
            <option value="">All items</option>
            {(items.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        }
      />
      {ledger.isError && (
        <div className="alert alert-danger mb-4" role="alert">
          {(ledger.error as Error).message}
        </div>
      )}
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-stone-500">Newest movements first. Load more to go further back.</p>
        {rows.length > 0 && (
          <Badge className="bg-stone-100 text-stone-700">{rows.length} movements</Badge>
        )}
      </div>
      <DataTable headers={["Date/time (WAT)", "Item", "Type", "Change", "Before", "After", "Reference", "Actor / authorizer", "Reason"]}>
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="text-stone-500">{formatLocalDateTime(row.occurred_at)}</td>
            <td className="font-semibold text-ink">{itemNames.get(row.item_id) ?? row.item_id}</td>
            <td>
              <Badge className={badgeClass[row.movement_type] ?? "bg-stone-100 text-stone-700"}>
                {row.movement_type}
              </Badge>
            </td>
            <td className={cn("num font-medium", Number(row.quantity_change) < 0 ? "text-red-600" : "text-palm-700")}>
              {Number(row.quantity_change) > 0 ? "+" : ""}
              {Number(row.quantity_change)} {row.unit}
            </td>
            <td className="num text-stone-600">{Number(row.balance_before)}</td>
            <td className="num text-stone-600">{Number(row.balance_after)}</td>
            <td className="font-medium">{row.reference_no}</td>
            <td className="text-stone-600">
              {row.actor}
              {row.authorizer ? ` / ${row.authorizer}` : ""}
            </td>
            <td className="text-stone-500">{row.reason ?? "—"}</td>
          </tr>
        ))}
        {ledger.isSuccess && rows.length === 0 && (
          <tr>
            <td colSpan={9} className="px-4 py-6">
              <EmptyState
                icon={History}
                title="No movements yet"
                hint="Receipts, releases and adjustments appear here as they happen."
              />
            </td>
          </tr>
        )}
      </DataTable>
      {rows.length > 0 && (
        <LoadMore
          shown={rows.length}
          hasMore={rows.length >= limit && limit < MAX_ROWS}
          isLoading={ledger.isFetching}
          onClick={() => setLimit((current) => Math.min(current + PAGE_SIZE, MAX_ROWS))}
        />
      )}
    </>
  );
}
