import assert from "node:assert/strict";
import test from "node:test";
import {
  QUICK_KEY,
  defaultLabel,
  forget,
  readAuthHash,
  readRemembered,
  remember,
} from "../src/data/quick";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (k) => items.get(k) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (k) => void items.delete(k),
    setItem: (k, v) => void items.set(k, String(v)),
  };
}

const account = (n: number) => ({
  userId: `u${n}`,
  email: `cook${n}@example.test`,
  label: `Cook ${n}`,
  deviceToken: `t${n}`,
});

test("remembered accounts: newest first, no duplicates, at most 8, bad data ignored", () => {
  const storage = memoryStorage();
  storage.setItem(QUICK_KEY, "not json");
  assert.deepEqual(readRemembered(storage), []);
  for (let n = 1; n <= 10; n += 1) remember(storage, account(n));
  remember(storage, { ...account(5), label: "Again" });
  const list = readRemembered(storage);
  assert.equal(list.length, 8);
  assert.equal(list[0]!.label, "Again");
  assert.equal(list.filter((a) => a.userId === "u5").length, 1);
  forget(storage, "u5");
  assert.ok(!readRemembered(storage).some((a) => a.userId === "u5"));
});

test("default label comes from the email name", () => {
  assert.equal(defaultLabel("jamie.lee@example.test"), "jamie lee");
  assert.equal(defaultLabel("@example.test"), "account");
});

test("email links: recovery session, signup session, errors, and ordinary routes", () => {
  assert.deepEqual(
    readAuthHash("#access_token=a&refresh_token=r&type=recovery"),
    { kind: "session", access: "a", refresh: "r", recovery: true },
  );
  assert.deepEqual(
    readAuthHash("#access_token=a&refresh_token=r&type=signup"),
    {
      kind: "session",
      access: "a",
      refresh: "r",
      recovery: false,
    },
  );
  assert.deepEqual(
    readAuthHash(
      "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
    ),
    { kind: "error", message: "Email link is invalid or has expired" },
  );
  assert.equal(readAuthHash("#/weeks/2026-12-14"), null);
  assert.equal(readAuthHash(""), null);
});
