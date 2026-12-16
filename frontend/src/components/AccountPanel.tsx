import { Link } from "react-router";
import { useMealz } from "../data/MealzProvider";
import { SignInScreen } from "./SignIn";
export function AccountPanel() {
  const { mode, connect, signOut, showDemo, error, householdName, email } =
    useMealz();
  if (mode === "demo")
    return (
      <aside className="preview-banner">
        <strong>Sample household</strong>
        <span>
          Changes save on this device. No real household data is connected.
        </span>
        <button className="text-button" onClick={() => void connect()}>
          Open my household
        </button>
        <Link className="text-button" to="/profile">
          Sample profile
        </Link>
        {error ? <p role="alert">{error}</p> : null}
      </aside>
    );
  if (mode === "setup") return null;
  if (mode === "loading")
    return (
      <aside className="preview-banner" role="status">
        Opening your household…
      </aside>
    );
  if (mode === "live" || mode === "offline")
    return (
      <aside className="preview-banner">
        <strong>{householdName} · preview</strong>
        <span>
          {email} ·{" "}
          {mode === "offline"
            ? "Downloaded data; reconnect to refresh."
            : "Shared with your household. Recipes stay downloaded for up to 7 days."}
        </span>
        {mode === "live" ? (
          <>
            <Link className="text-button" to="/profile">
              Profile
            </Link>
            <Link className="text-button" to="/household">
              Household
            </Link>
          </>
        ) : null}
        <button className="text-button" onClick={() => void signOut()}>
          Sign out
        </button>
        <button className="text-button" onClick={showDemo}>
          Sample household
        </button>
        {error ? <p role="alert">{error}</p> : null}
      </aside>
    );
  if (mode === "password") return null;
  return <SignInScreen />;
}
