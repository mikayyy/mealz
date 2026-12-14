import { useState } from "react";
import { Link, useOutletContext } from "react-router";
import type { SavedWeek } from "../data/demo";
import { useMealz } from "../data/MealzProvider";
import {
  friendlyError,
  isMakeAgain,
  withMakeAgain,
  MAKE_AGAIN,
} from "../data/planning";

export function MealsPage() {
  const week = useOutletContext<SavedWeek>();
  const { planner, updateWeek } = useMealz();
  const [busy, setBusy] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");

  function setTags(mealId: string, tags: (current: string[]) => string[]) {
    updateWeek(week.weekStart, (w) => ({
      ...w,
      meals: w.meals.map((m) =>
        m.id === mealId ? { ...m, tags: tags(m.tags) } : m,
      ),
    }));
  }
  async function toggle(mealId: string, on: boolean) {
    if (!planner || busy.has(mealId)) return;
    setBusy((b) => new Set(b).add(mealId));
    setError("");
    setTags(mealId, (tags) => withMakeAgain(tags, on));
    try {
      const tags = await planner.feedback(week, mealId, on);
      setTags(mealId, () => tags);
    } catch (cause) {
      setTags(mealId, (tags) => withMakeAgain(tags, !on));
      setError(friendlyError(cause));
    } finally {
      setBusy((b) => {
        const next = new Set(b);
        next.delete(mealId);
        return next;
      });
    }
  }

  return (
    <section aria-label="This week's dinners" className="meal-list">
      {planner ? (
        <p className="muted learning-note">
          Mark dinners to make again, and Mealz will use them to shape future
          ideas.
        </p>
      ) : null}
      {error ? (
        <p className="plan-error" role="alert">
          {error}
        </p>
      ) : null}
      {week.meals.map((meal) => {
        const liked = isMakeAgain(meal);
        return (
          <article className="card meal-card" key={meal.id}>
            <div className="meal-top">
              <p className="eyebrow">{meal.day}</p>
              <span className="time">{meal.total_minutes} min</span>
            </div>
            <h2>
              <Link to={`../recipes/${meal.id}`}>{meal.title}</Link>
            </h2>
            <p className="muted">{meal.description}</p>
            <div className="meal-bottom">
              <div className="tags">
                {meal.tags
                  .filter((tag) => tag !== MAKE_AGAIN)
                  .map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
              </div>
              <Link className="recipe-link" to={`../recipes/${meal.id}`}>
                Cook this <span aria-hidden="true">→</span>
              </Link>
            </div>
            {planner ? (
              <div className="meal-actions">
                <button
                  className={`make-again${liked ? " liked" : ""}`}
                  aria-pressed={liked}
                  aria-label={`Make ${meal.title} again`}
                  disabled={busy.has(meal.id)}
                  onClick={() => void toggle(meal.id, !liked)}
                >
                  <span aria-hidden="true">{liked ? "★" : "☆"}</span>{" "}
                  {liked ? "On the make-again list" : "Make again"}
                </button>
                <Link className="button secondary" to={`../swap/${meal.id}`}>
                  Swap
                </Link>
              </div>
            ) : liked ? (
              <p className="muted">★ On the make-again list</p>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}
