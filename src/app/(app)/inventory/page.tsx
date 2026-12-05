import { InventoryClient } from "@/components/inventory-client";
import { LowStockAlert } from "@/components/low-stock-alert";
import { requirePageAccess } from "@/lib/page-auth";

export default async function InventoryPage() {
  await requirePageAccess("/inventory");
  return (
    <>
      <LowStockAlert />
      <InventoryClient />
    </>
  );
}
