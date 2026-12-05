import { ApprovalsClient } from "@/components/approvals-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function ApprovalsPage() {
  await requirePageAccess("/inventory/approvals");
  return <ApprovalsClient />;
}
