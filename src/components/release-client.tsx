"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { Card, DataTable, PageHeader } from "@/components/ui";
import { getJson, sendJson } from "@/lib/client-api";
import { can } from "@/lib/permissions";
import { checkRelease } from "@/lib/stock-rules";
import { cn } from "@/lib/utils";
import { useIdentity } from "./identity-provider";

type Item = { id: string; name: string; unit: string };
type StockRow = { id: string; name: string; unit: string; quantity_on_hand: number };
type Line = { item_id: string; quantity: string };
type Result = { reference_no: string; status: string };

const emptyLine = (): Line => ({ item_id: "", quantity: "" });

export function ReleaseClient() {
  const queryClient = useQueryClient();
  const { role, fullName } = useIdentity();
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });
  const stock = useQuery({ queryKey: ["stock"], queryFn: () => getJson<{ items: StockRow[] }>("/api/stock") });

  const [collectedBy, setCollectedBy] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [formError, setFormError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      sendJson<Result>("/api/releases", "POST", {
        collected_by: collectedBy,
        reason,
        lines: lines.map((line) => ({ item_id: line.item_id, quantity: Number(line.quantity) })),
      }),
    onSuccess: (result) => {
      toast.success(`Release ${result.reference_no} submitted for approval`);
      setCollectedBy("");
      setReason("");
      setLines([emptyLine()]);
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["releases"] });
    },
    onError: (error) => {
      setFormError(error.message);
      toast.error(error.message);
    },
  });

  const allowed = can(role, "create_release");
  const itemMap = new Map((items.data ?? []).map((item) => [item.id, item]));
  const balanceMap = new Map((stock.data?.items ?? []).map((row) => [row.id, Number(row.quantity_on_hand)]));
  const releaseCheck = checkRelease(
    balanceMap,
    lines.map((line) => ({ item_id: line.item_id, quantity: Number(line.quantity) })),
  );
  const needed = releaseCheck.needed;
  const short = releaseCheck.ok ? null : releaseCheck.short[0];

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!collectedBy || !reason) {
      setFormError("Collected by and reason are required.");
      return;
    }
    if (lines.some((line) => !line.item_id || !(Number(line.quantity) > 0))) {
      setFormError("Select an item and enter a quantity greater than zero for every line.");
      return;
    }
    if (short) {
      const name = itemMap.get(short.item_id)?.name ?? short.item_id;
      setFormError(
        `Insufficient stock for ${name}: ${short.available} available, ${short.needed} requested. The whole release would be blocked.`,
      );
      return;
    }
    save.mutate();
  }

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Release Stock"
        description="Request stock for the kitchen. Every line is checked together before a manager approves."
      />
      {!allowed && (
        <div className="alert alert-warning mb-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>Your role cannot request releases. A storekeeper, manager or owner must do this.</span>
        </div>
      )}
      {formError && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{formError}</span>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">New release request</h2>
            <p className="mt-0.5 text-xs text-stone-500">Stock leaves the store only after approval.</p>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </span>
        </div>

        <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="text-sm">
            <span className="field-label">Issued by</span>
            <p className="flex h-11 items-center rounded-xl border border-stone-200 bg-stone-50 px-3.5 text-sm text-stone-700">
              {fullName ?? "Your account"}
              <span className="ml-2 text-xs text-stone-400">— from your sign-in</span>
            </p>
          </div>
          <label className="text-sm">
            <span className="field-label">Collected by</span>
            <input
              required
              value={collectedBy}
              onChange={(event) => setCollectedBy(event.target.value)}
              className="field"
              placeholder="Name of the person collecting"
            />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="field-label">Reason</span>
            <input
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="field"
              placeholder="e.g. Lunch service — jollof rice"
            />
          </label>

          <div className="sm:col-span-2">
            <div className="mb-2 flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold">Line items</h3>
              <span className="text-xs text-stone-500">{lines.length} line{lines.length === 1 ? "" : "s"}</span>
            </div>

            {/* Phones: one stacked card per line so nothing scrolls sideways. */}
            <div className="grid gap-3 sm:hidden">
              {lines.map((line, index) => {
                const available = balanceMap.get(line.item_id) ?? 0;
                const projected = available - (needed.get(line.item_id) ?? 0);
                return (
                  <div key={index} className="rounded-xl border border-line bg-stone-50/70 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">
                        Line {index + 1}
                      </p>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                          className="btn btn-ghost btn-sm -mr-2 text-stone-500"
                          aria-label={`Remove line ${index + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden />
                          Remove
                        </button>
                      )}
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
                    <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-line">
                      <p>
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-stone-500">
                          Available
                        </span>
                        <span className="num font-medium">{line.item_id ? available : "—"}</span>
                      </p>
                      <p>
                        <span className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-stone-500">
                          Projected
                        </span>
                        <span
                          className={cn(
                            "num font-medium",
                            projected < 0 && "font-semibold text-red-600",
                          )}
                        >
                          {line.item_id && Number(line.quantity) > 0 ? projected : "—"}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden sm:block">
              <DataTable headers={["Item", "Quantity", "Unit (auto)", "Available", "Projected"]}>
                {lines.map((line, index) => {
                  const available = balanceMap.get(line.item_id) ?? 0;
                  const projected = available - (needed.get(line.item_id) ?? 0);
                  return (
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
                      <td className="num text-stone-600">{line.item_id ? available : "—"}</td>
                      <td className={cn("num", projected < 0 && "font-semibold text-red-600")}>
                        {line.item_id && Number(line.quantity) > 0 ? projected : "—"}
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setLines((current) => [...current, emptyLine()])} className="btn btn-ghost btn-sm max-sm:flex-1">
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Add line
              </button>
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines((current) => current.slice(0, -1))} className="btn btn-ghost btn-sm text-stone-500 max-sm:flex-1">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  Remove last line
                </button>
              )}
            </div>
            {short && (
              <p className="alert alert-warning mt-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  One line is short on stock. This request cannot be submitted until every line is
                  available.
                </span>
              </p>
            )}
          </div>

          <div className="flex gap-3 sm:col-span-2">
            <button type="submit" disabled={!allowed || save.isPending} className="btn btn-primary max-sm:w-full">
              {save.isPending ? "Submitting…" : "Submit for Manager Approval"}
            </button>
          </div>
        </form>
      </Card>
      <p className="mt-4 text-xs leading-relaxed text-stone-500">
        Releases are all-or-nothing: if any line lacks stock at approval time, nothing is deducted.
      </p>
    </>
  );
}
