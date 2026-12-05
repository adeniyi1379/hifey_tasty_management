"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { getJson } from "@/lib/client-api";
import type { StockStatus } from "@/lib/status";

type AlertItem = {
  id: string;
  name: string;
  unit: string;
  quantity_on_hand: number;
  reorder_level: number;
  status: StockStatus;
};

export function LowStockAlert() {
  const stock = useQuery({
    queryKey: ["stock"],
    queryFn: () => getJson<{ low: AlertItem[] }>("/api/stock"),
  });
  const rows = stock.data?.low ?? [];
  const out = rows.filter((row) => row.status === "out").length;
  const low = rows.filter((row) => row.status === "low").length;

  if (rows.length === 0) return null;

  return (
    <div role="status" className="alert alert-warning mb-5 max-sm:flex-wrap">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold-100 text-gold-800">
        <AlertTriangle className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-stone-800">
          {rows.length} item{rows.length === 1 ? "" : "s"} need attention
        </p>
        <p className="mt-0.5 text-sm text-stone-600">
          {out} out of stock{low > 0 ? ` · ${low} at or below reorder level` : ""}
        </p>
      </div>
      <Link href="/inventory?status=out" className="btn btn-secondary btn-sm shrink-0 max-sm:w-full">
        Review
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </div>
  );
}
