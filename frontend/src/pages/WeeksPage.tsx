import { Link } from "react-router";
import { useMealz } from "../data/MealzProvider";
import { weeks } from "../domain/legacy";
import { weekLabel } from "../domain/format";
import { planningWeekStart } from "../data/planning";

function eyebrow(start: string) {
  if (start === weeks.currentWeekStart()) return "This week";
  if (start === weeks.nextWeekStart()) return "Next week";
  return "Earlier week";
}

export function WeeksPage() {
  const { savedWeeks, planner } = useMealz();
  const target = planningWeekStart();
  const planned = savedWeeks.some((week) => week.weekStart === target);
  const planCard =
    planner && !planned ? (
      <article className="card plan-card">
        <p className="eyebrow">{eyebrow(target)}</p>
        <h2>{weekLabel(target)}</h2>
        <p className="muted">
          Nothing planned yet. Pick your days and dinners.
        </p>
        <Link className="button primary" to={`/plan/${target}`}>
          Plan {eyebrow(target).toLowerCase()}
        </Link>
      </article>
    ) : null;
  if (!savedWeeks.length)
    return (
      <section>
        <h1>No saved weeks yet</h1>
        {planCard ?? (
          <p className="muted">
            Reconnect to plan your first week. Your weeks will show here.
          </p>
        )}
      </section>
    );
  return (
    <>
      <div className="intro">
        <p className="eyebrow">A little less to think about</p>
        <h1>
          Good food.
          <br />A simpler week.
        </h1>
        <p className="muted">
          Your dinners and shopping, together in one place.
        </p>
      </div>
      <div className="week-grid">
        {planCard}
        {savedWeeks.map((week) => (
          <article className="card week-card" key={week.id}>
            <p className="eyebrow">{eyebrow(week.weekStart)}</p>
            <h2>{weekLabel(week.weekStart)}</h2>
            <p className="muted">
              {week.meals.length} dinners · {week.householdSize} people
            </p>
            <ul className="week-preview">
              {week.meals.map((meal) => (
                <li key={meal.id}>
                  <span>{meal.day.slice(0, 3)}</span>
                  {meal.title}
                </li>
              ))}
            </ul>
            <div className="card-actions">
              <Link
                className="button primary"
                to={`/weeks/${week.weekStart}/meals`}
              >
                See meals <span aria-hidden="true">↗</span>
              </Link>
              <Link
                className="button secondary"
                to={`/weeks/${week.weekStart}/groceries`}
              >
                Groceries
              </Link>
            </div>
            {planner && week.weekStart === target ? (
              <Link className="replan-link" to={`/plan/${target}`}>
                Plan this week again
              </Link>
            ) : null}
          </article>
        ))}
      </div>
    </>
  );
}
