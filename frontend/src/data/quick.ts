import { ApiError, json } from "./api";
import { record } from "./validation";

// Remembered accounts and quick PIN unlock. The browser format and storage key
// are the current app's ("mealz:quick-login:v1"), so a device remembered in one
// app is remembered in the other on the same site.

export const QUICK_KEY = "mealz:quick-login:v1";
/** Set for this tab when the session came from a PIN, not a password. */
export const QUICK_UNLOCK_KEY = "mealz:quick-unlocked";

export interface RememberedAccount {
  userId: string;
  email: string;
  label: string;
  deviceToken: string;
  createdAt?: number;
  lastUsedAt?: number;
}

export function readRemembered(storage: Storage): RememberedAccount[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(QUICK_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(
      (a): a is RememberedAccount =>
        !!a &&
        typeof a === "object" &&
        typeof a.userId === "string" &&
        typeof a.email === "string" &&
        typeof a.deviceToken === "string",
    );
  } catch {
    return [];
  }
}
function save(storage: Storage, accounts: RememberedAccount[]) {
  storage.setItem(QUICK_KEY, JSON.stringify(accounts.slice(0, 8)));
}
export function remember(storage: Storage, account: RememberedAccount) {
  save(storage, [
    account,
    ...readRemembered(storage).filter((a) => a.userId !== account.userId),
  ]);
}
export function forget(storage: Storage, userId: string) {
  save(
    storage,
    readRemembered(storage).filter((a) => a.userId !== userId),
  );
}
export const defaultLabel = (email: string) =>
  email
    .split("@")[0]!
    .replace(/[._-]+/g, " ")
    .trim() || "account";

export class QuickLoginError extends Error {
  constructor(
    message: string,
    /** The server says this device is no longer trusted: forget it. */
    public forget: boolean,
  ) {
    super(message);
  }
}
async function quick(body: Record<string, unknown>, token?: string) {
  try {
    return record(
      await json("/api/quick-login", token, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "Quick login is unavailable.";
    throw new QuickLoginError(
      message,
      cause instanceof ApiError && cause.details.forget === true,
    );
  }
}
export async function unlock(account: RememberedAccount, pin: string) {
  const v = await quick({
    action: "unlock",
    deviceToken: account.deviceToken,
    pin,
  });
  if (typeof v.tokenHash !== "string")
    throw new QuickLoginError("Quick login is unavailable.", false);
  return v.tokenHash;
}
export async function setup(
  token: string,
  label: string,
  pin: string,
  previous: RememberedAccount | null,
): Promise<RememberedAccount> {
  const v = await quick(
    {
      action: "setup",
      label,
      pin,
      previousDeviceToken: previous?.deviceToken ?? null,
    },
    token,
  );
  if (
    typeof v.userId !== "string" ||
    typeof v.email !== "string" ||
    typeof v.deviceToken !== "string"
  )
    throw new QuickLoginError("Quick login could not be saved.", false);
  return {
    userId: v.userId,
    email: v.email,
    label: typeof v.label === "string" ? v.label : label,
    deviceToken: v.deviceToken,
    createdAt: previous?.createdAt ?? Date.now(),
    lastUsedAt: Date.now(),
  };
}
export async function revoke(token: string, account: RememberedAccount) {
  await quick({ action: "revoke", deviceToken: account.deviceToken }, token);
}

/** Supabase email links land with the session (or an error) in the hash. */
export function readAuthHash(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#\/?/, ""));
  const access = params.get("access_token"),
    refresh = params.get("refresh_token");
  if (access && refresh)
    return {
      kind: "session" as const,
      access,
      refresh,
      recovery: params.get("type") === "recovery",
    };
  const error = params.get("error_description") ?? params.get("error");
  if (error && (params.has("error_code") || params.has("error_description")))
    return { kind: "error" as const, message: error.replace(/\+/g, " ") };
  return null;
}
