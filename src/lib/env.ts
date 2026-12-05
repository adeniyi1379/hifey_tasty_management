/** Central access to required environment variables. Lazy so builds do not fail without env. */
export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const supabaseUrl = () => requiredEnv("SUPABASE_URL");
export const supabaseAnonKey = () => requiredEnv("SUPABASE_ANON_KEY");
export const supabaseServiceRoleKey = () => requiredEnv("SUPABASE_SERVICE_ROLE_KEY");

export const refreshSeconds = () => Number(process.env.DASHBOARD_REFRESH_SECONDS ?? 60);
export const staleMinutes = () => Number(process.env.SYNC_STALE_MINUTES ?? 15);
export const businessTimezone = () => process.env.BUSINESS_TIMEZONE ?? "Africa/Lagos";
export const currencyCode = () => process.env.CURRENCY ?? "NGN";
/** Timezone the POS writes into its TEXT created_at/updated_at columns. */
export const posTimestampTimezone = () => process.env.POS_TIMESTAMP_TIMEZONE ?? "Africa/Lagos";
