"use client";

import { useState, type FormEvent } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, SlidersHorizontal } from "lucide-react";
import { Badge, Card, DataTable, EmptyState, LoadMore, PageHeader } from "@/components/ui";
import { getJson, sendJson } from "@/lib/client-api";
import { formatLocalDateTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useIdentity } from "./identity-provider";

type Item = { id: string; name: string; unit: string };
type Adjustment = {
  id: string;
  reference_no: string;
  item_id: string;
  quantity_change: number;
  unit: string;
  reason: string;
  status: string;
  balance_before: number | null;
  balance_after: number | null;
  created_at: string;
};
type Result = { reference_no: string; status: string };

const PAGE_SIZE = 100;
const MAX_ROWS = 500;

const badgeClass: Record<string, string> = {
  pending: "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200",
  authorized: "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200",
  rejected: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200",
};

export function AdjustmentsClient() {
  const queryClient = useQueryClient();
  const { role } = useIdentity();
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const adjustments = useQuery({
    queryKey: ["adjustments", limit],
    queryFn: () => getJson<Adjustment[]>(`/api/adjustments?limit=${limit}`),
    placeholderData: keepPreviousData,
  });

  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      sendJson<Result>("/api/adjustments", "POST", {
        item_id: itemId,
        quantity_change: Number(quantity),
        reason,
      }),
    onSuccess: (result) => {
      toast.success(`Adjustment ${result.reference_no} submitted for approval`);
      setItemId("");
      setQuantity("");
      setReason("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["adjustments"] });
    },
    onError: (caught) => {
      setError(caught.message);
      toast.error(caught.message);
    },
  });

  const allowed = can(role, "create_release");
  const itemMap = new Map((items.data ?? []).map((item) => [item.id, item]));
  const rows = adjustments.data ?? [];

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!itemId || !reason || !quantity || Number(quantity) === 0) {
      setError("Select an item, enter a non-zero quantity and a reason.");
      return;
    }
    save.mutate();
  }

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Stock Adjustment"
        description="Correct balances for spoilage, returns or counting errors. A manager approves before stock changes."
        action={
          <Badge className={allowed ? "bg-palm-50 text-palm-800" : "bg-stone-100 text-stone-600"}>
            {allowed ? "Can request" : "View only"}
          </Badge>
        }
      />

      {!allowed && (
        <div className="alert alert-warning mb-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>Your role can review adjustments, but cannot request them.</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">New adjustment</h2>
            <p className="mt-0.5 text-xs text-stone-500">Positive adds stock; negative reduces it.</p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
          </span>
        </div>
        <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <label className="text-sm">
            <span className="field-label">Item</span>
            <select
              required
              value={itemId}
              onChange={(event) => setItemId(event.target.value)}
              className="field"
            >
              <option value="">Select item</option>
              {(items.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.unit})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="field-label">Quantity change (+ / −)</span>
            <input
              type="number"
              step="0.001"
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="field"
              placeholder="e.g. -2.5"
            />
            <span className="field-hint">Use a negative number for spoilage or loss.</span>
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="field-label">Reason</span>
            <input
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="field"
              placeholder="e.g. Spoiled in storage"
            />
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!allowed || save.isPending}
              className="btn btn-primary max-sm:w-full"
            >
              {save.isPending ? "Submitting…" : "Request Adjustment"}
            </button>
          </div>
        </form>
      </Card>

      <div className="mb-3 mt-8 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight">Adjustment history</h2>
          <p className="mt-0.5 text-xs text-stone-500">Every request, approved or rejected, stays on record.</p>
        </div>
      </div>
      <DataTable
        headers={[
          "Reference",
          "Item",
          { label: "Change", className: "hidden sm:table-cell" },
          { label: "Before → After", className: "hidden md:table-cell" },
          { label: "Reason", className: "hidden lg:table-cell" },
          "Status",
          { label: "Date (WAT)", className: "hidden lg:table-cell" },
        ]}
      >
        {rows.map((adjustment) => {
          const change = Number(adjustment.quantity_change);
          return (
            <tr key={adjustment.id}>
              <td className="font-semibold text-ink">{adjustment.reference_no}</td>
              <td>
                <p className="font-medium text-ink">
                  {itemMap.get(adjustment.item_id)?.name ?? adjustment.item_id}
                </p>
                {/* Phones: the hidden columns fold into this secondary line. */}
                <p className="mt-0.5 text-xs text-stone-500 sm:hidden">
                  <span className={change < 0 ? "font-semibold text-red-600" : "font-semibold text-palm-700"}>
                    {change > 0 ? "+" : ""}
                    {change} {adjustment.unit}
                  </span>
                  {" · "}
                  {formatLocalDateTime(adjustment.created_at)}
                </p>
                <p className="mt-0.5 line-clamp-1 text-xs text-stone-500 lg:hidden">
                  {adjustment.reason}
                </p>
              </td>
              <td className="num hidden sm:table-cell">
                {change > 0 ? "+" : ""}
                {change} {adjustment.unit}
              </td>
              <td className="num hidden text-stone-600 md:table-cell">
                {adjustment.balance_before ?? "—"} → {adjustment.balance_after ?? "—"}
              </td>
              <td className="hidden text-stone-600 lg:table-cell">{adjustment.reason}</td>
              <td>
                <Badge className={badgeClass[adjustment.status] ?? "bg-stone-100 text-stone-700"}>
                  {adjustment.status}
                </Badge>
              </td>
              <td className="hidden text-stone-500 lg:table-cell">
                {formatLocalDateTime(adjustment.created_at)}
              </td>
            </tr>
          );
        })}
        {adjustments.isSuccess && rows.length === 0 && (
          <tr>
            <td colSpan={7} className="px-4 py-6">
              <EmptyState
                icon={SlidersHorizontal}
                title="No adjustments yet"
                hint="Requests you submit will appear here with their approval status."
              />
            </td>
          </tr>
        )}
      </DataTable>
      {rows.length > 0 && (
        <LoadMore
          shown={rows.length}
          hasMore={rows.length >= limit && limit < MAX_ROWS}
          isLoading={adjustments.isFetching}
          onClick={() => setLimit((current) => Math.min(current + PAGE_SIZE, MAX_ROWS))}
        />
      )}
      <p className="mt-4 text-xs leading-relaxed text-stone-500">
        Adjustments only change stock after a manager approves them.
      </p>
    </>
  );
}
