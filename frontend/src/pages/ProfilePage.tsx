import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMealz } from "../data/MealzProvider";
import {
  DIET_GROUPS,
  EQUIPMENT,
  friendlyError,
  parseRules,
  toggleDiet,
  type Profile,
} from "../data/planning";

const EMPTY: Profile = {
  adults: 2,
  children: 0,
  householdSize: 2,
  dietTags: [],
  equipment: [],
  neverUse: [],
  avoid: [],
  stores: [],
};

function Counter(props: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const { label, hint, value, onChange } = props;
  return (
    <div className="profile-counter">
      <div>
        <b>{label}</b>
        <p className="muted">{hint}</p>
      </div>
      <div className="counter" role="group" aria-label={label}>
        <button
          type="button"
          aria-label={`Fewer ${label.toLowerCase()}`}
          disabled={value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
        >
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= 20}
          onClick={() => onChange(Math.min(20, value + 1))}
        >
          +
        </button>
      </div>
    </div>
  );
}

// The household's shared profile: who we feed, diet, food rules, equipment.
export function ProfilePage() {
  const { planner, mode } = useMealz();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [rules, setRules] = useState({ neverUse: "", avoid: "", stores: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!planner) return;
    let live = true;
    planner.profile().then(
      (value) => {
        if (!live) return;
        const p = value ?? EMPTY;
        setProfile(p);
        setRules({
          neverUse: (p.neverUse ?? []).join(", "),
          avoid: (p.avoid ?? []).join(", "),
          stores: (p.stores ?? []).join(", "),
        });
      },
      (cause: unknown) => live && setError(friendlyError(cause)),
    );
    return () => {
      live = false;
    };
  }, [planner]);

  if (!planner)
    return (
      <section>
        <Link className="back-link" to="/">
          ← Your weeks
        </Link>
        <h1>Profile needs a connection</h1>
        <p className="muted">
          {mode === "offline"
            ? "Reconnect to see or change your household profile."
            : "Open your household to see its profile."}
        </p>
      </section>
    );
  if (!profile)
    return (
      <section className="plan">
        <h1>Profile</h1>
        {error ? (
          <p className="plan-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted" role="status">
            Loading your profile…
          </p>
        )}
      </section>
    );

  const set = (change: Partial<Profile>) =>
    setProfile({ ...profile, ...change });
  const total = Math.max(1, profile.adults + profile.children);
  async function save() {
    if (!planner || !profile) return;
    setSaving(true);
    setError("");
    try {
      await planner.saveProfile({
        ...profile,
        householdSize: total,
        neverUse: parseRules(rules.neverUse),
        avoid: parseRules(rules.avoid),
        stores: parseRules(rules.stores, 10),
      });
      navigate("/");
    } catch (cause) {
      setError(friendlyError(cause));
      setSaving(false);
    }
  }

  return (
    <section className="plan profile">
      <Link className="back-link" to="/">
        ← Your weeks
      </Link>
      <h1>Profile</h1>
      <p className="muted">
        What Mealz remembers from week to week. Everyone in your household
        shares it.
      </p>
      <div className="card">
        <h2>Who are we feeding?</h2>
        <Counter
          label="Adults"
          hint="Full-size servings"
          value={profile.adults}
          onChange={(adults) => set({ adults })}
        />
        <Counter
          label="Children"
          hint="Meals stay kid-adaptable"
          value={profile.children}
          onChange={(children) => set({ children })}
        />
        <p className="muted">
          {total} {total === 1 ? "person" : "people"} total. Recipes are sized
          for everyone.
        </p>
      </div>
      {DIET_GROUPS.map(([group, tags]) => (
        <fieldset className="card choice-group" key={group}>
          <legend>{group}</legend>
          <div className="choice-grid">
            {tags.map((tag) => {
              const on = profile.dietTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  className={`choice${on ? " selected" : ""}`}
                  aria-pressed={on}
                  onClick={() =>
                    set({ dietTags: toggleDiet(profile.dietTags, tag) })
                  }
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="card">
        <h2>Food rules</h2>
        <p className="muted">
          Separate with commas. Mealz follows these in every idea and recipe.
        </p>
        <label className="field">
          <span>Never use</span>
          <input
            value={rules.neverUse}
            autoComplete="off"
            autoCapitalize="none"
            placeholder="e.g. beef, pork"
            onChange={(e) => setRules({ ...rules, neverUse: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Avoid when you can</span>
          <input
            value={rules.avoid}
            autoComplete="off"
            autoCapitalize="none"
            placeholder="e.g. mushrooms"
            onChange={(e) => setRules({ ...rules, avoid: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Where you shop, first choice first</span>
          <input
            value={rules.stores}
            autoComplete="off"
            placeholder="e.g. Trader Joe’s, Wegmans"
            onChange={(e) => setRules({ ...rules, stores: e.target.value })}
          />
        </label>
      </div>
      <fieldset className="card choice-group">
        <legend>Kitchen equipment</legend>
        <p className="muted">
          Special equipment Mealz may design recipes around. None selected means
          no preference.
        </p>
        <div className="choice-grid">
          {EQUIPMENT.map((item) => {
            const on = profile.equipment.includes(item);
            return (
              <button
                key={item}
                type="button"
                className={`choice${on ? " selected" : ""}`}
                aria-pressed={on}
                onClick={() =>
                  set({
                    equipment: on
                      ? profile.equipment.filter((x) => x !== item)
                      : [...profile.equipment, item],
                  })
                }
              >
                {item}
              </button>
            );
          })}
        </div>
        {profile.equipment.length ? (
          <button
            type="button"
            className="link-button"
            onClick={() => set({ equipment: [] })}
          >
            Clear equipment
          </button>
        ) : null}
      </fieldset>
      {error ? (
        <p className="plan-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="plan-actions">
        <button
          className="button primary"
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save profile"}
        </button>
      </div>
    </section>
  );
}
