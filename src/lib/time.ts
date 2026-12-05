/** WAT is UTC+1 year-round (no DST), so day boundaries are fixed. */
export function watDayRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(value("year"));
  const month = Number(value("month"));
  const day = Number(value("day"));
  const startMs = Date.UTC(year, month - 1, day) - 60 * 60 * 1000;
  return {
    day: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + 24 * 60 * 60 * 1000).toISOString(),
  };
}
