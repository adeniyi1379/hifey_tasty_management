import { DashboardClient } from "@/components/dashboard-client";
import { loadDashboard } from "@/lib/dashboard";
import { requirePageAccess } from "@/lib/page-auth";

export default async function DashboardPage() {
  const identity = await requirePageAccess("/dashboard");
  // Prefetch today's payload so the first paint has KPIs and charts data.
  const initialData = await loadDashboard("today", identity.role);
  return <DashboardClient initialData={initialData} />;
}
