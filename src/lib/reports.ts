/** Pure report helpers — unit-testable without Supabase. */

export type StatusCount = { pending: number; authorized: number; rejected: number; cancelled: number };

export type ReportLine = {
  item_id: string;
  quantity: number | string;
  unit: string;
  status?: string;
};

export type ReconcileRow = {
  item_id: string;
  item_name: string;
  ledger_balance: number | string;
  recorded_balance: number | string;
  difference: number | string;
};

/** Totals by item, aggregating duplicate lines (same rule as authorization). */
export function totalsByItem(lines: ReportLine[]) {
  const totals = new Map<string, { quantity: number; unit: string }>();
  for (const line of lines) {
    const current = totals.get(line.item_id) ?? { quantity: 0, unit: line.unit };
    totals.set(line.item_id, {
      quantity: current.quantity + Number(line.quantity),
      unit: current.unit,
    });
  }
  return Array.from(totals, ([item_id, value]) => ({ item_id, ...value })).sort(
    (a, b) => b.quantity - a.quantity,
  );
}

export function statusCounts<T extends { status: string }>(rows: T[]): StatusCount {
  const counts: StatusCount = { pending: 0, authorized: 0, rejected: 0, cancelled: 0 };
  for (const row of rows) {
    if (row.status in counts) counts[row.status as keyof StatusCount] += 1;
  }
  return counts;
}

export function reconciliationResult(rows: ReconcileRow[]) {
  const failures = rows.filter((row) => Number(row.difference) !== 0);
  return {
    passed: failures.length === 0,
    checked: rows.length,
    failures: failures.map((row) => ({
      item_id: row.item_id,
      item_name: row.item_name,
      difference: Number(row.difference),
    })),
  };
}

/** Inclusive WAT calendar-day range → UTC instants (WAT is UTC+1 year-round). */
export function watRange(from: string, to: string) {
  const valid = /^\d{4}-\d{2}-\d{2}$/;
  if (!valid.test(from) || !valid.test(to)) throw new Error("Dates must be YYYY-MM-DD");
  if (from > to) throw new Error("from must not be after to");
  const endExclusive = new Date(`${to}T00:00:00+01:00`).getTime() + 86_400_000;
  return {
    start: new Date(`${from}T00:00:00+01:00`).toISOString(),
    end: new Date(endExclusive).toISOString(),
  };
}
