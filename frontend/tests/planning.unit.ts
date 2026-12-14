import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyDraft,
  parseProfile,
  planningWeekStart,
  profilePayload,
  readDraft,
  writeDraft,
} from "../src/data/planning";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

test("plans this week Monday–Thursday and next week from Friday", () => {
  // Dec 2026: Monday the 14th.
  assert.equal(planningWeekStart(new Date(2026, 11, 14)), "2026-12-14");
  assert.equal(planningWeekStart(new Date(2026, 11, 17)), "2026-12-14");
  assert.equal(planningWeekStart(new Date(2026, 11, 18)), "2026-12-21");
  assert.equal(planningWeekStart(new Date(2026, 11, 19)), "2026-12-21");
  assert.equal(planningWeekStart(new Date(2026, 11, 20)), "2026-12-21");
});

test("food rules are sent only when the profile had them", () => {
  const old = parseProfile({
    adults: 2,
    children: 1,
    dietTags: ["No Dietary Restrictions"],
    equipment: [],
  })!;
  assert.equal(old.householdSize, 3);
  const body = profilePayload(old);
  assert.deepEqual(body.dietTags, []);
  assert.ok(!("neverUse" in body));
  const current = parseProfile({
    adults: 1,
    children: 0,
    dietTags: [],
    equipment: [],
    neverUse: ["beef"],
    avoid: [],
    stores: [],
  })!;
  assert.deepEqual(profilePayload(current).neverUse, ["beef"]);
  assert.deepEqual(profilePayload(current).avoid, []);
  assert.equal(parseProfile(null), null);
});

test("a saved draft belongs to one week and drops picks for missing ideas", () => {
  const storage = new MemoryStorage() as unknown as Storage;
  const draft = {
    ...emptyDraft("2026-12-14", ["Wednesday", "Monday"]),
    ideas: [
      {
        id: "a",
        title: "A",
        description: "",
        emoji: "",
        total_minutes: 30,
        protein: "",
        tags: [],
      },
    ],
    selected: ["a", "gone"],
  };
  assert.deepEqual(draft.days, ["Monday", "Wednesday"]);
  writeDraft(storage, "k", draft);
  assert.equal(readDraft(storage, "k", "2026-12-21"), null);
  const read = readDraft(storage, "k", "2026-12-14")!;
  assert.deepEqual(read.selected, ["a"]);
  assert.equal(read.built, null);
  writeDraft(storage, "k", null);
  assert.equal(readDraft(storage, "k", "2026-12-14"), null);
});
