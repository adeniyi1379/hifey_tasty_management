/**
 * Pure stock rules shared by the release form and the concurrency tests.
 * The database functions implement the same rules under row locks; these
 * helpers keep the client preview and the documented invariants in sync.
 */

export type ReleaseLine = { item_id: string; quantity: number };

export type Shortage = { item_id: string; available: number; needed: number };

export type ReleaseCheck =
  | { ok: true; needed: Map<string, number>; next: Map<string, number> }
  | { ok: false; needed: Map<string, number>; short: Shortage[] };

/** Duplicate lines for the same item are summed before any stock check. */
export function aggregateLines(lines: ReleaseLine[]): Map<string, number> {
  const needed = new Map<string, number>();
  for (const line of lines) {
    if (!line.item_id || !(Number(line.quantity) > 0)) continue;
    needed.set(line.item_id, (needed.get(line.item_id) ?? 0) + Number(line.quantity));
  }
  return needed;
}

/**
 * All-or-nothing release check. When any aggregated item is short, nothing is
 * deducted; otherwise the returned map is the projected balance after release.
 */
export function checkRelease(
  balances: Map<string, number>,
  lines: ReleaseLine[],
): ReleaseCheck {
  const needed = aggregateLines(lines);
  const short: Shortage[] = [];

  for (const [item_id, quantity] of needed) {
    const available = balances.get(item_id) ?? 0;
    if (available < quantity) short.push({ item_id, available, needed: quantity });
  }

  if (short.length > 0) return { ok: false, needed, short };

  const next = new Map(balances);
  for (const [item_id, quantity] of needed) {
    next.set(item_id, (balances.get(item_id) ?? 0) - quantity);
  }
  return { ok: true, needed, next };
}
