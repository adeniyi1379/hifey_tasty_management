import { InventoryClient } from "@/components/inventory-client";
import { LowStockAlert } from "@/components/low-stock-alert";
import { requirePageAccess } from "@/lib/page-auth";
import type { StockStatus } from "@/lib/status";

type StatusFilter = "all" | StockStatus;

/**
 * The low-stock alert links to /inventory?status=out. Read it on the server so
 * the first paint already shows the filtered list on any screen size.
 */
function readStatus(value: string | string[] | undefined): StatusFilter {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate === "healthy" || candidate === "low" || candidate === "out" ? candidate : "all";
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await requirePageAccess("/inventory");
  const status = readStatus((await searchParams).status);
  return (
    <>
      <LowStockAlert />
      <InventoryClient key={status} initialStatus={status} />
    </>
  );
}
