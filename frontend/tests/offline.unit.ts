import test from "node:test";
import assert from "node:assert/strict";
import {
  enqueue,
  flushQueue,
  QueueConflict,
  resolveShoppingConflict,
  type ShoppingConflict,
  readSnapshot,
  persist,
  scopeKey,
  type Snapshot,
  type Scope,
} from "../src/data/offline";
import type { GroceryItem } from "../../types";
const scope: Scope = {
  environment: "https://preview.invalid",
  userId: "user-a",
  householdId: "household-a",
};
const item: GroceryItem = {
  id: "item-a",
  weekly_plan_id: "plan-a",
  name: "rice",
  quantity: 1,
  unit: "cup",
  category: "Pantry",
  checked: false,
  needed_this_week: true,
  source: "generated",
  source_key: "rice",
  user_modified: false,
  deleted: false,
  created_at: "2026-01-01",
  updated_at: "v1",
};
const sample = (): Snapshot => ({
  version: 1,
  scope,
  savedAt: Date.now(),
  weeks: [
    {
      id: "plan-a",
      weekStart: "2026-10-19",
      householdSize: 5,
      meals: [],
      groceries: [structuredClone(item)],
    },
  ],
  pending: [],
});
function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  } as Storage;
}

test("snapshots round-trip only within their account, household, environment, and lifetime", () => {
  const local = storage(),
    value = sample();
  persist(local, value);
  assert.equal(
    readSnapshot(local, scope)?.weeks[0]?.groceries[0]?.name,
    "rice",
  );
  for (const other of [
    { ...scope, userId: "user-b" },
    { ...scope, householdId: "household-b" },
    { ...scope, environment: "https://other.invalid" },
  ])
    assert.equal(readSnapshot(local, other), null);
  persist(local, { ...value, savedAt: 0 });
  assert.equal(readSnapshot(local, scope), null);
  local.setItem(scopeKey(scope), "{bad json");
  assert.equal(readSnapshot(local, scope), null);
});

test("opposite changes to the same item remain ordered and use the prior acknowledgment version", async () => {
  let value = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  value = enqueue(value, "2026-10-19", item.id, { checked: false });
  let remote = structuredClone(item);
  const desired: boolean[] = [];
  let checkpoints = 0;
  const result = await flushQueue(
    value,
    {
      verify: async () => scope,
      read: async () => ({ ...sample().weeks[0]!, groceries: [remote] }),
      write: async (request) => {
        assert.equal(request.action, "toggle");
        if (request.action !== "toggle") throw new Error();
        desired.push(request.checked);
        remote = {
          ...remote,
          checked: request.checked,
          updated_at: `v${desired.length + 1}`,
        };
        return remote;
      },
    },
    () => {
      checkpoints++;
    },
  );
  assert.deepEqual(desired, [true, false]);
  assert.equal(result.pending.length, 0);
  assert.equal(result.weeks[0]?.groceries[0]?.checked, false);
  assert.equal(checkpoints, 2);
});

test("an ambiguous retry already at the desired state is acknowledged without another write", async () => {
  const value = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  let writes = 0;
  const result = await flushQueue(
    value,
    {
      verify: async () => scope,
      read: async () => ({
        ...sample().weeks[0]!,
        groceries: [{ ...item, checked: true, updated_at: "changed" }],
      }),
      write: async () => {
        writes++;
        return item;
      },
    },
    () => {},
  );
  assert.equal(result.pending.length, 0);
  assert.equal(writes, 0);
});

test("changed accounts, replaced plans and deleted rows never send writes", async () => {
  const value = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  let writes = 0;
  const cases = [
    { scope: { ...scope, userId: "other" }, week: sample().weeks[0]! },
    { scope, week: { ...sample().weeks[0]!, id: "replacement" } },
    { scope, week: { ...sample().weeks[0]!, groceries: [] } },
  ];
  for (const entry of cases)
    await assert.rejects(
      flushQueue(
        value,
        {
          verify: async () => entry.scope,
          read: async () => entry.week,
          write: async () => {
            writes++;
            return item;
          },
        },
        () => {},
      ),
      QueueConflict,
    );
  assert.equal(writes, 0);
  assert.equal(value.pending.length, 1);
});

test("network failure preserves pending changes and disabling a sundry clears purchased state", async () => {
  const value = enqueue(sample(), "2026-10-19", item.id, {
    needed_this_week: false,
  });
  assert.equal(value.weeks[0]?.groceries[0]?.checked, false);
  assert.equal(value.weeks[0]?.groceries[0]?.needed_this_week, false);
  await assert.rejects(
    flushQueue(
      value,
      {
        verify: async () => scope,
        read: async () => {
          throw new Error("offline");
        },
        write: async () => item,
      },
      () => {},
    ),
    /offline/,
  );
  assert.equal(value.pending.length, 1);
});

test("expired cached views do not silently delete unacknowledged work", () => {
  const local = storage(),
    value = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  persist(local, { ...value, savedAt: 0 });
  assert.equal(readSnapshot(local, scope), null);
  assert.ok(local.getItem(scopeKey(scope))?.includes(value.pending[0]!.id));
});

test("household choice discards this item's queued edits while preserving other shopping changes", () => {
  const value = sample();
  value.weeks[0]!.groceries.push({ ...item, id: "item-b", name: "beans" });
  let queued = enqueue(value, "2026-10-19", item.id, { checked: true });
  queued = enqueue(queued, "2026-10-19", "item-b", { checked: true });
  queued = enqueue(queued, "2026-10-19", item.id, { checked: false });
  const review: ShoppingConflict = {
    reason: "item_changed",
    operation: queued.pending[0]!,
    latestWeek: {
      ...value.weeks[0]!,
      groceries: value.weeks[0]!.groceries.map((i) =>
        i.id === item.id ? { ...i, checked: true, updated_at: "v2" } : i,
      ),
    },
  };
  const result = resolveShoppingConflict(queued, review, "use_household");
  assert.equal(result.pending.length, 1);
  assert.equal(result.pending[0]?.request.itemId, "item-b");
  assert.equal(
    result.weeks[0]?.groceries.find((i) => i.id === item.id)?.checked,
    true,
  );
  assert.equal(
    result.weeks[0]?.groceries.find((i) => i.id === "item-b")?.checked,
    true,
  );
});

test("D9: a queued tap wins over a household change to the same item", async () => {
  // Someone else unchecked and re-saved rice while this phone was offline.
  const queued = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  const fresh = {
    ...sample().weeks[0]!,
    revision: 7,
    groceries: [{ ...item, checked: false, updated_at: "v2" }],
  };
  const sent: Array<{ checked?: boolean; revision?: number }> = [];
  let reads = 0;
  const done = await flushQueue(
    enqueue(queued, "2026-10-19", item.id, { needed_this_week: true }),
    {
      verify: async () => scope,
      read: async () => {
        reads++;
        return fresh;
      },
      write: async (request, week) => {
        sent.push({
          checked: request.action === "toggle" ? request.checked : undefined,
          revision: week.revision,
        });
        return { ...item, checked: true, updated_at: "v3" };
      },
    },
    () => {},
  );
  assert.equal(done.pending.length, 0);
  assert.deepEqual(sent, [{ checked: true, revision: 7 }]);
  assert.equal(reads, 1, "one read per week per flush");
  assert.equal(done.weeks[0]?.groceries[0]?.checked, true);
});

test("replaced weeks cannot receive old edits and stale review decisions cannot replay", () => {
  const queued = enqueue(sample(), "2026-10-19", item.id, { checked: true });
  const review: ShoppingConflict = {
    reason: "plan_replaced",
    operation: queued.pending[0]!,
    latestWeek: { ...sample().weeks[0]!, id: "new-plan", groceries: [] },
  };
  assert.throws(
    () => resolveShoppingConflict(queued, review, "keep_mine"),
    /no longer available/,
  );
  const result = resolveShoppingConflict(queued, review, "use_household");
  assert.equal(result.pending.length, 0);
  assert.equal(result.weeks[0]?.id, "new-plan");
  assert.throws(
    () => resolveShoppingConflict(result, review, "use_household"),
    /no longer current/,
  );
});

test("taps made while a write is in flight survive the checkpoint and sync in the same flush", async () => {
  const other: GroceryItem = { ...item, id: "item-b", name: "beans" };
  const base = sample();
  base.weeks[0]!.groceries.push(structuredClone(other));
  // `stored` stands in for localStorage: every tap lands there first.
  let stored = enqueue(base, "2026-10-19", item.id, { checked: true });
  const remote = new Map([
    [item.id, structuredClone(item)],
    [other.id, structuredClone(other)],
  ]);
  const written: string[] = [];
  const seen: boolean[] = [];
  await flushQueue(
    stored,
    {
      verify: async () => scope,
      read: async () => ({
        ...base.weeks[0]!,
        groceries: [...remote.values()].map((i) => structuredClone(i)),
      }),
      write: async (request) => {
        if (request.action !== "toggle") throw new Error();
        written.push(request.itemId);
        // A second, fast tap arrives before the first answer.
        if (written.length === 1)
          stored = enqueue(stored, "2026-10-19", other.id, { checked: true });
        const next = {
          ...remote.get(request.itemId)!,
          checked: request.checked,
          updated_at: `v${written.length + 1}`,
        };
        remote.set(request.itemId, next);
        return next;
      },
    },
    (value) => {
      stored = value;
      seen.push(
        value.weeks[0]!.groceries.find((i) => i.id === other.id)!.checked,
      );
    },
    () => stored,
  );
  assert.deepEqual(written, [item.id, other.id]);
  // The second tap never flickers back to unchecked.
  assert.deepEqual(seen, [true, true]);
  assert.equal(stored.pending.length, 0);
  assert.equal(remote.get(other.id)!.checked, true);
});
