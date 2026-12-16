import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { DayName } from "../../../types";
import { useMealz } from "../data/MealzProvider";
import {
  DAYS,
  draftKey,
  emptyDraft,
  friendlyError,
  ideaCount,
  isConflict,
  readDraft,
  sortDays,
  writeDraft,
  type Idea,
  type PlanDraft,
  type Profile,
} from "../data/planning";
import { weeks } from "../domain/legacy";
import { weekLabel } from "../domain/format";

type Busy = null | "ideas" | "recipes" | "saving";

function conflictText(
  conflicts: Array<{ preference: string; matches: string[] }>,
) {
  const items = [...new Set(conflicts.flatMap((c) => c.matches))];
  const prefs = [...new Set(conflicts.map((c) => c.preference))];
  return `${items.join(", ")} ${items.length === 1 ? "does" : "do"} not fit ${prefs.join(" + ")}.`;
}

export function PlanPage() {
  const { weekStart = "" } = useParams();
  const { planner, savedWeeks, snapshot, storeWeek, mode } = useMealz();
  const navigate = useNavigate();
  const saved = savedWeeks.find((w) => w.weekStart === weekStart) ?? null;
  const scope = snapshot?.scope;
  const key = scope ? draftKey(scope) : "";
  const [draft, setDraftState] = useState<PlanDraft>(
    () =>
      (key && readDraft(localStorage, key, weekStart)) ||
      emptyDraft(
        weekStart,
        (saved?.meals.map((m) => m.day) ?? []).filter((d): d is DayName =>
          DAYS.includes(d as DayName),
        ),
      ),
  );
  const [profile, setProfile] = useState<Profile | null | undefined>();
  const [prepared, setPrepared] = useState<Idea[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  function setDraft(next: PlanDraft) {
    setDraftState(next);
    if (key) writeDraft(localStorage, key, next);
  }
  useEffect(() => {
    if (!planner) return;
    let live = true;
    planner.profile().then(
      (value) => live && setProfile(value),
      (cause: unknown) => {
        if (!live) return;
        setProfile(null);
        setError(friendlyError(cause));
      },
    );
    void planner
      .prepared(weekStart)
      .then((ideas) => live && setPrepared(ideas));
    return () => {
      live = false;
    };
  }, [planner, weekStart]);
  // Leaving the screen stops a request that would land nowhere.
  useEffect(() => () => controller.current?.abort(), []);

  const allowed = [weeks.currentWeekStart(), weeks.nextWeekStart()];
  if (!allowed.includes(weekStart))
    return (
      <section>
        <h1>That week can’t be planned here</h1>
        <p className="muted">You can plan this week or next week.</p>
        <Link to="/">Your weeks</Link>
      </section>
    );
  if (!planner)
    return (
      <section>
        <Link className="back-link" to="/">
          ← Your weeks
        </Link>
        <h1>Planning needs a connection</h1>
        <p className="muted">
          {mode === "offline"
            ? "You’re using the downloaded copy. Reconnect to plan a new week; your groceries still work offline."
            : "Open your household to plan a week."}
        </p>
      </section>
    );

  const needed = draft.days.length;
  const conflicts = profile
    ? weeks.householdUseUpConflicts(draft.useUp, profile.dietTags, {
        neverUse: profile.neverUse ?? [],
        avoid: profile.avoid ?? [],
      })
    : [];
  const diet =
    profile?.dietTags.filter((tag) => tag !== "No Dietary Restrictions") ?? [];
  const count = ideaCount(needed);
  const overrides = !!draft.useUp.trim() || !!draft.notes.trim();
  const usePrepared = prepared.length >= count && !overrides;
  const step = draft.built ? "save" : draft.ideas.length ? "ideas" : "details";

  function begin(kind: Busy) {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setBusy(kind);
    setError("");
    return next;
  }
  function finish(signal: AbortController) {
    if (controller.current === signal) {
      controller.current = null;
      setBusy(null);
    }
  }
  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setBusy(null);
  }
  async function findIdeas(previous: string[] = []) {
    if (!planner || !profile) return;
    if (!needed) return setError("Choose at least one cooking day.");
    if (!previous.length && usePrepared) {
      setDraft({ ...draft, ideas: prepared.slice(0, count), selected: [] });
      return;
    }
    const signal = begin("ideas");
    try {
      const ideas = await planner.ideas(
        {
          profile,
          days: draft.days,
          count,
          useUp: draft.useUp,
          notes: draft.notes,
          previous,
        },
        signal.signal,
      );
      if (signal.signal.aborted) return;
      setDraft({ ...draft, ideas, selected: [] });
      heading.current?.focus();
    } catch (cause) {
      if (!signal.signal.aborted) setError(friendlyError(cause));
    } finally {
      finish(signal);
    }
  }
  function toggleIdea(id: string) {
    const i = draft.selected.indexOf(id);
    if (i >= 0)
      setDraft({ ...draft, selected: draft.selected.filter((x) => x !== id) });
    else if (draft.selected.length < needed)
      setDraft({ ...draft, selected: [...draft.selected, id] });
  }
  async function buildWeek() {
    if (!planner || !profile) return;
    const ideas = draft.selected
      .map((id) => draft.ideas.find((idea) => idea.id === id))
      .filter((idea): idea is Idea => !!idea);
    if (ideas.length !== needed) return;
    const signal = begin("recipes");
    try {
      const meals = await planner.recipes(
        {
          profile,
          days: draft.days,
          ideas,
          useUp: draft.useUp,
          notes: draft.notes,
        },
        signal.signal,
      );
      if (signal.signal.aborted) return;
      const next: PlanDraft = {
        ...draft,
        built: {
          meals,
          expectedRevision: saved?.revision ?? 0,
          requestKey: crypto.randomUUID(),
        },
      };
      setDraft(next);
      finish(signal);
      await save(next);
    } catch (cause) {
      if (!signal.signal.aborted) setError(friendlyError(cause));
    } finally {
      finish(signal);
    }
  }
  async function save(current: PlanDraft, replace = false) {
    if (!planner || !profile || !current.built) return;
    setBusy("saving");
    setError("");
    setConflict(false);
    try {
      let built = current.built;
      if (replace) {
        // Save over the household's newer copy only when asked to.
        built = {
          ...built,
          expectedRevision: await planner.revision(weekStart),
          requestKey: crypto.randomUUID(),
        };
        setDraft({ ...current, built });
      }
      const week = await planner.save({
        weekStart,
        profile,
        days: current.days,
        useUp: current.useUp,
        notes: current.notes,
        built,
      });
      storeWeek(week);
      if (key) writeDraft(localStorage, key, null);
      navigate(`/weeks/${weekStart}/meals`);
    } catch (cause) {
      if (isConflict(cause)) setConflict(true);
      else setError(friendlyError(cause));
    } finally {
      setBusy(null);
    }
  }

  const status = error ? (
    <p className="plan-error" role="alert">
      {error}
    </p>
  ) : null;

  if (busy === "recipes" || busy === "saving")
    return (
      <section className="plan" aria-busy="true">
        <h1>Building your week…</h1>
        <p className="muted" role="status">
          {busy === "recipes"
            ? "Writing recipes for the dinners you picked. This can take up to a minute."
            : "Saving your week and putting the grocery list together."}
        </p>
        <div className="plan-progress" aria-hidden="true" />
        {busy === "recipes" ? (
          <button className="button secondary" onClick={cancel}>
            Back to ideas
          </button>
        ) : null}
      </section>
    );

  if (step === "save" && draft.built)
    return (
      <section className="plan">
        <h1 ref={heading} tabIndex={-1}>
          Your recipes are ready
        </h1>
        {conflict ? (
          <div className="plan-error" role="alert">
            <p>
              Someone in your household saved {weekLabel(weekStart)} while you
              were planning. Your new dinners are still here.
            </p>
            <div className="card-actions">
              <button
                className="button primary"
                onClick={() => void save(draft, true)}
              >
                Replace it with my dinners
              </button>
              <Link
                className="button secondary"
                to={`/weeks/${weekStart}/meals`}
              >
                Keep theirs
              </Link>
            </div>
          </div>
        ) : (
          <>
            <p className="muted">
              They aren’t saved yet. Saving again won’t write new recipes.
            </p>
            {status}
            <button className="button primary" onClick={() => void save(draft)}>
              Save my week
            </button>
          </>
        )}
        <ul className="week-preview">
          {draft.built.meals.map((meal) => (
            <li key={meal.id}>
              <span>{meal.day.slice(0, 3)}</span>
              {meal.title}
            </li>
          ))}
        </ul>
        <button
          className="link-button"
          onClick={() => setDraft({ ...draft, built: null })}
        >
          Discard these and pick again
        </button>
      </section>
    );

  if (step === "ideas") {
    const chosen = draft.selected.length;
    return (
      <section className="plan">
        <button
          className="link-button back-link"
          onClick={() => setDraft({ ...draft, ideas: [], selected: [] })}
        >
          ← Edit plan
        </button>
        <h1 ref={heading} tabIndex={-1}>
          Pick {needed} dinner{needed === 1 ? "" : "s"}
        </h1>
        <p className="muted">
          Choose from {draft.ideas.length} ideas. Recipes and groceries are
          built after you decide.
        </p>
        <p
          className={`selection-status${chosen === needed ? " ready" : ""}`}
          aria-live="polite"
        >
          <b>
            {chosen} of {needed} picked
          </b>
          {chosen ? (
            <span className="muted">
              {draft.selected
                .map((id, i) => {
                  const idea = draft.ideas.find((x) => x.id === id);
                  return `${draft.days[i]?.slice(0, 3)}: ${idea?.title ?? ""}`;
                })
                .join(" · ")}
            </span>
          ) : null}
        </p>
        {status}
        <div className="idea-grid">
          {draft.ideas.map((idea) => {
            const n = draft.selected.indexOf(idea.id);
            return (
              <button
                key={idea.id}
                className={`card idea-card${n >= 0 ? " picked" : ""}`}
                aria-pressed={n >= 0}
                disabled={busy !== null || (n < 0 && chosen >= needed)}
                onClick={() => toggleIdea(idea.id)}
              >
                {n >= 0 ? (
                  <span className="pick-number" aria-hidden="true">
                    {draft.days[n]?.slice(0, 3)}
                  </span>
                ) : null}
                <span className="idea-title">{idea.title}</span>
                <span className="muted">{idea.description}</span>
                <span className="tags">
                  <span>{idea.total_minutes} min</span>
                  {idea.protein ? <span>{idea.protein}</span> : null}
                  {idea.tags.slice(0, 2).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="plan-actions">
          <button
            className="button primary"
            disabled={chosen !== needed || busy !== null}
            onClick={() => void buildWeek()}
          >
            {chosen === needed
              ? "Build my week"
              : `Pick ${needed - chosen} more`}
          </button>
          <button
            className="button secondary"
            disabled={busy !== null}
            onClick={() => void findIdeas(draft.ideas.map((x) => x.title))}
          >
            {busy === "ideas"
              ? "Finding new ideas…"
              : `Show ${count} different ideas`}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="plan">
      <Link className="back-link" to="/">
        ← Your weeks
      </Link>
      <p className="eyebrow">
        {weekStart === weeks.currentWeekStart() ? "This week" : "Next week"}
      </p>
      <h1 ref={heading} tabIndex={-1}>
        Plan {weekLabel(weekStart)}
      </h1>
      {saved ? (
        <p className="muted">
          This replaces the {saved.meals.length} dinners already saved for this
          week. Items you added to the grocery list stay.
        </p>
      ) : null}
      {status}
      {usePrepared && needed ? (
        <p className="ready-ideas" role="status">
          <b>Ideas ready.</b> {count} options were prepared ahead of time.
        </p>
      ) : null}
      <fieldset className="day-picker">
        <legend>Which days are you cooking?</legend>
        <div className="day-grid">
          {DAYS.map((day) => {
            const on = draft.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                className={`day-button${on ? " selected" : ""}`}
                aria-pressed={on}
                aria-label={day}
                onClick={() => {
                  setError("");
                  setDraft({
                    ...draft,
                    days: on
                      ? draft.days.filter((d) => d !== day)
                      : sortDays([...draft.days, day]),
                  });
                }}
              >
                {day.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="field">
        <span>Any ingredients to use up?</span>
        <input
          value={draft.useUp}
          maxLength={2000}
          placeholder="Optional"
          onChange={(e) => setDraft({ ...draft, useUp: e.target.value })}
        />
      </label>
      {conflicts.length ? (
        <div className="plan-warning" role="status">
          <b>These ingredients may conflict with your profile.</b>
          <p>
            {conflictText(conflicts)} Mealz will follow your profile, so it may
            leave{" "}
            {conflicts.flatMap((c) => c.matches).length === 1
              ? "that ingredient"
              : "those ingredients"}{" "}
            out. <Link to="/profile">Edit profile</Link>
          </p>
        </div>
      ) : null}
      <label className="field">
        <span>Anything else for this week?</span>
        <textarea
          value={draft.notes}
          maxLength={4000}
          placeholder="Optional"
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
      </label>
      <button
        className="button primary"
        disabled={!profile || busy !== null}
        onClick={() => void findIdeas()}
      >
        {busy === "ideas"
          ? `Finding ${count} good options…`
          : usePrepared && needed
            ? `See ${count} ready ideas`
            : `Find ${count} meal ideas`}
      </button>
      {busy === "ideas" ? (
        <button className="link-button" onClick={cancel}>
          Cancel
        </button>
      ) : null}
      <aside className="card household-summary">
        <h2>
          Cooking for <Link to="/profile">Edit</Link>
        </h2>
        {profile === undefined ? (
          <p className="muted">Loading your profile…</p>
        ) : profile ? (
          <p className="muted">
            {profile.adults} adult{profile.adults === 1 ? "" : "s"} ·{" "}
            {profile.children} child{profile.children === 1 ? "" : "ren"}
            {diet.length ? ` · ${diet.join(" · ")}` : ""}
            {profile.neverUse?.length
              ? ` · never ${profile.neverUse.join(", ")}`
              : ""}
          </p>
        ) : (
          <p className="muted">
            Set up your profile first, then come back to plan.{" "}
            <Link to="/profile">Set up your profile</Link>
          </p>
        )}
      </aside>
    </section>
  );
}
