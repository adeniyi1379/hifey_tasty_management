"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PackageCheck } from "lucide-react";
import { Badge, Card, DataTable, EmptyState, LoadMore, PageHeader } from "@/components/ui";
import { getJson } from "@/lib/client-api";
import { formatLocalDateTime } from "@/lib/format";

type ReceiptLine = {
  id: string;
  item_id: string;
  quantity: number;
  unit: string;
  notes: string | null;
};
type Receipt = {
  id: string;
  reference_no: string;
  received_at: string;
  received_by: string;
  notes: string | null;
  supplier: { name: string } | null;
  lines: ReceiptLine[];
};
type Item = { id: string; name: string };

const PAGE_SIZE = 100;
const MAX_ROWS = 500;

export function ReceiptsClient() {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const receipts = useQuery({
    queryKey: ["receipts", limit],
    queryFn: () => getJson<Receipt[]>(`/api/receipts?limit=${limit}`),
    placeholderData: keepPreviousData,
  });
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });

  const itemNames = new Map((items.data ?? []).map((item) => [item.id, item.name]));
  const rows = receipts.data ?? [];
  const hasMore = rows.length >= limit && limit < MAX_ROWS;

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Receipt History"
        description="Every delivery received into the store, newest first."
        action={
          rows.length > 0 ? (
            <Badge className="bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200">
              {rows.length} receipt{rows.length === 1 ? "" : "s"}
            </Badge>
          ) : undefined
        }
      />
      {receipts.isError && (
        <div className="alert alert-danger mb-4" role="alert">
          {(receipts.error as Error).message}. Check the connection and try again.
        </div>
      )}
      <div className="grid gap-4">
        {receipts.isPending && (
          <Card className="animate-pulse">
            <div className="h-4 w-40 rounded bg-stone-100" />
            <div className="mt-4 h-20 rounded bg-stone-100" />
          </Card>
        )}
        {rows.length === 0 && !receipts.isPending && (
          <EmptyState
            icon={PackageCheck}
            title="No receipts yet"
            hint="Receive stock to create the first record."
          />
        )}
        {rows.map((receipt) => (
          <Card key={receipt.id} className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-stone-50/60 px-4 py-4 sm:px-5">
              <div>
                <p className="font-display text-lg font-semibold tracking-tight">{receipt.reference_no}</p>
                <p className="mt-0.5 text-xs text-stone-500">
                  {formatLocalDateTime(receipt.received_at)} · {receipt.received_by}
                  {receipt.supplier ? ` · ${receipt.supplier.name}` : " · No supplier"}
                </p>
              </div>
              <Badge className="bg-white text-stone-700 ring-1 ring-inset ring-line">
                {receipt.lines?.length ?? 0} line{receipt.lines?.length === 1 ? "" : "s"}
              </Badge>
            </div>
            {receipt.notes && <p className="px-4 pt-4 text-sm text-stone-600 sm:px-5">{receipt.notes}</p>}
            <div className="p-4 sm:p-5">
              <DataTable
                headers={[
                  "Item",
                  "Quantity",
                  { label: "Unit", className: "hidden sm:table-cell" },
                  { label: "Line notes", className: "hidden md:table-cell" },
                ]}
              >
                {(receipt.lines ?? []).map((line) => (
                  <tr key={line.id}>
                    <td className="font-medium text-ink">
                      {itemNames.get(line.item_id) ?? line.item_id}
                      <span className="ml-1.5 text-xs text-stone-500 sm:hidden">({line.unit})</span>
                      {line.notes && (
                        <span className="mt-0.5 block text-xs text-stone-500 md:hidden">
                          {line.notes}
                        </span>
                      )}
                    </td>
                    <td className="num">{Number(line.quantity)}</td>
                    <td className="hidden text-stone-600 sm:table-cell">{line.unit}</td>
                    <td className="hidden text-stone-500 md:table-cell">{line.notes ?? "—"}</td>
                  </tr>
                ))}
              </DataTable>
            </div>
          </Card>
        ))}
      </div>
      {rows.length > 0 && (
        <LoadMore
          shown={rows.length}
          hasMore={hasMore}
          isLoading={receipts.isFetching}
          onClick={() => setLimit((current) => Math.min(current + PAGE_SIZE, MAX_ROWS))}
        />
      )}
    </>
  );
}
