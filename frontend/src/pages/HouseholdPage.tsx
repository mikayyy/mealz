import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMealz } from "../data/MealzProvider";
import { friendlyError } from "../data/planning";
import { QuickSetupForm } from "../components/SignIn";

// Signed-in account: the household, its invitation code, and the profile.
export function HouseholdPage() {
  const { household, householdName, email, manageHousehold, mode } = useMealz();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  if (mode !== "live" || !household)
    return (
      <section>
        <Link className="back-link" to="/">
          ← Your weeks
        </Link>
        <h1>Household</h1>
        <p className="muted">
          {mode === "demo"
            ? "The sample household has no members. Open your household to manage it."
            : "Reconnect to manage your household."}
        </p>
        <Link to="/profile">Profile</Link>
      </section>
    );
  async function rotate() {
    setWorking(true);
    setError("");
    try {
      setCode(await manageHousehold({ action: "rotate" }));
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="plan">
      <Link className="back-link" to="/">
        ← Your weeks
      </Link>
      <h1>{householdName}</h1>
      <p className="muted">
        Signed in as {email}. You are a household {household.role}.
      </p>
      <div className="card">
        <h2>Invite someone</h2>
        {household.role === "owner" ? (
          <>
            {code ? (
              <p className="invite-code" role="status">
                New invitation code: <b>{code}</b>
                <span className="muted">
                  Share it now; Mealz won’t show it again.
                </span>
              </p>
            ) : household.codeHint ? (
              <p className="muted">
                The current code ends in {household.codeHint}.
              </p>
            ) : null}
            <button
              className="button secondary"
              disabled={working}
              onClick={() => void rotate()}
            >
              {working ? "Creating…" : "Create a new invitation code"}
            </button>
            <p className="muted">
              This replaces the previous code. Members stay connected.
            </p>
          </>
        ) : (
          <p className="muted">
            Ask your household owner for an invitation code to share.
          </p>
        )}
        {error ? (
          <p className="plan-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <Link className="button secondary" to="/profile">
        Edit profile
      </Link>
      <SignInSettings />
    </section>
  );
}

// Password and quick login for the signed-in person on this device.
function SignInSettings() {
  const {
    remembered,
    userId,
    unlockedWithPin,
    reauthenticate,
    setPassword,
    revokeQuick,
  } = useMealz();
  const quick = remembered.find((a) => a.userId === userId);
  const [panel, setPanel] = useState<"" | "confirm" | "password" | "quick">("");
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  async function run(task: () => Promise<string>) {
    setWorking(true);
    setStatus("Please wait…");
    try {
      setStatus(await task());
    } catch (cause) {
      setStatus(friendlyError(cause));
    } finally {
      setWorking(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("secret") ?? "");
    if (panel === "confirm")
      void run(async () => {
        await reauthenticate(value);
        setPanel("password");
        return "";
      });
    else
      void run(async () => {
        await setPassword(value);
        setPanel("");
        return "Password saved.";
      });
  }
  return (
    <div className="card">
      <h2>Sign-in on this device</h2>
      {panel === "confirm" || panel === "password" ? (
        <form onSubmit={submit}>
          <label className="field">
            <span>
              {panel === "confirm"
                ? "Current password (you opened Mealz with your code)"
                : "New password (at least 8 characters)"}
            </span>
            <input
              key={panel}
              name="secret"
              type="password"
              required
              minLength={panel === "password" ? 8 : 1}
              maxLength={128}
              autoComplete={
                panel === "confirm" ? "current-password" : "new-password"
              }
            />
          </label>
          <div className="card-actions">
            <button className="button primary" type="submit" disabled={working}>
              {panel === "confirm" ? "Continue" : "Save password"}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setPanel("");
                setStatus("");
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : panel === "quick" ? (
        <QuickSetupForm
          title={quick ? "Change your code" : "Set up quick login"}
          onDone={() => {
            setPanel("");
            setStatus("Quick login saved.");
          }}
          onSkip={() => setPanel("")}
        />
      ) : (
        <div className="plan-actions">
          <button
            className="button secondary"
            onClick={() => {
              setStatus("");
              setPanel(unlockedWithPin ? "confirm" : "password");
            }}
          >
            Set or change password
          </button>
          <button
            className="button secondary"
            onClick={() => {
              setStatus("");
              setPanel("quick");
            }}
          >
            {quick ? "Change quick-login code" : "Set up quick login"}
          </button>
          {quick ? (
            <button
              className="link-button"
              disabled={working}
              onClick={() =>
                void run(async () => {
                  await revokeQuick();
                  return "Quick login is off on this device.";
                })
              }
            >
              Turn off quick login on this device
            </button>
          ) : null}
        </div>
      )}
      <p className="auth-status" role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}

// Signed in, but no household yet: create one or join with a code.
export function HouseholdSetup() {
  const { manageHousehold, email, signOut, connect } = useMealz();
  const [step, setStep] = useState<"choose" | "create" | "join">("choose");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [created, setCreated] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(
      new FormData(event.currentTarget).get("value") ?? "",
    ).trim();
    setWorking(true);
    setError("");
    try {
      const code =
        step === "create"
          ? await manageHousehold({ action: "create", name: value })
          : await manageHousehold({ action: "join", code: value });
      if (step === "create") setCreated(code);
      else {
        location.hash = "#/profile";
        await connect();
      }
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setWorking(false);
    }
  }
  if (created)
    return (
      <section className="plan" role="status">
        <h1>Your household is ready</h1>
        <p>
          Invitation code: <b>{created}</b>
        </p>
        <p className="muted">
          Share it with your family so they can join. Next, set up your profile.
        </p>
        <button
          className="button primary"
          onClick={() => {
            location.hash = "#/profile";
            void connect();
          }}
        >
          Set up your profile
        </button>
      </section>
    );
  return (
    <section className="plan">
      <h1>Who are you cooking with?</h1>
      <p className="muted">
        {email ? `Signed in as ${email}. ` : ""}Create a household for your
        family, or join one to share its profile, meals, and groceries.
      </p>
      {step === "choose" ? (
        <div className="plan-actions">
          <button className="button primary" onClick={() => setStep("create")}>
            Create a household
          </button>
          <button className="button secondary" onClick={() => setStep("join")}>
            Join with a code
          </button>
        </div>
      ) : (
        <form className="card" onSubmit={(event) => void submit(event)}>
          <label className="field">
            <span>
              {step === "create" ? "Household name" : "Invitation code"}
            </span>
            <input
              name="value"
              required
              maxLength={step === "create" ? 60 : 12}
              autoComplete={step === "create" ? "organization" : "off"}
              autoCapitalize={step === "join" ? "characters" : "words"}
              placeholder={step === "create" ? "e.g. The Smiths" : "ABCD-EFGH"}
            />
          </label>
          {error ? (
            <p className="plan-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="card-actions">
            <button className="button primary" type="submit" disabled={working}>
              {working
                ? "Connecting…"
                : step === "create"
                  ? "Create household"
                  : "Join household"}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setStep("choose");
                setError("");
              }}
            >
              Back
            </button>
          </div>
        </form>
      )}
      <button className="link-button" onClick={() => void signOut()}>
        Sign out
      </button>
    </section>
  );
}
