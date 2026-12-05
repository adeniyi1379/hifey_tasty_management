"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, PackagePlus, Plus, Trash2 } from "lucide-react";
import { Card, DataTable, PageHeader } from "@/components/ui";
import { getJson, sendJson } from "@/lib/client-api";
import { localDayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import { useIdentity } from "./identity-provider";

type Item = { id: string; name: string; unit: string };
type Supplier = { id: string; name: string };
type Line = { item_id: string; quantity: string; notes: string };
type ReceiptResult = { reference_no: string };

const emptyLine = (): Line => ({ item_id: "", quantity: "", notes: "" });

export function ReceiveClient() {
  const queryClient = useQueryClient();
  const { role, fullName } = useIdentity();
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => getJson<Supplier[]>("/api/suppliers") });

  const [date, setDate] = useState(() => localDayKey());
  const [supplierId, setSupplierId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);

  const save = useMutation({
    mutationFn: () =>
      sendJson<ReceiptResult>("/api/receipts", "POST", {
        received_at: `${date}T00:00:00+01:00`,
        supplier_id: supplierId || null,
        notes: notes || undefined,
        lines: lines.map((line) => ({
          item_id: line.item_id,
          quantity: Number(line.quantity),
          notes: line.notes || undefined,
        })),
      }),
    onSuccess: (result) => {
      toast.success(`Receipt ${result.reference_no} saved`);
      setLines([emptyLine()]);
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const allowed = can(role, "receive_stock");
  const itemMap = new Map((items.data ?? []).map((item) => [item.id, item]));

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Receive Stock"
        description="Record incoming raw materials. A supplier is optional for market runs and transfers."
      />
      {!allowed && (
        <div className="alert alert-warning mb-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>Your role cannot receive stock. A storekeeper, manager or owner must do this.</span>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">New receipt</h2>
            <p className="mt-0.5 text-xs text-stone-500">Add every line from the delivery note.</p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-palm-50 text-palm-700">
            <PackagePlus className="h-4 w-4" aria-hidden />
          </span>
        </div>

        <form
          className="mt-5 grid gap-4 sm:grid-cols-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (lines.some((line) => !line.item_id || !(Number(line.quantity) > 0))) {
              toast.error("Select an item and enter a quantity greater than zero for every line");
              return;
            }
            save.mutate();
          }}
        >
          <label className="text-sm">
            <span className="field-label">Date</span>
            <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} className="field" />
          </label>
          <label className="text-sm">
            <span className="field-label">Supplier (optional)</span>
            <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className="field">
              <option value="">No supplier</option>
              {suppliers.data?.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm sm:col-span-2">
            <span className="field-label">Received by</span>
            <p className="flex h-11 items-center rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-700">
              {fullName ?? "Your account"}
              <span className="ml-2 text-xs text-stone-400">— taken from your sign-in</span>
            </p>
          </div>
          <label className="text-sm sm:col-span-2">
            <span className="field-label">Notes (optional)</span>
            <input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="field"
              placeholder="e.g. Waybill 0192, delivered in two trips"
            />
          </label>

          <div className="sm:col-span-2">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold">Line items</h3>
              <span className="text-xs text-stone-500">{lines.length} line{lines.length === 1 ? "" : "s"}</span>
            </div>

            {/* Phones: one stacked card per line instead of a sideways table. */}
            <div className="grid gap-3 sm:hidden">
              {lines.map((line, index) => (
                <div key={index} className="rounded-xl border border-line bg-stone-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">
                      Line {index + 1}
                    </p>
                    <button
                      type="button"
                      onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                      className="btn btn-ghost btn-sm -mr-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                      disabled={lines.length === 1}
                      aria-label={`Remove line ${index + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      Remove
                    </button>
                  </div>
                  <label className="text-sm">
                    <span className="field-label">Item</span>
                    <select
                      required
                      value={line.item_id}
                      onChange={(event) => updateLine(index, { item_id: event.target.value })}
                      className="field"
                    >
                      <option value="">Select item</option>
                      {items.data?.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="field-label">Quantity</span>
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        required
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(event) => updateLine(index, { quantity: event.target.value })}
                        className="field"
                      />
                    </label>
                    <div className="text-sm">
                      <span className="field-label">Unit</span>
                      <p className="flex h-[46px] items-center rounded-xl border border-stone-200 bg-stone-100 px-3.5 text-stone-600">
                        {itemMap.get(line.item_id)?.unit ?? "—"}
                      </p>
                    </div>
                  </div>
                  <label className="mt-3 block text-sm">
                    <span className="field-label">Notes (optional)</span>
                    <input
                      value={line.notes}
                      onChange={(event) => updateLine(index, { notes: event.target.value })}
                      className="field"
                      placeholder="Line note"
                    />
                  </label>
                </div>
              ))}
            </div>

            <div className="hidden sm:block">
              <DataTable headers={["Item", "Quantity", "Unit (auto)", "Notes", "Actions"]}>
                {lines.map((line, index) => (
                  <tr key={index}>
                    <td>
                      <select
                        required
                        value={line.item_id}
                        onChange={(event) => updateLine(index, { item_id: event.target.value })}
                        className="field min-w-[170px] py-1.5"
                        aria-label={`Item for line ${index + 1}`}
                      >
                        <option value="">Select item</option>
                        {items.data?.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        min="0"
                        step="0.001"
                        required
                        value={line.quantity}
                        onChange={(event) => updateLine(index, { quantity: event.target.value })}
                        className="field w-28 py-1.5"
                        aria-label={`Quantity for line ${index + 1}`}
                      />
                    </td>
                    <td className="text-stone-500">{itemMap.get(line.item_id)?.unit ?? "—"}</td>
                    <td>
                      <input
                        value={line.notes}
                        onChange={(event) => updateLine(index, { notes: event.target.value })}
                        className="field min-w-[160px] py-1.5"
                        aria-label={`Notes for line ${index + 1}`}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                        className="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 hover:text-red-700"
                        disabled={lines.length === 1}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>

            <button type="button" onClick={() => setLines((current) => [...current, emptyLine()])} className="btn btn-ghost btn-sm mt-3 max-sm:w-full">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add line
            </button>
          </div>

          <div className="flex gap-3 sm:col-span-2">
            <button type="submit" disabled={!allowed || save.isPending} className="btn btn-primary max-sm:w-full">
              {save.isPending ? "Saving…" : "Save Receipt"}
            </button>
          </div>
        </form>
      </Card>
      <p className="mt-4 text-xs leading-relaxed text-stone-500">
        Each receipt updates the balance and the movement history together.
      </p>
    </>
  );
}
