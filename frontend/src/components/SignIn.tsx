import { useState, type FormEvent, type ReactNode } from "react";
import { useMealz } from "../data/MealzProvider";
import { defaultLabel } from "../data/quick";

const text = (cause: unknown) =>
  cause instanceof Error && cause.message ? cause.message : "Please try again.";

function PasswordInput(props: {
  id: string;
  label: string;
  autoComplete: string;
  minLength?: number;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      <span className="password-field">
        <input
          id={props.id}
          name={props.id}
          type={shown ? "text" : "password"}
          autoComplete={props.autoComplete}
          minLength={props.minLength ?? 1}
          maxLength={128}
          required
        />
        <button
          type="button"
          className="text-button"
          aria-controls={props.id}
          aria-pressed={shown}
          aria-label={`Show ${props.label.toLowerCase()}`}
          onClick={() => setShown(!shown)}
        >
          {shown ? "Hide" : "Show"}
        </button>
      </span>
    </div>
  );
}
function PinInput(props: { id: string; label: string; autoComplete?: string }) {
  return (
    <label className="field" htmlFor={props.id}>
      <span>{props.label}</span>
      <input
        id={props.id}
        name={props.id}
        className="pin-input"
        type="password"
        inputMode="numeric"
        autoComplete={props.autoComplete ?? "off"}
        pattern="[0-9]{4}"
        maxLength={4}
        required
      />
    </label>
  );
}
function Card(props: {
  title: string;
  copy: string;
  children: ReactNode;
  status: string;
}) {
  return (
    <section className="card signin">
      <h1>{props.title}</h1>
      <p className="muted">{props.copy}</p>
      {props.children}
      <p className="auth-status" role="status" aria-live="polite">
        {props.status}
      </p>
    </section>
  );
}

type View = "remembered" | "pin" | "signin" | "signup" | "reset";

// Signed out: remembered accounts and PIN first when this device has any,
// then email and password, sign-up and password reset.
export function SignInScreen() {
  const {
    remembered,
    unlockQuick,
    signIn,
    signUp,
    sendReset,
    connect,
    showDemo,
    error,
    forgetRemembered,
  } = useMealz();
  const [view, setView] = useState<View>(
    remembered.length ? "remembered" : "signin",
  );
  const [who, setWho] = useState("");
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  const go = (next: View, note = "") => {
    setView(next);
    setStatus(note);
  };
  const account = remembered.find((a) => a.userId === who);
  const shown = status || error;

  async function run(
    event: FormEvent<HTMLFormElement>,
    task: (data: FormData) => Promise<string | void>,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    setWorking(true);
    setStatus("Please wait…");
    try {
      setStatus((await task(new FormData(form))) ?? "");
    } catch (cause) {
      setStatus(text(cause));
      if (view === "pin") {
        const pin = form.elements.namedItem("pin");
        if (pin instanceof HTMLInputElement) {
          pin.value = "";
          pin.focus();
        }
        if (!remembered.some((a) => a.userId === who)) setView("signin");
      }
    } finally {
      setWorking(false);
    }
  }
  const field = (data: FormData, name: string) =>
    String(data.get(name) ?? "").trim();

  if (view === "remembered" && remembered.length)
    return (
      <Card
        title="Who’s planning?"
        copy="Choose a remembered account on this device."
        status={shown}
      >
        <div className="remembered-list">
          {remembered.map((a) => (
            <button
              key={a.userId}
              className="remembered-account"
              onClick={() => {
                setWho(a.userId);
                go("pin");
              }}
            >
              <b>{a.label || defaultLabel(a.email)}</b>
              <span className="muted">{a.email}</span>
            </button>
          ))}
        </div>
        <div className="auth-links">
          <button className="text-button" onClick={() => go("signin")}>
            Add another person
          </button>
          <button className="text-button" onClick={() => void connect()}>
            Open downloaded household
          </button>
          <button className="text-button" onClick={showDemo}>
            Sample household
          </button>
        </div>
      </Card>
    );

  if (view === "pin" && account)
    return (
      <Card
        title="Your code"
        copy={`${account.label || defaultLabel(account.email)} · ${account.email}`}
        status={shown}
      >
        <form
          onSubmit={(event) =>
            void run(event, async (data) => {
              const pin = field(data, "pin");
              if (!/^\d{4}$/.test(pin)) return "Enter four digits.";
              await unlockQuick(account.userId, pin);
            })
          }
        >
          <PinInput id="pin" label="4-digit code" />
          <button className="button primary" type="submit" disabled={working}>
            {working ? "Opening…" : "Unlock"}
          </button>
        </form>
        <div className="auth-links">
          <button className="text-button" onClick={() => go("remembered")}>
            Back
          </button>
          <button
            className="text-button"
            onClick={() => {
              forgetRemembered(account.userId);
              go(
                remembered.length > 1 ? "remembered" : "signin",
                "Account removed from this browser.",
              );
            }}
          >
            Remove from this browser
          </button>
        </div>
      </Card>
    );

  if (view === "signup")
    return (
      <Card
        title="Create your account"
        copy="Next, create a household or join the people you cook with."
        status={shown}
      >
        <form
          onSubmit={(event) =>
            void run(event, async (data) => {
              const result = await signUp(
                field(data, "email"),
                String(data.get("new-password") ?? ""),
              );
              if (result === "confirm")
                return "Check your email to confirm your account, then come back here to sign in.";
            })
          }
        >
          <label className="field">
            <span>Email</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <PasswordInput
            id="new-password"
            label="Password"
            autoComplete="new-password"
            minLength={8}
          />
          <p className="muted">At least 8 characters.</p>
          <button className="button primary" type="submit" disabled={working}>
            Create account
          </button>
        </form>
        <div className="auth-links">
          <button className="text-button" onClick={() => go("signin")}>
            Back to sign in
          </button>
        </div>
      </Card>
    );

  if (view === "reset")
    return (
      <Card
        title="Reset your password"
        copy="We’ll email you a link to choose a password. Existing Mealz accounts can use this too."
        status={shown}
      >
        <form
          onSubmit={(event) =>
            void run(event, async (data) => {
              await sendReset(field(data, "email"));
              return "If an account exists for that email, a reset link is on its way.";
            })
          }
        >
          <label className="field">
            <span>Email</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <button className="button primary" type="submit" disabled={working}>
            Send reset link
          </button>
        </form>
        <div className="auth-links">
          <button className="text-button" onClick={() => go("signin")}>
            Back to sign in
          </button>
        </div>
      </Card>
    );

  return (
    <Card
      title="Open your household"
      copy="Use your Mealz account. Changes here are shared with your household, the same as in the current app."
      status={shown}
    >
      <form
        onSubmit={(event) =>
          void run(event, async (data) => {
            await signIn(
              field(data, "email"),
              String(data.get("password") ?? ""),
            );
          })
        }
      >
        <label className="field">
          <span>Email</span>
          <input
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
          />
        </label>
        <PasswordInput
          id="password"
          label="Password"
          autoComplete="current-password"
        />
        <button className="button primary" type="submit" disabled={working}>
          {working ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <div className="auth-links">
        <button className="text-button" onClick={() => go("signup")}>
          Create an account
        </button>
        <button className="text-button" onClick={() => go("reset")}>
          Forgot or need a password?
        </button>
        {remembered.length ? (
          <button className="text-button" onClick={() => go("remembered")}>
            Remembered accounts
          </button>
        ) : null}
        <button className="text-button" onClick={() => void connect()}>
          Open remembered or downloaded household
        </button>
        <button className="text-button" onClick={showDemo}>
          Back to sample household
        </button>
      </div>
    </Card>
  );
}

// Opened from a reset link: choose a new password before anything else.
export function PasswordScreen() {
  const { setPassword, signOut } = useMealz();
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setWorking(true);
    setStatus("Saving…");
    try {
      await setPassword(String(data.get("new-password") ?? ""));
    } catch (cause) {
      setStatus(text(cause));
      setWorking(false);
    }
  }
  return (
    <Card
      title="Choose a password"
      copy="Use at least 8 characters."
      status={status}
    >
      <form onSubmit={(event) => void submit(event)}>
        <PasswordInput
          id="new-password"
          label="New password"
          autoComplete="new-password"
          minLength={8}
        />
        <button className="button primary" type="submit" disabled={working}>
          Save password
        </button>
      </form>
      <div className="auth-links">
        <button className="text-button" onClick={() => void signOut()}>
          Cancel
        </button>
      </div>
    </Card>
  );
}

/** "Make this device yours?" after a password sign-in on an unremembered device. */
export function QuickSetupForm(props: {
  onDone: () => void;
  onSkip?: () => void;
  title: string;
}) {
  const { setupQuick, email, remembered, userId } = useMealz();
  const existing = remembered.find((a) => a.userId === userId);
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const pin = String(data.get("quick-pin") ?? ""),
      confirm = String(data.get("quick-confirm") ?? ""),
      label = String(data.get("label") ?? "").trim();
    if (!/^\d{4}$/.test(pin)) return setStatus("Choose exactly four digits.");
    if (pin !== confirm) return setStatus("The codes don’t match.");
    setWorking(true);
    setStatus("Saving…");
    try {
      await setupQuick(label, pin);
      props.onDone();
    } catch (cause) {
      setStatus(text(cause));
      setWorking(false);
    }
  }
  return (
    <section className="card quick-setup">
      <h2>{props.title}</h2>
      <p className="muted">
        Next time, choose your name and use a 4-digit code. This device and the
        code work together.
      </p>
      <form onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span>Name on this device</span>
          <input
            name="label"
            maxLength={40}
            autoComplete="nickname"
            defaultValue={existing?.label || defaultLabel(email)}
            required
          />
        </label>
        <PinInput
          id="quick-pin"
          label="Choose a 4-digit code"
          autoComplete="new-password"
        />
        <PinInput
          id="quick-confirm"
          label="Confirm code"
          autoComplete="new-password"
        />
        <div className="card-actions">
          <button className="button primary" type="submit" disabled={working}>
            Save quick login
          </button>
          {props.onSkip ? (
            <button
              className="button secondary"
              type="button"
              onClick={props.onSkip}
            >
              Not now
            </button>
          ) : null}
        </div>
      </form>
      <p className="auth-status" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
