"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  ClipboardCheck,
  Package,
  PackageX,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import { Badge, Card, DataTable, EmptyState, PageHeader, StatCard, StockBadge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { can } from "@/lib/permissions";
import type { StockStatus } from "@/lib/status";
import { useIdentity } from "./identity-provider";

type StockRow = {
  id: string;
  name: string;
  category: string | null;
  unit: string;
  reorder_level: number;
  supplier_id: string | null;
  quantity_on_hand: number;
  status: StockStatus;
  active: boolean;
};
type Supplier = { id: string; name: string };
type StockSnapshot = {
  items: StockRow[];
  counts: { healthy: number; low: number; out: number; total: number };
};
type StatusFilter = "all" | StockStatus;

async function get<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Request failed");
  }
  return response.json() as Promise<T>;
}

export function InventoryClient({ initialStatus = "all" }: { initialStatus?: StatusFilter }) {
  const queryClient = useQueryClient();
  const { role } = useIdentity();
  const stock = useQuery({ queryKey: ["stock"], queryFn: () => get<StockSnapshot>("/api/stock") });
  const pending = useQuery({
    queryKey: ["releases", "pending"],
    queryFn: () => get<unknown[]>("/api/releases?status=pending"),
  });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => get<Supplier[]>("/api/suppliers") });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState<"bag" | "kg" | "litre" | "pack">("bag");
  const [reorderLevel, setReorderLevel] = useState("0");
  const [supplierId, setSupplierId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);

  const saveItem = useMutation({
    mutationFn: async () => {
      const body = {
        name,
        category: category || null,
        unit,
        reorder_level: Number(reorderLevel),
        supplier_id: supplierId || null,
      };
      const url = editingId ? `/api/raw-items/${editingId}` : "/api/raw-items";
      const response = await fetch(url, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Save failed");
    },
    onSuccess: () => {
      toast.success(editingId ? "Item updated" : "Item created");
      setEditingId(null);
      setName("");
      setCategory("");
      setReorderLevel("0");
      setSupplierId("");
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["raw-items"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const deactivate = useMutation({
    mutationFn: (id: string) => fetch(`/api/raw-items/${id}/deactivate`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Item deactivated");
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["raw-items"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const addSupplier = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: supplierName }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? "Could not add supplier");
    },
    onSuccess: () => {
      toast.success("Supplier added");
      setSupplierName("");
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const error = [stock, pending, suppliers].find((item) => item.isError)?.error as Error | undefined;
  const limited = role === "kitchen_staff";
  const canManage = can(role, "create_item");
  const rows = stock.data?.items ?? [];
  const trimmed = query.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    const matchesQuery =
      !trimmed ||
      row.name.toLowerCase().includes(trimmed) ||
      (row.category ?? "").toLowerCase().includes(trimmed);
    const matchesStatus = statusFilter === "all" || row.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  const counts = {
    all: rows.length,
    healthy: rows.filter((row) => row.status === "healthy").length,
    low: rows.filter((row) => row.status === "low").length,
    out: rows.filter((row) => row.status === "out").length,
  };

  function startEdit(item: StockRow) {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category ?? "");
    setUnit(item.unit as typeof unit);
    setReorderLevel(String(item.reorder_level));
    setSupplierId(item.supplier_id ?? "");
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setCategory("");
    setUnit("bag");
    setReorderLevel("0");
    setSupplierId("");
  }

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Stock Overview"
        description="What is in the store right now. Sales never change these balances."
        action={<Badge className="bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200">{role.replace("_", " ")}</Badge>}
      />

      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error.message}. Check the connection and try again.</span>
        </div>
      )}

      {!limited && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Items tracked" value={counts.all} icon={Package} tone="palm" hint="Active raw materials" />
          <StatCard
            label="Low stock"
            value={counts.low}
            hint="Balance ≤ reorder level"
            icon={AlertTriangle}
            tone="gold"
          />
          <StatCard label="Out of stock" value={counts.out} icon={PackageX} tone="red" hint="Needs a receipt" />
          <StatCard
            label="Pending approvals"
            value={pending.data?.length ?? 0}
            icon={ClipboardCheck}
            tone="brand"
            hint="Releases waiting for a manager"
          />
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="field pl-10"
            placeholder="Search items or categories…"
            aria-label="Search stock items"
          />
        </div>
        <div
          className="segmented max-sm:grid max-sm:grid-cols-4 max-sm:gap-1"
          role="group"
          aria-label="Filter by stock status"
        >
          {(
            [
              { key: "all", label: "All" },
              { key: "healthy", label: "Healthy" },
              { key: "low", label: "Low" },
              { key: "out", label: "Out" },
            ] as { key: StatusFilter; label: string }[]
          ).map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setStatusFilter(option.key)}
              aria-pressed={statusFilter === option.key}
              className={cn(
                "segment justify-center max-sm:px-2",
                statusFilter === option.key && "segment-active",
              )}
            >
              {option.label}
              <span className="ml-1 text-[10px] text-stone-400">{counts[option.key]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <DataTable
          headers={
            limited
              ? ["Item", "Unit", "Status"]
              : [
                  "Item",
                  { label: "Unit", className: "hidden sm:table-cell" },
                  "Balance",
                  { label: "Reorder level", className: "hidden sm:table-cell" },
                  "Status",
                  { label: "Actions", className: "hidden sm:table-cell" },
                ]
          }
        >
          {stock.isPending &&
            Array.from({ length: 4 }).map((_, index) => (
              <tr key={`skeleton-${index}`}>
                <td colSpan={limited ? 3 : 6}>
                  <div className="h-5 animate-pulse rounded bg-stone-100" />
                </td>
              </tr>
            ))}
          {!stock.isPending &&
            filtered.map((row) => (
              <tr key={row.id}>
                <td>
                  <p className="font-semibold text-ink">{row.name}</p>
                  {row.category && <p className="mt-0.5 text-xs text-stone-500">{row.category}</p>}
                  {canManage && row.active && (
                    <div className="mt-1.5 flex gap-1 sm:hidden">
                      <button
                        type="button"
                        onClick={() => startEdit(row)}
                        className="btn btn-ghost btn-sm -ml-2 text-stone-600"
                        aria-label={`Edit ${row.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void deactivate.mutate(row.id)}
                        className="btn btn-ghost btn-sm text-stone-500 hover:text-red-700"
                        aria-label={`Deactivate ${row.name}`}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden />
                        Deactivate
                      </button>
                    </div>
                  )}
                </td>
                <td className="hidden text-stone-600 sm:table-cell">{row.unit}</td>
                {!limited && <td className="num font-medium">{row.quantity_on_hand}</td>}
                {!limited && (
                  <td className="num hidden text-stone-600 sm:table-cell">{row.reorder_level}</td>
                )}
                <td>
                  <StockBadge status={row.status} />
                </td>
                {!limited && (
                  <td className="hidden sm:table-cell">
                    {canManage && row.active ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(row)}
                          className="btn btn-ghost btn-sm"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void deactivate.mutate(row.id)}
                          className="btn btn-ghost btn-sm text-stone-500 hover:text-red-700"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden />
                          Deactivate
                        </button>
                      </div>
                    ) : (
                      <span className="text-stone-400">—</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
          {!stock.isPending && filtered.length === 0 && (
            <tr>
              <td colSpan={limited ? 3 : 6} className="px-4 py-6">
                {rows.length === 0 ? (
                  <EmptyState
                    icon={Package}
                    title="No items yet"
                    hint={canManage ? "Create raw items below, then receive stock." : "No raw items have been added."}
                  />
                ) : (
                  <EmptyState
                    icon={Search}
                    title="No items match"
                    hint="Clear the search or choose a different stock status."
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          setQuery("");
                          setStatusFilter("all");
                        }}
                        className="btn btn-secondary btn-sm"
                      >
                        Clear filters
                      </button>
                    }
                  />
                )}
              </td>
            </tr>
          )}
        </DataTable>
      </div>

      {canManage && (
        <div className="mt-6 grid gap-4 lg:grid-cols-[1.35fr_1fr]">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold tracking-tight">
                  {editingId ? "Edit item" : "New raw item"}
                </h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  {editingId ? "Update the details, then save." : "Add a material so it can be received and tracked."}
                </p>
              </div>
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                {editingId ? <Pencil className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
              </span>
            </div>
            <form
              className="mt-5 grid gap-3.5 sm:grid-cols-2"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                saveItem.mutate();
              }}
            >
              <label className="text-sm">
                <span className="field-label">Name</span>
                <input required value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="e.g. Long grain rice" />
              </label>
              <label className="text-sm">
                <span className="field-label">Category (optional)</span>
                <input value={category} onChange={(e) => setCategory(e.target.value)} className="field" placeholder="e.g. Grains" />
              </label>
              <label className="text-sm">
                <span className="field-label">Unit</span>
                <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} className="field">
                  <option value="bag">bag</option>
                  <option value="kg">kg</option>
                  <option value="litre">litre</option>
                  <option value="pack">pack</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="field-label">Reorder level</span>
                <input type="number" min="0" step="0.001" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} className="field" />
                <span className="field-hint">Low when the balance reaches this level.</span>
              </label>
              <label className="text-sm sm:col-span-2">
                <span className="field-label">Supplier (optional)</span>
                <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="field">
                  <option value="">No supplier</option>
                  {suppliers.data?.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button
                  type="submit"
                  disabled={saveItem.isPending}
                  className="btn btn-primary max-sm:w-full"
                >
                  {saveItem.isPending ? "Saving…" : editingId ? "Save changes" : "Create item"}
                </button>
                {editingId && (
                  <button type="button" onClick={resetForm} className="btn btn-secondary max-sm:w-full">
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold tracking-tight">Suppliers</h2>
                <p className="mt-0.5 text-xs text-stone-500">Optional, and only used for receipts.</p>
              </div>
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-palm-50 text-palm-700">
                <Package className="h-4 w-4" aria-hidden />
              </span>
            </div>
            <form
              className="mt-5 flex gap-2 max-sm:flex-col"
              onSubmit={(e) => {
                e.preventDefault();
                addSupplier.mutate();
              }}
            >
              <input
                required
                placeholder="Supplier name"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="field flex-1"
                aria-label="New supplier name"
              />
              <button type="submit" disabled={addSupplier.isPending} className="btn btn-secondary shrink-0 max-sm:w-full">
                Add
              </button>
            </form>
            <div className="mt-4 flex flex-wrap gap-2">
              {suppliers.data?.length ? (
                suppliers.data.map((supplier) => (
                  <Badge key={supplier.id} className="bg-stone-100 text-stone-700">
                    {supplier.name}
                  </Badge>
                ))
              ) : (
                <p className="text-sm text-stone-500">No suppliers added yet.</p>
              )}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
