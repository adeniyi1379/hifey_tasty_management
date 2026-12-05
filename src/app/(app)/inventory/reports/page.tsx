import { ReportsClient } from "@/components/reports-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function ReportsPage() {
  await requirePageAccess("/inventory/reports");
  return <ReportsClient />;
}
