import { businessTimezone, currencyCode } from "./env";

/**
 * Intl formatters are expensive to construct (they compile locale data), so
 * cache one instance per currency/timezone instead of building one per row.
 */
const moneyFormatters = new Map<string, Intl.NumberFormat>();
const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function moneyFormatter(currency: string): Intl.NumberFormat {
  let formatter = moneyFormatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-NG", { style: "currency", currency });
    moneyFormatters.set(currency, formatter);
  }
  return formatter;
}

function dateTimeFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = dateTimeFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    });
    dateTimeFormatters.set(timezone, formatter);
  }
  return formatter;
}

function dayKeyFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = dayKeyFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayKeyFormatters.set(timezone, formatter);
  }
  return formatter;
}

export function formatMoney(value: number, currency = currencyCode()): string {
  return moneyFormatter(currency).format(value);
}

export function formatLocalDateTime(iso: string, timezone = businessTimezone()): string {
  return dateTimeFormatter(timezone).format(new Date(iso));
}

export function localDayKey(date = new Date(), timezone = businessTimezone()): string {
  return dayKeyFormatter(timezone).format(date);
}

export type Freshness = "live" | "delayed" | "stale";

/** v1.2 §6.3 + v1.3 D3: thresholds measured in UTC, label rendered locally. */
export function freshnessOf(
  lastSyncedAt: string | null,
  now = new Date(),
  staleMinutes = 15,
): Freshness {
  if (!lastSyncedAt) return "stale";
  const ageMs = now.getTime() - new Date(lastSyncedAt).getTime();
  if (!Number.isFinite(ageMs) || ageMs < 0) return "stale";
  const minutes = ageMs / 60_000;
  if (minutes <= 2) return "live";
  if (minutes <= staleMinutes) return "delayed";
  return "stale";
}

export const freshnessMeta: Record<Freshness, { label: string; badge: string; dot: string }> = {
  live: {
    label: "Live",
    badge: "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200",
    dot: "bg-palm-500",
  },
  delayed: {
    label: "Delayed",
    badge: "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200",
    dot: "bg-gold-400",
  },
  stale: {
    label: "Stale",
    badge: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200",
    dot: "bg-red-500",
  },
};
