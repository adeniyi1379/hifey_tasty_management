import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { requireAnyRole } from "@/lib/auth";
import { defaultRouteForRole } from "@/lib/navigation";

export const metadata = { title: "Sign in — Hifeh Tasty Kitchen" };

export default async function LoginPage() {
  const identity = await requireAnyRole().catch(() => null);
  if (identity) redirect(defaultRouteForRole(identity.role));
  return <LoginForm />;
}
