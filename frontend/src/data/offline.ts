import type { GroceryItem } from "../../../types";
import type { SavedWeek } from "./demo";
import type { GroceryStateRequest } from "./contracts";
import { parseSavedWeek, record, text } from "./validation";

export interface Scope {
  environment: string;
  userId: string;
  householdId: string;
}
export interface Pending {
  id: string;
  weekStart: string;
  request: GroceryStateRequest;
  baseUpdatedAt: string;
}
export interface Snapshot {
  version: 1;
  scope: Scope;
  savedAt: number;
  weeks: SavedWeek[];
  pending: Pending[];
}
export const MAX_CACHE_AGE = 7 * 24 * 60 * 60 * 1000;
export function scopeKey(scope: Scope) {
  return `mealz:react:v1:${JSON.stringify([scope.environment, scope.userId, scope.householdId])}`;
}
export function sameScope(a: Scope, b: Scope) {
  return scopeKey(a) === scopeKey(b);
}
export function readSnapshot(storage: Storage, scope: Scope): Snapshot | null {
  const key = scopeKey(scope);
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value = record(JSON.parse(raw)),
      savedScope = record(value.scope);
    const actual = {
      environment: text(savedScope.environment),
      userId: text(savedScope.userId),
      householdId: text(savedScope.householdId),
    };
    if (
      value.version !== 1 ||
      !sameScope(scope, actual) ||
      typeof value.savedAt !== "number" ||
      !Number.isFinite(value.savedAt) ||
      value.savedAt > Date.now() ||
      !Array.isArray(value.weeks) ||
      !Array.isArray(value.pending)
    )
      throw new Error("Expired or invalid cache.");
    const pending = value.pending.map((entry) => {
      const v = record(entry),
        r = record(v.request);
      const common = { planId: text(r.planId), itemId: text(r.itemId) };
      let request: GroceryStateRequest;
      if (r.action === "toggle" && typeof r.checked === "boolean")
        request = { ...common, action: "toggle", checked: r.checked };
      else if (r.action === "set_needed" && typeof r.needed === "boolean")
        request = { ...common, action: "set_needed", needed: r.needed };
      else throw new Error("Invalid queued change.");
      return {
        id: text(v.id),
        weekStart: text(v.weekStart),
        baseUpdatedAt: text(v.baseUpdatedAt),
        request,
      };
    });
    if (Date.now() - value.savedAt > MAX_CACHE_AGE) {
      // Expired downloaded data is not shown. Keep unacknowledged work for
      // deliberate recovery instead of silently discarding it with the cache.
      if (!pending.length) storage.removeItem(key);
      return null;
    }
    return {
      version: 1,
      scope,
      savedAt: value.savedAt,
      weeks: value.weeks.map(parseSavedWeek),
      pending,
    };
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      /* Storage may be denied. */
    }
    return null;
  }
}
export function persist(storage: Storage, snapshot: Snapshot) {
  storage.setItem(scopeKey(snapshot.scope), JSON.stringify(snapshot));
}
export function applyRequest(
  item: GroceryItem,
  request: GroceryStateRequest,
): GroceryItem {
  return request.action === "toggle"
    ? { ...item, checked: request.checked }
    : {
        ...item,
        needed_this_week: request.needed,
        ...(!request.needed ? { checked: false } : {}),
      };
}
export function enqueue(
  snapshot: Snapshot,
  weekStart: string,
  itemId: string,
  changes: { checked?: boolean; needed_this_week?: boolean },
): Snapshot {
  const week = snapshot.weeks.find((w) => w.weekStart === weekStart),
    item = week?.groceries.find((i) => i.id === itemId);
  if (!week || !item) throw new Error("That item is no longer available.");
  const request: GroceryStateRequest =
    changes.needed_this_week !== undefined
      ? {
          action: "set_needed",
          planId: week.id,
          itemId,
          needed: changes.needed_this_week,
        }
      : {
          action: "toggle",
          planId: week.id,
          itemId,
          checked: changes.checked ?? item.checked,
        };
  const operation: Pending = {
    id: crypto.randomUUID(),
    weekStart,
    request,
    baseUpdatedAt: item.updated_at,
  };
  return {
    ...snapshot,
    weeks: snapshot.weeks.map((w) =>
      w.id !== week.id
        ? w
        : {
            ...w,
            groceries: w.groceries.map((i) =>
              i.id !== itemId ? i : applyRequest(i, request),
            ),
          },
    ),
    pending: [...snapshot.pending, operation],
  };
}
export interface ShoppingConflict {
  reason: "item_changed" | "item_removed" | "plan_replaced";
  operation: Pending;
  latestWeek: SavedWeek | null;
}
export class QueueConflict extends Error {
  constructor(
    message: string,
    public review?: ShoppingConflict,
  ) {
    super(message);
  }
}
export function resolveShoppingConflict(
  snapshot: Snapshot,
  review: ShoppingConflict,
  choice: "keep_mine" | "use_household",
): Snapshot {
  const operation = snapshot.pending.find((p) => p.id === review.operation.id);
  if (
    !operation ||
    operation.request.planId !== review.operation.request.planId ||
    operation.request.itemId !== review.operation.request.itemId ||
    operation.weekStart !== review.operation.weekStart
  )
    throw new Error(
      "This review is no longer current. Refresh before choosing.",
    );
  const fresh = review.latestWeek;
  if (fresh && fresh.weekStart !== operation.weekStart)
    throw new Error("The household week does not match this review.");
  const samePlan = fresh?.id === operation.request.planId;
  const latestItem = samePlan
    ? fresh.groceries.find(
        (item) => item.id === operation.request.itemId && !item.deleted,
      )
    : undefined;
  if (
    choice === "keep_mine" &&
    (!samePlan || !latestItem || review.reason !== "item_changed")
  )
    throw new Error(
      "This item is no longer available. Open the current household list instead.",
    );
  const affected = (pending: Pending) =>
    pending.request.planId === operation.request.planId &&
    (!samePlan || pending.request.itemId === operation.request.itemId);
  const pending =
    choice === "use_household"
      ? snapshot.pending.filter((p) => !affected(p))
      : snapshot.pending.map((p) =>
          affected(p) ? { ...p, baseUpdatedAt: latestItem!.updated_at } : p,
        );
  // Replace the authoritative week, then overlay every retained desired operation.
  // This keeps other queued items and any later choices for this item intact.
  let result: Snapshot = {
    ...snapshot,
    pending,
    weeks: snapshot.weeks.filter((w) => w.weekStart !== operation.weekStart),
  };
  if (fresh) result.weeks = [...result.weeks, structuredClone(fresh)];
  for (const change of pending)
    result = {
      ...result,
      weeks: result.weeks.map((w) =>
        w.id !== change.request.planId
          ? w
          : {
              ...w,
              groceries: w.groceries.map((item) =>
                item.id !== change.request.itemId
                  ? item
                  : applyRequest(item, change.request),
              ),
            },
      ),
    };
  return result;
}
export interface QueueTransport {
  verify: () => Promise<Scope>;
  read: (weekStart: string) => Promise<SavedWeek | null>;
  write: (
    request: GroceryStateRequest,
    week: SavedWeek,
  ) => Promise<GroceryItem>;
}
// Queue core. Callers must serialize flushes and persist each ack.
// D9 (accepted 2026-12-09): check-offs and sundry intent are last-write-wins,
// like two phones online. A queued tap replays even if someone else changed
// the same item meanwhile. Replaced weeks and deleted rows still pause replay
// for review, because there the tap has no target left.
export async function flushQueue(
  snapshot: Snapshot,
  transport: QueueTransport,
  checkpoint: (value: Snapshot) => void,
  // The newest saved state. Taps made while a write is in flight are added to
  // storage, not to this flush's copy; reading them back before each step and
  // after each ack keeps a checkpoint from wiping them out.
  latest: (fallback: Snapshot) => Snapshot = (fallback) => fallback,
): Promise<Snapshot> {
  let current = latest(snapshot);
  if (!current.pending.length) return current;
  // One scope check and one read per week per flush, not per queued tap.
  if (!sameScope(await transport.verify(), current.scope))
    throw new QueueConflict(
      "The account or household changed. Sign in again before syncing.",
    );
  const reads = new Map<string, SavedWeek | null>();
  while ((current = latest(current)).pending.length) {
    const operation = current.pending[0];
    if (!operation) break;
    if (!reads.has(operation.weekStart))
      reads.set(operation.weekStart, await transport.read(operation.weekStart));
    const fresh = reads.get(operation.weekStart) ?? null;
    const item = fresh?.groceries.find(
      (i) => i.id === operation.request.itemId && !i.deleted,
    );
    if (!fresh || fresh.id !== operation.request.planId || !item)
      throw new QueueConflict(
        "This week or item was replaced. Review this change before syncing.",
        {
          reason:
            !fresh || fresh.id !== operation.request.planId
              ? "plan_replaced"
              : "item_removed",
          operation,
          latestWeek: fresh,
        },
      );
    const targetMatches =
      operation.request.action === "toggle"
        ? item.checked === operation.request.checked
        : item.needed_this_week === operation.request.needed &&
          (operation.request.needed || !item.checked);
    const result = targetMatches
      ? item
      : await transport.write(operation.request, fresh);
    if (result.id !== item.id || result.weekly_plan_id !== fresh.id)
      throw new QueueConflict("The saved item identity changed.");
    reads.set(operation.weekStart, {
      ...fresh,
      groceries: fresh.groceries.map((i) => (i.id === item.id ? result : i)),
    });
    current = latest(current);
    current = {
      ...current,
      pending: current.pending
        .filter((p) => p.id !== operation.id)
        .map((p) =>
          p.request.itemId === item.id && p.request.planId === fresh.id
            ? { ...p, baseUpdatedAt: result.updated_at }
            : p,
        ),
      weeks: current.weeks.map((w) =>
        w.id !== fresh.id
          ? w
          : {
              ...w,
              groceries: w.groceries.map((i) =>
                i.id !== item.id ? i : result,
              ),
            },
      ),
    };
    // Later desired changes must remain visible after the first ack.
    for (const pending of current.pending)
      current = {
        ...current,
        weeks: current.weeks.map((w) =>
          w.id !== pending.request.planId
            ? w
            : {
                ...w,
                groceries: w.groceries.map((i) =>
                  i.id !== pending.request.itemId
                    ? i
                    : applyRequest(i, pending.request),
                ),
              },
        ),
      };
    checkpoint(current);
  }
  return current;
}
