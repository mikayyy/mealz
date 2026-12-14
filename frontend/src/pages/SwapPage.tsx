import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import type { DayName, Meal } from "../../../types";
import type { SavedWeek } from "../data/demo";
import { useMealz } from "../data/MealzProvider";
import {
  friendlyError,
  isConflict,
  replaceMeal,
  sortDays,
  type BuiltWeek,
  type Profile,
} from "../data/planning";

type Phase = "finding" | "choose" | "saving" | "failed";

// Swap one dinner: two alternatives, pick one, save the week. Groceries are
// rebuilt on the server, keeping check-offs and items added by hand.
export function SwapPage() {
  const week = useOutletContext<SavedWeek>();
  const { mealId = "" } = useParams();
  const { planner, storeWeek } = useMealz();
  const navigate = useNavigate();
  const meal = week.meals.find((m) => m.id === mealId) ?? null;
  const [phase, setPhase] = useState<Phase>("finding");
  const [options, setOptions] = useState<Meal[]>([]);
  const [error, setError] = useState("");
  const profile = useRef<Profile | null>(null);
  const pending = useRef<{ built: BuiltWeek; choice: Meal } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const meals = `/weeks/${week.weekStart}/meals`;

  async function find() {
    if (!planner || !meal) return;
    controller.current?.abort();
    const signal = new AbortController();
    controller.current = signal;
    setPhase("finding");
    setError("");
    try {
      profile.current ??= await planner.profile();
      if (!profile.current)
        throw new Error(
          "Set up your profile in the current Mealz app first, then try again.",
        );
      const alternatives = await planner.swap(
        {
          profile: profile.current,
          meal,
          others: week.meals.filter((m) => m.id !== meal.id),
          useUp: week.useUp ?? "",
          notes: week.notes ?? "",
        },
        signal.signal,
      );
      if (signal.signal.aborted) return;
      setOptions(alternatives);
      setPhase("choose");
    } catch (cause) {
      if (signal.signal.aborted) return;
      setError(friendlyError(cause));
      setPhase("failed");
    }
  }
  useEffect(() => {
    void find();
    return () => controller.current?.abort();
    // Ask once per dinner; "Try again" asks again.
  }, [mealId]);

  async function save(built: BuiltWeek, base: SavedWeek) {
    if (!planner || !profile.current) throw new Error("Please try again.");
    return planner.save({
      weekStart: base.weekStart,
      profile: profile.current,
      days: sortDays(base.meals.map((m) => m.day as DayName)),
      useUp: base.useUp ?? "",
      notes: base.notes ?? "",
      built,
    });
  }
  async function choose(choice: Meal) {
    if (!meal) return;
    const next = replaceMeal(week, meal.id, choice);
    if (!next) return;
    // A retry after a failed save reuses the same request key.
    if (pending.current?.choice !== choice)
      pending.current = {
        choice,
        built: {
          meals: next,
          expectedRevision: week.revision ?? 0,
          requestKey: crypto.randomUUID(),
        },
      };
    setPhase("saving");
    setError("");
    try {
      let saved: SavedWeek;
      try {
        saved = await save(pending.current.built, week);
      } catch (cause) {
        if (!isConflict(cause) || !planner) throw cause;
        // Someone changed the week meanwhile. Swap the same day in their
        // newer copy, so their other changes stay.
        const latest = await planner.week(week.weekStart);
        const target = latest?.meals.find((m) => m.day === meal.day);
        const merged =
          latest && target && replaceMeal(latest, target.id, choice);
        if (!latest || !merged)
          throw new Error(
            "This week changed on another phone and this dinner is gone. Your swap wasn’t saved.",
          );
        saved = await save(
          {
            meals: merged,
            expectedRevision: latest.revision ?? 0,
            requestKey: crypto.randomUUID(),
          },
          latest,
        );
      }
      pending.current = null;
      storeWeek(saved);
      navigate(meals);
    } catch (cause) {
      setError(friendlyError(cause));
      setPhase("failed");
    }
  }

  if (!meal)
    return (
      <section>
        <h2>That dinner isn’t in this week</h2>
        <Link to={meals}>Back to meals</Link>
      </section>
    );
  if (!planner)
    return (
      <section>
        <h2>Swapping needs a connection</h2>
        <p className="muted">Reconnect to swap a dinner.</p>
        <Link to={meals}>Back to meals</Link>
      </section>
    );
  return (
    <section
      className="plan swap"
      aria-busy={phase === "finding" || phase === "saving"}
    >
      <Link
        className="back-link"
        to={meals}
        onClick={() => controller.current?.abort()}
      >
        ← Keep {meal.title}
      </Link>
      <h2 className="recipe-title">Swap {meal.day}</h2>
      {phase === "finding" ? (
        <>
          <p className="muted" role="status">
            Finding two alternatives for {meal.title}…
          </p>
          <div className="plan-progress" aria-hidden="true" />
        </>
      ) : null}
      {phase === "saving" ? (
        <>
          <p className="muted" role="status">
            Saving the swap and updating your groceries…
          </p>
          <div className="plan-progress" aria-hidden="true" />
        </>
      ) : null}
      {phase === "failed" ? (
        <>
          <p className="plan-error" role="alert">
            {error}
          </p>
          {pending.current ? (
            <button
              className="button primary"
              onClick={() => void choose(pending.current!.choice)}
            >
              Save the swap again
            </button>
          ) : (
            <button className="button primary" onClick={() => void find()}>
              Try again
            </button>
          )}
        </>
      ) : null}
      {phase === "choose" ? (
        <>
          <p className="muted">Two different directions for {meal.day}.</p>
          <div className="idea-grid">
            {options.map((option, i) => (
              <article className="card swap-choice" key={option.id}>
                <p className="eyebrow">Option {i + 1}</p>
                <h3>{option.title}</h3>
                <p className="muted">{option.description}</p>
                <div className="tags">
                  <span>{option.total_minutes} min</span>
                  {option.tags.slice(0, 2).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
                <button
                  className="button primary"
                  onClick={() => void choose(option)}
                >
                  Choose {option.title}
                </button>
              </article>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
