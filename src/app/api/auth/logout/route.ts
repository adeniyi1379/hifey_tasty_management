import { apiFailure, ok } from "@/lib/api";
import { createServerSupabase } from "@/lib/supabase/server";

export async function POST() {
  try {
    const supabase = await createServerSupabase();
    await supabase.auth.signOut();
    return ok({ signed_out: true });
  } catch (error) {
    return apiFailure(error);
  }
}
