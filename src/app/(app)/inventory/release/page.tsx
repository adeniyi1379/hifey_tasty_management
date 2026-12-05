import { ReleaseClient } from "@/components/release-client";
import { requirePageAccess } from "@/lib/page-auth";

export default async function ReleaseStockPage() {
  await requirePageAccess("/inventory/release");
  return <ReleaseClient />;
}
