import { posTimestampTimezone } from "./env";
import { SALES_PERIODS, type SalesPeriod } from "./sales-periods";

/**
 * The POS stores timestamps as TEXT 'YYYY-MM-DD HH24:MI:SS'.
 * Africa/Lagos is UTC+1 year-round, so the offset is fixed. Set
 * POS_TIMESTAMP_TIMEZONE=UTC if the POS backup came from a UTC session.
 */
function offsetSuffix(): string {
  const zone = posTimestampTimezone();
  return zone === "UTC" || zone === "Etc/UTC" ? "Z" : "+01:00";
}

export function posTextToIso(text: string | null | undefined): string | null {
  if (!text) return null;
  const value = String(text).trim().replace(" ", "T");
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = new Date(`${value}${offsetSuffix()}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

const dayPartFormatters = new Map<string, Intl.DateTimeFormat>();

function dayPartFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = dayPartFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayPartFormatters.set(timezone, formatter);
  }
  return formatter;
}

/** Inclusive business-day bounds as TEXT so SQL can compare lexically. */
export function posDayRange(now = new Date()) {
  const parts = dayPartFormatter(posTimestampTimezone()).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(value("year"));
  const month = Number(value("month"));
  const day = Number(value("day"));
  const dayKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const nextDay = new Date(Date.UTC(year, month - 1, day) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { day: dayKey, startText: `${dayKey} 00:00:00`, endText: `${nextDay} 00:00:00` };
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function displayDay(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export type SalesPeriodRange = {
  period: SalesPeriod;
  label: string;
  rangeLabel: string;
  day: string;
  startText: string | null;
  endText: string | null;
};

/**
 * Sales filter bounds. Week starts Monday (Nigeria convention); month starts on
 * the 1st. All non-"all" ranges end at tomorrow 00:00 POS time, so they include
 * everything up to and including today.
 */
export function posPeriodRange(period: SalesPeriod, now = new Date()): SalesPeriodRange {
  const { day, endText } = posDayRange(now);
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  const label = SALES_PERIODS.find((item) => item.key === period)?.label ?? "Today";

  if (period === "all") {
    return {
      period,
      label,
      rangeLabel: "All paid orders",
      day,
      startText: null,
      endText: null,
    };
  }

  if (period === "today") {
    return {
      period,
      label,
      rangeLabel: displayDay(day),
      day,
      startText: `${day} 00:00:00`,
      endText,
    };
  }

  let startDay: string;
  if (period === "week") {
    const start = new Date(Date.UTC(year, month - 1, dayOfMonth));
    // getUTCDay(): Sunday = 0. Shift so Monday is the first day.
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    startDay = start.toISOString().slice(0, 10);
  } else {
    startDay = `${year}-${String(month).padStart(2, "0")}-01`;
  }

  return {
    period,
    label,
    rangeLabel: `${displayDay(startDay)} – ${displayDay(day)}`,
    day,
    startText: `${startDay} 00:00:00`,
    endText,
  };
}

