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
  const current = weeks.currentWeekStart();
  const next = weeks.nextWeekStart();
  // Friday to Sunday, next week leads; Monday to Thursday, this week does.
  const upcoming =
    planningWeekStart() === next ? [next, current] : [current, next];
  const planCard = (start: string) => (
    <article className="card plan-card" key={`plan-${start}`}>
      <p className="eyebrow">{eyebrow(start)}</p>
      <h2>{weekLabel(start)}</h2>
      <p className="muted">Nothing planned yet. Pick your days and dinners.</p>
      <Link className="button primary" to={`/plan/${start}`}>
        Plan {eyebrow(start).toLowerCase()}
      </Link>
    </article>
  );
  const weekCard = (week: (typeof savedWeeks)[number]) => (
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
        <Link className="button primary" to={`/weeks/${week.weekStart}/meals`}>
          See meals <span aria-hidden="true">↗</span>
        </Link>
        <Link
          className="button secondary"
          to={`/weeks/${week.weekStart}/groceries`}
        >
          Groceries
        </Link>
      </div>
      {planner && upcoming.includes(week.weekStart) ? (
        <Link className="replan-link" to={`/plan/${week.weekStart}`}>
          Plan {eyebrow(week.weekStart).toLowerCase()} again
        </Link>
      ) : null}
    </article>
  );
  const cards = [
    ...upcoming.flatMap((start) => {
      const week = savedWeeks.find((w) => w.weekStart === start);
      if (week) return [weekCard(week)];
      return planner ? [planCard(start)] : [];
    }),
    ...savedWeeks.filter((w) => !upcoming.includes(w.weekStart)).map(weekCard),
  ];
  if (!savedWeeks.length && !planner)
    return (
      <section>
        <h1>No saved weeks yet</h1>
        <p className="muted">
          Reconnect to plan your first week. Your weeks will show here.
        </p>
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
      <div className="week-grid">{cards}</div>
    </>
  );
}
