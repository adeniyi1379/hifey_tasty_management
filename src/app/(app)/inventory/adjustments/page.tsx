import { AdjustmentsClient } from "@/components/adjustments-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function AdjustmentsPage() {
  await requirePageAccess("/inventory/adjustments");
  return <AdjustmentsClient />;
}
