import { describe, expect, it } from "vitest";
import { aggregateLines, checkRelease, type ReleaseLine } from "@/lib/stock-rules";

type Store = Map<string, number>;

/**
 * Serializes operations the way the SQL transaction functions take row locks.
 * Both orderings are exercised: the invariant is that a balance can never go
 * negative and a release is all-or-nothing.
 */
async function raceReceiptAndRelease(receiptFirst: boolean) {
  const store: Store = new Map([["rice", 5]]);
  let tail: Promise<unknown> = Promise.resolve();

  function transaction<T>(work: () => T): Promise<T> {
    const run = tail.then(work);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  const receive = () =>
    transaction(() => {
      store.set("rice", (store.get("rice") ?? 0) + 3);
    });

  const release = () =>
    transaction(() => {
      const result = checkRelease(store, [{ item_id: "rice", quantity: 7 }]);
      if (result.ok) {
        for (const [itemId, quantity] of result.next) store.set(itemId, quantity);
      }
      return result;
    });

  const releasePromise = receiptFirst
    ? (async () => {
        await receive();
        return release();
      })()
    : (async () => {
        const result = await release();
        await receive();
        return result;
      })();

  const result = await releasePromise;
  return { store, result };
}

describe("receipt vs release concurrency", () => {
  it("aggregates duplicate lines before checking stock", () => {
    const needed = aggregateLines([
      { item_id: "rice", quantity: 2 },
      { item_id: "rice", quantity: 3 },
      { item_id: "oil", quantity: 1 },
    ]);
    expect(needed.get("rice")).toBe(5);
    expect(needed.get("oil")).toBe(1);
  });

  it("blocks the whole release when any aggregated line is short", () => {
    const result = checkRelease(new Map([
      ["rice", 4],
      ["oil", 10],
    ]), [
      { item_id: "rice", quantity: 2 },
      { item_id: "rice", quantity: 3 },
      { item_id: "oil", quantity: 1 },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.short).toEqual([{ item_id: "rice", available: 4, needed: 5 }]);
    }
  });

  it("never projects a negative balance", () => {
    const result = checkRelease(new Map([["rice", 2]]), [
      { item_id: "rice", quantity: 2 },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.next.get("rice")).toBe(0);
      expect([...result.next.values()].every((value) => value >= 0)).toBe(true);
    }
  });

  it("keeps the balance non-negative when a receipt commits before the release", async () => {
    const { store, result } = await raceReceiptAndRelease(true);
    expect(result.ok).toBe(true);
    expect(store.get("rice")).toBe(1);
    expect(store.get("rice")!).toBeGreaterThanOrEqual(0);
  });

  it("keeps the balance non-negative when the release commits before the receipt", async () => {
    const { store, result } = await raceReceiptAndRelease(false);
    // 5 available < 7 requested: nothing is deducted, then the receipt adds 3.
    expect(result.ok).toBe(false);
    expect(store.get("rice")).toBe(8);
    expect(store.get("rice")!).toBeGreaterThanOrEqual(0);
  });

  it("never applies a partially successful multi-line release", () => {
    const balances = new Map([
      ["rice", 10],
      ["oil", 1],
    ]);
    const lines: ReleaseLine[] = [
      { item_id: "rice", quantity: 4 },
      { item_id: "oil", quantity: 2 },
    ];
    const result = checkRelease(balances, lines);
    expect(result.ok).toBe(false);
    // The caller only writes the projected map on success, so both stay untouched.
    expect(balances.get("rice")).toBe(10);
    expect(balances.get("oil")).toBe(1);
  });
});
