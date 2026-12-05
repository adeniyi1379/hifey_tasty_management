import { LedgerClient } from "@/components/ledger-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function LedgerPage() {
  await requirePageAccess("/inventory/ledger");
  return <LedgerClient />;
}
