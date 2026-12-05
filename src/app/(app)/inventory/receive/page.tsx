import { ReceiptsClient } from "@/components/receipts-client";
import { ReceiveClient } from "@/components/receive-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function ReceiveStockPage() {
  await requirePageAccess("/inventory/receive");
  return (
    <>
      <ReceiveClient />
      <div className="mt-8">
        <ReceiptsClient />
      </div>
    </>
  );
}
