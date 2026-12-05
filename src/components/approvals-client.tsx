"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  LockKeyhole,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Badge, Card, DataTable, EmptyState, PageHeader } from "@/components/ui";
import { getJson } from "@/lib/client-api";
import { formatLocalDateTime } from "@/lib/format";
import { checkRelease } from "@/lib/stock-rules";
import { cn } from "@/lib/utils";
import { useIdentity } from "./identity-provider";

type ReleaseLine = {
  id: string;
  item_id: string;
  quantity: number;
  unit: string;
  balance_before: number | null;
};
type Release = {
  id: string;
  reference_no: string;
  requested_at: string;
  requested_by: string;
  collected_by: string;
  reason: string;
  lines: ReleaseLine[];
};
type Adjustment = {
  id: string;
  reference_no: string;
  item_id: string;
  quantity_change: number;
  unit: string;
  reason: string;
  balance_before: number | null;
  created_at: string;
};
type Item = { id: string; name: string };
type StockRow = { id: string; quantity_on_hand: number };
type PendingAction = { url: string; body?: Record<string, unknown>; title: string };
type ReasonTarget = { url: string; title: string };

export function ApprovalsClient() {
  const queryClient = useQueryClient();
  const { canAuthorizeReleases } = useIdentity();
  const [tab, setTab] = useState<"releases" | "adjustments">("releases");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<ReasonTarget | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const releases = useQuery({ queryKey: ["releases", "pending"], queryFn: () => getJson<Release[]>("/api/releases?status=pending"), enabled: tab === "releases" });
  const adjustments = useQuery({ queryKey: ["adjustments", "pending"], queryFn: () => getJson<Adjustment[]>("/api/adjustments?status=pending"), enabled: tab === "adjustments" });
  const items = useQuery({ queryKey: ["raw-items"], queryFn: () => getJson<Item[]>("/api/raw-items") });
  const stock = useQuery({ queryKey: ["stock"], queryFn: () => getJson<{ items: StockRow[] }>("/api/stock") });

  const itemNames = new Map((items.data ?? []).map((item) => [item.id, item.name]));
  const balanceMap = new Map((stock.data?.items ?? []).map((row) => [row.id, Number(row.quantity_on_hand)]));
  const allowed = canAuthorizeReleases;

  useEffect(() => {
    if (!pending && !reasonFor) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setPending(null);
      setReasonFor(null);
      setPin("");
      setPinError(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, reasonFor]);

  const act = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: unknown }) =>
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      }).then(async (response) => {
        if (!response.ok) {
          const payload = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error ?? "Action failed");
        }
      }),
    onSuccess: (_data, variables) => {
      const action = variables.url.includes("authorize") ? "authorized" : variables.url.includes("reject") ? "rejected" : "cancelled";
      toast.success(`Request ${action}`);
      setPending(null);
      setPin("");
      setPinError(null);
      queryClient.invalidateQueries({ queryKey: ["releases"] });
      queryClient.invalidateQueries({ queryKey: ["adjustments"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["ledger"] });
    },
    onError: (error) => {
      toast.error(error.message);
      setPinError(error.message);
    },
  });

  function openPin(url: string, body: Record<string, unknown>, title: string) {
    setPin("");
    setPinError(null);
    setPending({ url, body, title });
  }

  function releaseAction(id: string, action: "authorize" | "reject" | "cancel") {
    if (action === "cancel") {
      act.mutate({ url: `/api/releases/${id}/cancel` });
      return;
    }
    if (action === "reject") {
      setReason("");
      setReasonError(null);
      setReasonFor({ url: `/api/releases/${id}/reject`, title: "Release rejection" });
      return;
    }
    openPin(`/api/releases/${id}/authorize`, {}, "Release authorization");
  }

  function adjustmentAction(id: string, action: "authorize" | "reject") {
    if (action === "reject") {
      setReason("");
      setReasonError(null);
      setReasonFor({ url: `/api/adjustments/${id}/reject`, title: "Adjustment rejection" });
      return;
    }
    openPin(`/api/adjustments/${id}/authorize`, {}, "Adjustment authorization");
  }

  function confirmReason() {
    if (!reasonFor) return;
    if (!reason.trim()) {
      setReasonError("Enter a reason for rejection.");
      return;
    }
    const target = reasonFor;
    setReasonFor(null);
    openPin(target.url, { reason: reason.trim() }, target.title);
  }

  function confirmPin() {
    if (!pending || !pin) return;
    setPinError(null);
    act.mutate({ url: pending.url, body: { ...(pending.body ?? {}), pin } });
  }

  function closePin() {
    setPending(null);
    setPin("");
    setPinError(null);
  }

  const error = (tab === "releases" ? releases.error : adjustments.error) as Error | undefined;
  const releaseCount = releases.data?.length ?? 0;
  const adjustmentCount = adjustments.data?.length ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Raw inventory"
        title="Pending Approvals"
        description="Review stock releases and adjustments before they change the ledger."
        action={
          <Badge className={allowed ? "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200" : "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200"}>
            {allowed ? <ShieldCheck className="h-3 w-3" aria-hidden /> : null}
            {allowed ? "Authorizer" : "View only"}
          </Badge>
        }
      />

      {!allowed && (
        <div className="alert alert-warning mb-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>You can review requests, but only managers — and owners when enabled — can approve them.</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger mb-4" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{error.message}</span>
        </div>
      )}

      <div className="segmented mb-5 max-sm:grid max-sm:grid-cols-2" role="group" aria-label="Approval type">
        <button
          type="button"
          onClick={() => setTab("releases")}
          aria-pressed={tab === "releases"}
          className={cn("segment", tab === "releases" && "segment-active")}
        >
          Releases
          <span className="ml-1.5 text-[10px] text-stone-400">{releaseCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("adjustments")}
          aria-pressed={tab === "adjustments"}
          className={cn("segment", tab === "adjustments" && "segment-active")}
        >
          Adjustments
          <span className="ml-1.5 text-[10px] text-stone-400">{adjustmentCount}</span>
        </button>
      </div>

      {tab === "releases" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {(releases.data ?? []).map((release) => {
            const releaseCheck = checkRelease(balanceMap, release.lines ?? []);
            const needed = releaseCheck.needed;
            const sufficient = releaseCheck.ok;
            return (
              <Card key={release.id} className="relative overflow-hidden">
                <span
                  aria-hidden
                  className={cn("absolute inset-y-0 left-0 w-1", sufficient ? "bg-palm-400" : "bg-red-400")}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold tracking-tight">{release.reference_no}</p>
                    <p className="mt-0.5 text-xs text-stone-500">
                      {formatLocalDateTime(release.requested_at)} · Requested by {release.requested_by}
                    </p>
                  </div>
                  <Badge
                    className={
                      sufficient
                        ? "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200"
                        : "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200"
                    }
                  >
                    {sufficient ? "Stock available" : "Insufficient stock"}
                  </Badge>
                </div>

                <div className="mt-3 grid gap-2 rounded-xl bg-stone-50 px-3.5 py-3 text-sm sm:grid-cols-2">
                  <p>
                    <span className="text-xs text-stone-500">Collected by</span>
                    <br />
                    <span className="font-medium">{release.collected_by}</span>
                  </p>
                  <p>
                    <span className="text-xs text-stone-500">Reason</span>
                    <br />
                    <span className="font-medium">{release.reason}</span>
                  </p>
                </div>

                <div className="mt-3">
                  <DataTable
                    headers={[
                      "Item",
                      "Qty",
                      { label: "Unit", className: "hidden sm:table-cell" },
                      "Available → Projected",
                    ]}
                  >
                    {(release.lines ?? []).map((line) => {
                      const available = balanceMap.get(line.item_id) ?? 0;
                      const projected = available - (needed.get(line.item_id) ?? 0);
                      return (
                        <tr key={line.id}>
                          <td>{itemNames.get(line.item_id) ?? line.item_id}</td>
                          <td className="num">{Number(line.quantity)}</td>
                          <td className="hidden text-stone-600 sm:table-cell">{line.unit}</td>
                          <td className={cn("num", projected < 0 ? "font-semibold text-red-600" : "text-stone-600")}>
                            {available} → {projected}
                          </td>
                        </tr>
                      );
                    })}
                  </DataTable>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => releaseAction(release.id, "authorize")}
                    disabled={!allowed || act.isPending || !sufficient}
                    className="btn btn-success btn-sm max-sm:flex-1"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    Authorize
                  </button>
                  <button
                    type="button"
                    onClick={() => releaseAction(release.id, "reject")}
                    disabled={!allowed || act.isPending}
                    className="btn btn-secondary btn-sm max-sm:flex-1"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => releaseAction(release.id, "cancel")}
                    disabled={!allowed || act.isPending}
                    className="btn btn-ghost btn-sm max-sm:flex-1"
                  >
                    Cancel
                  </button>
                </div>
              </Card>
            );
          })}
          {releases.isSuccess && releaseCount === 0 && (
            <div className="lg:col-span-2">
              <EmptyState
                icon={ClipboardCheck}
                title="No pending releases"
                hint="Submitted release requests appear here for a manager to approve."
              />
            </div>
          )}
        </div>
      )}

      {tab === "adjustments" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {(adjustments.data ?? []).map((adjustment) => {
            const available = balanceMap.get(adjustment.item_id) ?? 0;
            const projected = available + Number(adjustment.quantity_change);
            return (
              <Card key={adjustment.id} className="relative overflow-hidden">
                <span
                  aria-hidden
                  className={cn("absolute inset-y-0 left-0 w-1", projected < 0 ? "bg-red-400" : "bg-palm-400")}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-display text-lg font-semibold tracking-tight">{adjustment.reference_no}</p>
                    <p className="mt-0.5 text-xs text-stone-500">{formatLocalDateTime(adjustment.created_at)}</p>
                  </div>
                  <Badge
                    className={
                      Number(adjustment.quantity_change) > 0
                        ? "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200"
                        : "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200"
                    }
                  >
                    {Number(adjustment.quantity_change) > 0 ? "Increase" : "Decrease"}
                  </Badge>
                </div>
                <p className="mt-3 font-medium">{itemNames.get(adjustment.item_id) ?? adjustment.item_id}</p>
                <div className="mt-2 grid gap-2 rounded-xl bg-stone-50 px-3.5 py-3 text-sm">
                  <p>
                    Change:{" "}
                    <span className="num font-semibold">
                      {Number(adjustment.quantity_change) > 0 ? "+" : ""}
                      {Number(adjustment.quantity_change)} {adjustment.unit}
                    </span>
                  </p>
                  <p className="text-stone-600">
                    Before → Projected:{" "}
                    <span className={cn("num", projected < 0 && "font-semibold text-red-600")}>
                      {available} → {projected}
                    </span>
                  </p>
                  <p className="text-stone-500">Reason: {adjustment.reason}</p>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => adjustmentAction(adjustment.id, "authorize")}
                    disabled={!allowed || act.isPending || projected < 0}
                    className="btn btn-success btn-sm max-sm:flex-1"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    Authorize
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustmentAction(adjustment.id, "reject")}
                    disabled={!allowed || act.isPending}
                    className="btn btn-secondary btn-sm max-sm:flex-1"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                    Reject
                  </button>
                </div>
              </Card>
            );
          })}
          {adjustments.isSuccess && adjustmentCount === 0 && (
            <div className="lg:col-span-2">
              <EmptyState
                icon={SlidersHorizontal}
                title="No pending adjustments"
                hint="Submitted adjustments appear here for a manager to approve."
              />
            </div>
          )}
        </div>
      )}

      <p className="mt-5 text-xs leading-relaxed text-stone-500">
        Approving asks for your POS PIN and rechecks stock first. If any line is short, nothing is
        deducted — releases are all-or-nothing.
      </p>

      {reasonFor && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-palm-950/65 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reason-title"
        >
          <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lift sm:rounded-3xl sm:p-6">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-red-50 text-red-700">
              <X className="h-5 w-5" aria-hidden />
            </span>
            <h2 id="reason-title" className="mt-4 font-display text-xl font-semibold tracking-tight">
              Reason for rejection
            </h2>
            <p className="mt-1 text-sm text-stone-600">{reasonFor.title} · this is kept in the audit log.</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                confirmReason();
              }}
              className="mt-4 grid gap-3"
            >
              <label className="text-sm">
                <span className="field-label">Reason</span>
                <textarea
                  autoFocus
                  required
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setReasonError(null);
                  }}
                  className="field min-h-24 resize-none"
                  placeholder="Why is this request being rejected?"
                />
              </label>
              {reasonError && (
                <p className="alert alert-danger" role="alert">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{reasonError}</span>
                </p>
              )}
              <div className="flex justify-end gap-2 max-sm:grid max-sm:grid-cols-2">
                <button type="button" onClick={() => setReasonFor(null)} className="btn btn-secondary btn-sm">
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  Continue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pending && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-palm-950/65 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-title"
        >
          <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-t-3xl border border-line bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-lift sm:rounded-3xl sm:p-6">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-50 text-brand-700">
              <LockKeyhole className="h-5 w-5" aria-hidden />
            </span>
            <h2 id="pin-title" className="mt-4 font-display text-xl font-semibold tracking-tight">
              Confirm with your POS PIN
            </h2>
            <p className="mt-1 text-sm text-stone-600">{pending.title}</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                confirmPin();
              }}
              className="mt-4 grid gap-3"
            >
              <label className="text-sm">
                <span className="field-label">POS PIN</span>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  required
                  value={pin}
                  onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  className="field h-14 text-center font-display text-2xl tracking-[0.45em]"
                />
              </label>
              {pinError && (
                <p className="alert alert-danger" role="alert">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{pinError}</span>
                </p>
              )}
              <div className="flex justify-end gap-2 max-sm:grid max-sm:grid-cols-2">
                <button type="button" onClick={closePin} className="btn btn-secondary btn-sm">
                  Cancel
                </button>
                <button type="submit" disabled={!pin || act.isPending} className="btn btn-primary btn-sm">
                  {act.isPending ? "Confirming…" : "Confirm"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
