import { redirect } from "next/navigation";
import { requireAnyRole } from "@/lib/auth";
import { defaultRouteForRole } from "@/lib/navigation";

/** `/` is the entry point only: login for guests, role landing page for users. */
export default async function Home() {
  const identity = await requireAnyRole().catch(() => null);
  redirect(identity ? defaultRouteForRole(identity.role) : "/login");
}
