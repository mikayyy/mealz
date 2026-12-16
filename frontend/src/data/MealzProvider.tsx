import {
  createContext,
  useEffect,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { createDemoWeeks, type SavedWeek } from "./demo";
import {
  authConfig,
  household,
  readWeek,
  readWeeks,
  writeGrocery,
  manageHousehold,
} from "./api";
import {
  applyRequest,
  enqueue,
  flushQueue,
  persist,
  QueueConflict,
  readSnapshot,
  resolveShoppingConflict,
  type Pending,
  type ShoppingConflict,
  type Snapshot,
  type Scope,
} from "./offline";
import { livePlanner, samplePlanner, type Planner } from "./planning";
import {
  forget,
  QUICK_UNLOCK_KEY,
  QuickLoginError,
  readAuthHash,
  readRemembered,
  remember,
  revoke,
  setup,
  unlock,
  type RememberedAccount,
} from "./quick";

// An email link (sign-up confirmation or password reset) lands with the
// session in the hash. Take it before the router reads the hash as a route.
const linkFromEmail = readAuthHash(location.hash);
if (linkFromEmail)
  history.replaceState(null, "", `${location.pathname}${location.search}#/`);
import { weeks as weekLogic } from "../domain/legacy";

// This week, next week, then earlier weeks newest first.
function orderWeeks(list: SavedWeek[]) {
  const rank = (start: string) =>
    start === weekLogic.currentWeekStart()
      ? 0
      : start === weekLogic.nextWeekStart()
        ? 1
        : 2;
  return [...list].sort(
    (a, b) =>
      rank(a.weekStart) - rank(b.weekStart) ||
      b.weekStart.localeCompare(a.weekStart),
  );
}

// Show queued taps on top of a freshly downloaded week.
function overlay(snapshot: Snapshot, pending: Pending[]): Snapshot {
  let result: Snapshot = { ...snapshot, pending };
  for (const change of pending)
    result = {
      ...result,
      weeks: result.weeks.map((w) =>
        w.id !== change.request.planId
          ? w
          : {
              ...w,
              groceries: w.groceries.map((i) =>
                i.id !== change.request.itemId
                  ? i
                  : applyRequest(i, change.request),
              ),
            },
      ),
    };
  return result;
}

const AUTH_KEY = "mealz-react-preview-auth-v1";
const CONFIG_KEY = "mealz-react-public-config-v1";
const LAST_SCOPE = "mealz-react-last-scope-v1";
const MODE_KEY = "mealz-react-mode-v1";
const demoScope: Scope = {
  environment: location.origin,
  userId: "sample",
  householdId: "sample",
};
function sample(): Snapshot {
  let cached: Snapshot | null = null;
  try {
    cached = readSnapshot(localStorage, demoScope);
  } catch {
    /* Storage can be unavailable. */
  }
  return (
    cached ?? {
      version: 1,
      scope: demoScope,
      savedAt: Date.now(),
      weeks: createDemoWeeks(),
      pending: [],
    }
  );
}
function preferredLive() {
  try {
    return localStorage.getItem(MODE_KEY) === "live";
  } catch {
    return false;
  }
}
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Mealz could not connect. Try again.";
interface MealzState {
  savedWeeks: SavedWeek[];
  /**
   * setup: signed in, but the account has no household yet.
   * password: opened from a reset link; a new password comes first.
   */
  mode:
    | "demo"
    | "signin"
    | "loading"
    | "live"
    | "offline"
    | "setup"
    | "password";
  /** Accounts remembered on this device for quick PIN unlock. */
  remembered: RememberedAccount[];
  /** Just signed in with a password on a device that doesn't remember it. */
  offerQuick: boolean;
  dismissQuickOffer: () => void;
  /** This tab's session came from a PIN, so sensitive changes need the password. */
  unlockedWithPin: boolean;
  signUp: (email: string, password: string) => Promise<"open" | "confirm">;
  sendReset: (email: string) => Promise<void>;
  /** Set a new password (after a reset link, or from the household screen). */
  setPassword: (password: string) => Promise<void>;
  reauthenticate: (password: string) => Promise<void>;
  unlockQuick: (userId: string, pin: string) => Promise<void>;
  setupQuick: (label: string, pin: string) => Promise<void>;
  /** Turn quick login off for this account on this device. */
  revokeQuick: () => Promise<void>;
  forgetRemembered: (userId: string) => void;
  userId: string;
  /** The signed-in member's role and the invitation code's last 4 characters. */
  household: { role: "owner" | "member"; codeHint: string } | null;
  /** Create or join a household (setup), or replace the invitation code. */
  manageHousehold: (
    body:
      | { action: "create"; name: string }
      | { action: "join"; code: string }
      | { action: "rotate" },
  ) => Promise<string>;
  error: string;
  householdName: string;
  email: string;
  readOnly: boolean;
  /** Taps saved on this device that the household has not received yet. */
  pendingCount: number;
  /** A queued tap whose item or week no longer exists, waiting for a choice. */
  review: ShoppingConflict | null;
  snapshot: Snapshot | null;
  /** Plans new weeks; null while signed out, loading, or offline. */
  planner: Planner | null;
  /** Put a freshly saved week on this device and on screen. */
  storeWeek: (week: SavedWeek) => void;
  /** Change one saved week in place, on top of whatever else changed. */
  updateWeek: (
    weekStart: string,
    change: (week: SavedWeek) => SavedWeek,
  ) => void;
  resolveReview: (choice: "keep_mine" | "use_household") => void;
  setGrocery: (
    week: string,
    item: string,
    changes: { checked?: boolean; needed_this_week?: boolean },
  ) => void;
  connect: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  showDemo: () => void;
}
const Context = createContext<MealzState | null>(null);
export function MealzProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() =>
    preferredLive() ? null : sample(),
  );
  const current = useRef(snapshot);
  const [mode, setMode] = useState<MealzState["mode"]>(() =>
    linkFromEmail ? "loading" : preferredLive() ? "signin" : "demo",
  );
  const [remembered, setRemembered] = useState<RememberedAccount[]>(() =>
    readRemembered(localStorage),
  );
  const [offerQuick, setOfferQuick] = useState(false);
  const [unlockedWithPin, setUnlockedWithPin] = useState(() => {
    try {
      return sessionStorage.getItem(QUICK_UNLOCK_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [userId, setUserId] = useState("");
  const [error, setError] = useState(""),
    [householdName, setHouseholdName] = useState(""),
    [email, setEmail] = useState(""),
    [home, setHome] = useState<MealzState["household"]>(null);
  const client = useRef<SupabaseClient | null>(null),
    unsubscribe = useRef<(() => void) | null>(null),
    epoch = useRef(0);
  const activeUser = useRef<string | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [review, setReview] = useState<ShoppingConflict | null>(null);
  const syncing = useRef<Promise<void>>(Promise.resolve());
  function publish(value: Snapshot | null) {
    current.current = value;
    setSnapshot(value);
  }
  useEffect(() => {
    function storageChanged(event: StorageEvent) {
      const scope = current.current?.scope;
      if (!scope || scope.userId === "sample") return;
      if (
        event.key !== AUTH_KEY &&
        event.key !== LAST_SCOPE &&
        event.newValue !== null
      )
        return;
      if (
        event.key === AUTH_KEY ||
        event.key === LAST_SCOPE ||
        event.key?.startsWith("mealz:react:v1:")
      ) {
        epoch.current++;
        activeUser.current = null;
        publish(null);
        setHouseholdName("");
        setEmail("");
        setMode("signin");
      }
    }
    window.addEventListener("storage", storageChanged);
    return () => window.removeEventListener("storage", storageChanged);
  }, []);
  function clearPrivate() {
    const userId = activeUser.current ?? current.current?.scope.userId;
    if (userId && userId !== "sample") {
      try {
        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith("mealz:react:v1:")) continue;
          let parts: unknown;
          try {
            parts = JSON.parse(key.slice("mealz:react:v1:".length));
          } catch {
            continue;
          }
          if (
            Array.isArray(parts) &&
            parts[0] === location.origin &&
            parts[1] === userId
          )
            localStorage.removeItem(key);
        }
      } catch {
        /* UI is redacted even if this browser denies storage access. */
      }
    }
    try {
      localStorage.removeItem(LAST_SCOPE);
    } catch {
      /* Best effort. */
    }
    publish(null);
    setHouseholdName("");
    setEmail("");
    setHome(null);
    setUserId("");
    setOfferQuick(false);
  }
  // Send queued check-offs to the household. Serialized in this tab, and across
  // tabs with a Web Lock where the browser has one; each tab persists every tap
  // before publishing it, so storage holds the authoritative queue.
  function sync() {
    syncing.current = syncing.current.then(runSync, runSync);
    return syncing.current;
  }
  async function runSync() {
    const start = current.current;
    if (
      modeRef.current !== "live" ||
      !start?.pending.length ||
      !navigator.onLine
    )
      return;
    const ticket = epoch.current;
    const work = async () => {
      const sdk = client.current;
      const session = sdk ? (await sdk.auth.getSession()).data.session : null;
      if (!session) return;
      const token = session.access_token;
      let latest = start;
      try {
        latest = readSnapshot(localStorage, start.scope) ?? start;
      } catch {
        /* Fall back to memory. */
      }
      try {
        await flushQueue(
          latest,
          {
            verify: async () => {
              const home = await household(token);
              return {
                environment: location.origin,
                userId: session.user.id,
                householdId: home.household?.id ?? "",
              };
            },
            read: (weekStart) =>
              readWeek(token, weekStart, latest.scope.householdId),
            write: (request, week) => writeGrocery(token, request, week),
          },
          (value) => {
            if (ticket !== epoch.current) throw new Error("Account changed.");
            persist(localStorage, value);
            publish(value);
          },
          // Storage holds every tap, including ones made mid-flush.
          (fallback) => {
            try {
              return readSnapshot(localStorage, fallback.scope) ?? fallback;
            } catch {
              return fallback;
            }
          },
        );
        if (ticket === epoch.current) setError("");
      } catch (cause) {
        if (ticket !== epoch.current) return;
        if (cause instanceof QueueConflict && cause.review)
          setReview(cause.review);
        else
          setError(
            cause instanceof QueueConflict
              ? cause.message
              : "Some changes are waiting to sync. They’re saved on this device.",
          );
      }
    };
    if (navigator.locks)
      await navigator.locks.request("mealz-react-queue", work);
    else await work();
  }
  useEffect(() => {
    // Back online: a downloaded (offline) session reconnects first, which
    // re-reads the household and then sends the queue.
    const online = () =>
      void (modeRef.current === "offline" ? connect() : sync());
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  });
  function resolveReview(choice: "keep_mine" | "use_household") {
    const snap = current.current;
    if (!snap || !review) return;
    try {
      const next = resolveShoppingConflict(snap, review, choice);
      persist(localStorage, next);
      publish(next);
      setReview(null);
      void sync();
    } catch (cause) {
      setError(message(cause));
    }
  }
  async function getClient() {
    if (client.current) return client.current;
    let config: Awaited<ReturnType<typeof authConfig>>;
    if (navigator.onLine) {
      config = await authConfig();
      try {
        localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
      } catch {
        /* Public config is optional cache. */
      }
    } else {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw)
        throw new Error(
          "Open your household online once before using downloaded data.",
        );
      const value: unknown = JSON.parse(raw);
      if (
        !value ||
        typeof value !== "object" ||
        !("supabaseUrl" in value) ||
        !("publishableKey" in value) ||
        typeof value.supabaseUrl !== "string" ||
        typeof value.publishableKey !== "string" ||
        new URL(value.supabaseUrl).protocol !== "https:"
      )
        throw new Error(
          "Open your household online to refresh sign-in settings.",
        );
      config = {
        supabaseUrl: value.supabaseUrl,
        publishableKey: value.publishableKey,
      };
    }
    const { createClient } = await import("@supabase/supabase-js");
    client.current = createClient(config.supabaseUrl, config.publishableKey, {
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            signal: AbortSignal.any([
              ...(init?.signal ? [init.signal] : []),
              AbortSignal.timeout(12000),
            ]),
          }),
      },
      auth: {
        storageKey: AUTH_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
    const { data } = client.current.auth.onAuthStateChange(
      (_event, session) => {
        const next = session?.user.id ?? null;
        if (activeUser.current && activeUser.current !== next) {
          epoch.current++;
          clearPrivate();
          setMode("signin");
        }
        activeUser.current = next;
      },
    );
    unsubscribe.current = () => data.subscription.unsubscribe();
    return client.current;
  }
  async function open(session: Session, sdk: SupabaseClient) {
    const ticket = ++epoch.current;
    // No cached private data can remain visible during a different account load.
    publish(null);
    setMode("loading");
    setError("");
    activeUser.current = session.user.id;
    setUserId(session.user.id);
    if (!navigator.onLine) {
      const raw = localStorage.getItem(LAST_SCOPE);
      if (!raw)
        throw new Error(
          "No downloaded household is available. Connect online first.",
        );
      const saved: unknown = JSON.parse(raw);
      if (
        !saved ||
        typeof saved !== "object" ||
        !("householdId" in saved) ||
        typeof saved.householdId !== "string"
      )
        throw new Error("No downloaded household is available.");
      const scope = {
        environment: location.origin,
        userId: session.user.id,
        householdId: saved.householdId,
      };
      const cache = readSnapshot(localStorage, scope);
      if (!cache)
        throw new Error("Your downloaded household expired. Reconnect online.");
      if (ticket !== epoch.current) return;
      publish(cache);
      setEmail(session.user.email ?? "");
      setHouseholdName("Downloaded household");
      setMode("offline");
      return;
    }
    const verified = await sdk.auth.getUser(session.access_token);
    if (verified.error || verified.data.user?.id !== session.user.id)
      throw new Error("Please sign in again.");
    const home = await household(session.access_token);
    if (!home.linked || !home.household) {
      if (ticket !== epoch.current) return;
      setEmail(session.user.email ?? "");
      setHome(null);
      modeRef.current = "setup";
      setMode("setup");
      return;
    }
    const role = home.role === "owner" ? "owner" : "member";
    const codeHint = home.household.join_code_hint ?? "";
    const data = await readWeeks(session.access_token, home.household.id);
    if (ticket !== epoch.current) return;
    const scope: Scope = {
      environment: location.origin,
      userId: session.user.id,
      householdId: home.household.id,
    };
    let queued: Pending[] = [];
    try {
      queued = readSnapshot(localStorage, scope)?.pending ?? [];
    } catch {
      /* No queue to keep. */
    }
    const next: Snapshot = overlay(
      { version: 1, scope, savedAt: Date.now(), weeks: data, pending: [] },
      queued,
    );
    try {
      persist(localStorage, next);
      localStorage.setItem(LAST_SCOPE, JSON.stringify(scope));
    } catch {
      setError(
        "Your household loaded, but this browser could not save an offline copy.",
      );
    }
    publish(next);
    setHouseholdName(home.household.name);
    setHome({ role, codeHint });
    setEmail(session.user.email ?? "");
    modeRef.current = "live";
    setMode("live");
    if (queued.length) void sync();
  }
  async function connect() {
    setError("");
    setMode("loading");
    try {
      localStorage.setItem(MODE_KEY, "live");
      if (!navigator.onLine) {
        const raw = localStorage.getItem(LAST_SCOPE);
        if (!raw)
          throw new Error(
            "No downloaded household is available. Connect online first.",
          );
        const saved: unknown = JSON.parse(raw);
        if (
          !saved ||
          typeof saved !== "object" ||
          !("environment" in saved) ||
          saved.environment !== location.origin ||
          !("userId" in saved) ||
          typeof saved.userId !== "string" ||
          !("householdId" in saved) ||
          typeof saved.householdId !== "string"
        )
          throw new Error("The downloaded household is unavailable.");
        const scope: Scope = {
          environment: location.origin,
          userId: saved.userId,
          householdId: saved.householdId,
        };
        const cache = readSnapshot(localStorage, scope);
        if (!cache)
          throw new Error(
            "Your downloaded household expired. Reconnect online.",
          );
        activeUser.current = scope.userId;
        publish(cache);
        setHouseholdName("Downloaded household");
        setEmail("");
        setMode("offline");
        return;
      }
      const sdk = await getClient();
      const result = await sdk.auth.getSession();
      if (result.error) throw result.error;
      if (result.data.session) await open(result.data.session, sdk);
      else setMode("signin");
    } catch (cause) {
      setError(message(cause));
      setMode("signin");
    }
  }
  function markPin(on: boolean) {
    setUnlockedWithPin(on);
    try {
      if (on) sessionStorage.setItem(QUICK_UNLOCK_KEY, "1");
      else sessionStorage.removeItem(QUICK_UNLOCK_KEY);
    } catch {
      /* Best effort; the server still checks the password. */
    }
  }
  function preferLive() {
    try {
      localStorage.setItem(MODE_KEY, "live");
    } catch {
      /* No persistence in this browser. */
    }
  }
  async function currentSession() {
    const sdk = client.current;
    const session = sdk ? (await sdk.auth.getSession()).data.session : null;
    if (!sdk || !session) throw new Error("Please sign in again.");
    return { sdk, session };
  }
  useEffect(() => {
    if (!linkFromEmail) return;
    void (async () => {
      preferLive();
      if (linkFromEmail.kind === "error") {
        setError(
          `${linkFromEmail.message}. Request another link or sign in below.`,
        );
        setMode("signin");
        return;
      }
      try {
        const sdk = await getClient();
        const result = await sdk.auth.setSession({
          access_token: linkFromEmail.access,
          refresh_token: linkFromEmail.refresh,
        });
        if (result.error || !result.data.session)
          throw result.error ?? new Error("That link has expired.");
        activeUser.current = result.data.session.user.id;
        setUserId(result.data.session.user.id);
        setEmail(result.data.session.user.email ?? "");
        markPin(false);
        if (linkFromEmail.recovery) setMode("password");
        else await open(result.data.session, sdk);
      } catch (cause) {
        setError(`${message(cause)} Request another link or sign in below.`);
        setMode("signin");
      }
    })();
    // Runs once, for the link this page was opened with.
  }, []);
  async function signUp(address: string, password: string) {
    const sdk = await getClient();
    const result = await sdk.auth.signUp({
      email: address,
      password,
      options: { emailRedirectTo: `${location.origin}${location.pathname}` },
    });
    if (result.error) throw result.error;
    if (!result.data.session) return "confirm" as const;
    preferLive();
    markPin(false);
    setOfferQuick(true);
    setMode("loading");
    try {
      await open(result.data.session, sdk);
    } catch (cause) {
      setMode("signin");
      throw cause;
    }
    return "open" as const;
  }
  async function sendReset(address: string) {
    const sdk = await getClient();
    const result = await sdk.auth.resetPasswordForEmail(address, {
      redirectTo: `${location.origin}${location.pathname}`,
    });
    if (result.error) throw result.error;
  }
  async function setPassword(password: string) {
    const { sdk, session } = await currentSession();
    const result = await sdk.auth.updateUser({ password });
    if (result.error) throw result.error;
    if (mode === "password") {
      setMode("loading");
      await open(session, sdk);
    }
  }
  async function reauthenticate(password: string) {
    const { sdk, session } = await currentSession();
    const result = await sdk.auth.signInWithPassword({
      email: session.user.email ?? "",
      password,
    });
    if (result.error) throw result.error;
    markPin(false);
  }
  async function unlockQuick(user: string, pin: string) {
    const account = readRemembered(localStorage).find((a) => a.userId === user);
    if (!account) throw new Error("This account isn’t remembered here.");
    try {
      const tokenHash = await unlock(account, pin);
      const sdk = await getClient();
      const result = await sdk.auth.verifyOtp({
        token_hash: tokenHash,
        type: "email",
      });
      if (result.error) throw result.error;
      if (!result.data.session)
        throw new Error("Quick login did not return a session.");
      preferLive();
      markPin(true);
      setError("");
      setMode("loading");
      await open(result.data.session, sdk);
    } catch (cause) {
      setMode("signin");
      if (cause instanceof QuickLoginError && cause.forget) {
        forget(localStorage, user);
        setRemembered(readRemembered(localStorage));
      }
      throw cause;
    }
  }
  async function setupQuick(label: string, pin: string) {
    const { session } = await currentSession();
    const previous =
      readRemembered(localStorage).find((a) => a.userId === session.user.id) ??
      null;
    const account = await setup(session.access_token, label, pin, previous);
    remember(localStorage, account);
    setRemembered(readRemembered(localStorage));
    setOfferQuick(false);
  }
  async function revokeQuick() {
    const { session } = await currentSession();
    const account = readRemembered(localStorage).find(
      (a) => a.userId === session.user.id,
    );
    if (!account) return;
    try {
      await revoke(session.access_token, account);
    } finally {
      forgetRemembered(session.user.id);
    }
  }
  function forgetRemembered(user: string) {
    try {
      forget(localStorage, user);
    } catch {
      /* Nothing stored. */
    }
    setRemembered(readRemembered(localStorage));
  }
  async function signIn(address: string, password: string) {
    setError("");
    setMode("loading");
    try {
      const sdk = await getClient();
      const result = await sdk.auth.signInWithPassword({
        email: address,
        password,
      });
      if (result.error) throw result.error;
      if (!result.data.session)
        throw new Error("Sign-in did not return a session.");
      preferLive();
      markPin(false);
      setOfferQuick(
        !readRemembered(localStorage).some(
          (a) => a.userId === result.data.session!.user.id,
        ),
      );
      await open(result.data.session, sdk);
    } catch (cause) {
      setError(message(cause));
      setMode("signin");
    }
  }
  async function signOut() {
    markPin(false);
    epoch.current++;
    clearPrivate();
    activeUser.current = null;
    setMode("signin");
    setError("");
    const sdk = client.current;
    unsubscribe.current?.();
    unsubscribe.current = null;
    if (sdk) {
      sdk.auth.stopAutoRefresh();
      try {
        await sdk.auth.signOut({ scope: "local" });
      } catch {
        /* Local credentials removed below even without network. */
      }
    }
    try {
      localStorage.removeItem(AUTH_KEY);
    } catch {
      setError(
        "This browser could not clear stored sign-in data. Clear this site’s storage before sharing this device.",
      );
    }
    client.current = null;
  }
  function showDemo() {
    epoch.current++;
    publish(sample());
    setMode("demo");
    setError("");
    setEmail("");
    try {
      localStorage.setItem(MODE_KEY, "demo");
    } catch {
      /* No persistence in this browser. */
    }
  }
  const plannerHousehold = snapshot?.scope.householdId ?? "";
  const planner = useMemo<Planner | null>(() => {
    if (mode === "demo") return samplePlanner();
    if (mode !== "live" || !plannerHousehold) return null;
    return livePlanner(async () => {
      const session = client.current
        ? (await client.current.auth.getSession()).data.session
        : null;
      if (!session) throw new Error("Please sign in again.");
      return session.access_token;
    }, plannerHousehold);
  }, [mode, plannerHousehold]);
  function storeWeek(week: SavedWeek) {
    const snap = current.current;
    if (!snap) return;
    const next: Snapshot = {
      ...snap,
      savedAt: Date.now(),
      weeks: orderWeeks([
        ...snap.weeks.filter((w) => w.weekStart !== week.weekStart),
        week,
      ]),
    };
    try {
      persist(localStorage, next);
    } catch {
      setError(
        "Your week was saved, but this browser could not keep an offline copy.",
      );
    }
    publish(next);
  }
  async function manage(
    body:
      | { action: "create"; name: string }
      | { action: "join"; code: string }
      | { action: "rotate" },
  ) {
    const sdk = client.current;
    const session = sdk ? (await sdk.auth.getSession()).data.session : null;
    if (!session) throw new Error("Please sign in again.");
    const result = await manageHousehold(session.access_token, body);
    if (body.action === "rotate") {
      const hint = result.joinCode.replace(/[^A-Z0-9]/gi, "").slice(-4);
      setHome((h) => (h ? { ...h, codeHint: hint } : h));
    }
    // After create or join the caller reopens with connect(), once it has
    // shown the new invitation code.
    return result.joinCode;
  }
  function updateWeek(
    weekStart: string,
    change: (week: SavedWeek) => SavedWeek,
  ) {
    const snap = current.current;
    const week = snap?.weeks.find((w) => w.weekStart === weekStart);
    if (!snap || !week) return;
    storeWeek(change(week));
  }
  function setGrocery(
    week: string,
    item: string,
    changes: { checked?: boolean; needed_this_week?: boolean },
  ) {
    if (!current.current || !["demo", "live", "offline"].includes(mode)) return;
    try {
      const queued = enqueue(current.current, week, item, changes);
      // Sample data never syncs anywhere.
      const next = mode === "demo" ? { ...queued, pending: [] } : queued;
      persist(localStorage, next);
      publish(next);
      setError("");
      if (mode === "live") void sync();
    } catch {
      setError(
        "This change could not be saved on your device. Check browser storage and try again.",
      );
    }
  }
  return (
    <Context
      value={{
        savedWeeks: snapshot?.weeks ?? [],
        mode,
        error,
        householdName,
        email,
        readOnly: !["demo", "live", "offline"].includes(mode),
        pendingCount: snapshot?.pending.length ?? 0,
        review,
        snapshot,
        planner,
        storeWeek,
        updateWeek,
        household: home,
        manageHousehold: manage,
        remembered,
        offerQuick,
        dismissQuickOffer: () => setOfferQuick(false),
        unlockedWithPin,
        signUp,
        sendReset,
        setPassword,
        reauthenticate,
        unlockQuick,
        setupQuick,
        revokeQuick,
        forgetRemembered,
        userId,
        resolveReview,
        setGrocery,
        connect,
        signIn,
        signOut,
        showDemo,
      }}
    >
      {children}
    </Context>
  );
}
export function useMealz() {
  const value = useContext(Context);
  if (!value) throw new Error("MealzProvider is missing.");
  return value;
}
