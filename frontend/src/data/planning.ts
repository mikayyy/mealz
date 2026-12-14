import type { DayName, GroceryItem, Meal } from "../../../types";
import { json, ApiError, readWeek } from "./api";
import { parseMeal, parsePlan, record, text } from "./validation";
import { sampleMeals, type SavedWeek } from "./demo";
import { shopping, weeks } from "../domain/legacy";

// Stage 3: plan a week (days → ideas → recipes → save) through the same API
// routes and save contract the current app uses.

export const DAYS: DayName[] = [...weeks.DAY_ORDER];
export interface Idea {
  id: string;
  title: string;
  description: string;
  emoji: string;
  total_minutes: number;
  protein: string;
  tags: string[];
}
export interface Profile {
  adults: number;
  children: number;
  householdSize: number;
  dietTags: string[];
  equipment: string[];
  neverUse?: string[];
  avoid?: string[];
  stores?: string[];
}
/** A finished set of recipes waiting to be saved; never regenerated on retry. */
export interface BuiltWeek {
  meals: Meal[];
  expectedRevision: number;
  requestKey: string;
}
export interface PlanDraft {
  weekStart: string;
  days: DayName[];
  useUp: string;
  notes: string;
  ideas: Idea[];
  selected: string[];
  built: BuiltWeek | null;
}
export interface SaveRequest {
  weekStart: string;
  profile: Profile;
  days: DayName[];
  useUp: string;
  notes: string;
  built: BuiltWeek;
}
export interface Planner {
  profile(): Promise<Profile | null>;
  /** Save the household profile; returns what the server stored. */
  saveProfile(profile: Profile): Promise<Profile>;
  /** Ideas prepared ahead by the Friday job, or [] when none are ready. */
  prepared(weekStart: string): Promise<Idea[]>;
  ideas(request: IdeaRequest, signal: AbortSignal): Promise<Idea[]>;
  recipes(request: RecipeRequest, signal: AbortSignal): Promise<Meal[]>;
  save(request: SaveRequest): Promise<SavedWeek>;
  /** The saved week's current revision, used before replacing it. */
  revision(weekStart: string): Promise<number>;
  /** The household's latest copy of a saved week. */
  week(weekStart: string): Promise<SavedWeek | null>;
  /** Two complete alternative recipes for one dinner. */
  swap(request: SwapRequest, signal: AbortSignal): Promise<Meal[]>;
  /** Mark a saved dinner "make again"; returns the meal's new tags. */
  feedback(
    week: SavedWeek,
    mealId: string,
    makeAgain: boolean,
  ): Promise<string[]>;
}
export interface SwapRequest {
  profile: Profile;
  meal: Meal;
  others: Meal[];
  useUp: string;
  notes: string;
}
export const MAKE_AGAIN = "Make again";
export const isMakeAgain = (meal: Meal) => meal.tags.includes(MAKE_AGAIN);
export function withMakeAgain(tags: string[], on: boolean) {
  const rest = tags.filter((tag) => tag !== MAKE_AGAIN);
  return on ? [...rest, MAKE_AGAIN] : rest;
}
/** The week with one dinner replaced, keeping its day. */
export function replaceMeal(
  week: SavedWeek,
  mealId: string,
  replacement: Meal,
) {
  const old = week.meals.find((m) => m.id === mealId);
  if (!old) return null;
  return week.meals.map((m) =>
    m.id === mealId ? { ...replacement, day: old.day } : m,
  );
}
export interface IdeaRequest {
  profile: Profile;
  days: DayName[];
  count: number;
  useUp: string;
  notes: string;
  previous: string[];
}
export interface RecipeRequest {
  profile: Profile;
  days: DayName[];
  ideas: Idea[];
  useUp: string;
  notes: string;
}

/** The week the planner offers: this week Monday–Thursday, next week from Friday. */
export function planningWeekStart(date = new Date()) {
  const day = date.getDay();
  return day === 0 || day >= 5
    ? weeks.nextWeekStart(date)
    : weeks.currentWeekStart(date);
}
export const ideaCount = (days: number) => weeks.ideaCountForDays(days);
export const sortDays = (days: DayName[]) => weeks.sortDays(days);
export function emptyDraft(weekStart: string, days: DayName[] = []): PlanDraft {
  return {
    weekStart,
    days: sortDays(days),
    useUp: "",
    notes: "",
    ideas: [],
    selected: [],
    built: null,
  };
}

const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((x) => typeof x === "string") : [];
const count = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : fallback;
export function parseIdea(value: unknown, index = 0): Idea {
  const v = record(value);
  return {
    id: typeof v.id === "string" && v.id ? v.id : `idea-${index + 1}`,
    title: text(v.title),
    description: typeof v.description === "string" ? v.description : "",
    emoji: typeof v.emoji === "string" ? v.emoji : "",
    total_minutes: count(v.total_minutes, 30) || 30,
    protein: typeof v.protein === "string" ? v.protein : "",
    tags: strings(v.tags).slice(0, 3),
  };
}
export function parseProfile(value: unknown): Profile | null {
  if (value == null) return null;
  const v = record(value);
  const adults = count(v.adults),
    children = count(v.children);
  const profile: Profile = {
    adults,
    children,
    householdSize: Math.max(1, adults + children),
    dietTags: strings(v.dietTags),
    equipment: strings(v.equipment),
  };
  // Rules are sent only when loaded, so the server keeps what it stores.
  for (const key of ["neverUse", "avoid", "stores"] as const)
    if (Array.isArray(v[key])) profile[key] = strings(v[key]);
  return profile;
}
export function profilePayload(profile: Profile) {
  const { adults, children, householdSize, equipment } = profile;
  return {
    householdSize,
    adults,
    children,
    dietTags: profile.dietTags.filter((x) => x !== "No Dietary Restrictions"),
    equipment,
    ...(profile.neverUse ? { neverUse: profile.neverUse } : {}),
    ...(profile.avoid ? { avoid: profile.avoid } : {}),
    ...(profile.stores ? { stores: profile.stores } : {}),
  };
}
const concept = (idea: Idea) => ({
  id: idea.id,
  title: idea.title,
  description: idea.description,
  emoji: idea.emoji,
  total_minutes: idea.total_minutes,
});
/** Same wording as the current app, so errors read the same in both. */
export function friendlyError(cause: unknown) {
  const m = cause instanceof Error ? cause.message : String(cause ?? "");
  if (cause instanceof DOMException && cause.name === "TimeoutError")
    return "This took too long. Your choices are still here, so you can try again.";
  if (/gateway timeout|504|failed to fetch|networkerror|load failed/i.test(m))
    return "A connection timed out. Your choices are still here, so you can try again safely.";
  return m || "Something interrupted the request. Please try again.";
}
export const isConflict = (cause: unknown) =>
  cause instanceof ApiError && cause.code === "WEEK_CONFLICT";

// One AI call can take up to 50 s on the server; leave room for the network.
const GENERATION_MS = 58000;

export function livePlanner(
  token: () => Promise<string>,
  householdId: string,
): Planner {
  const post = async (
    path: string,
    body: unknown,
    signal?: AbortSignal,
    timeout = 12000,
  ) =>
    json(
      path,
      await token(),
      {
        method: "POST",
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      },
      timeout,
    );
  return {
    async profile() {
      return parseProfile(
        record(await json("/api/profile", await token())).profile,
      );
    },
    async saveProfile(profile) {
      const saved = parseProfile(
        record(await post("/api/profile", profilePayload(profile))).profile,
      );
      if (!saved) throw new Error("Mealz could not save your profile.");
      return saved;
    },
    async prepared(weekStart) {
      try {
        const v = record(
          await json(
            `/api/pregenerated-ideas?week_start=${encodeURIComponent(weekStart)}`,
            await token(),
          ),
        );
        if (v.weekStart !== weekStart || !Array.isArray(v.ideas)) return [];
        return v.ideas.map(parseIdea);
      } catch {
        return []; // Prepared ideas are a shortcut, never a requirement.
      }
    },
    async ideas(request, signal) {
      const v = record(
        await post(
          "/api/generate-ideas",
          {
            days: request.days,
            ideaCount: request.count,
            ...profilePayload(request.profile),
            useUp: request.useUp,
            notes: request.notes,
            ...(request.previous.length
              ? { previousIdeas: request.previous }
              : {}),
          },
          signal,
          GENERATION_MS,
        ),
      );
      const ideas = Array.isArray(v.ideas) ? v.ideas.map(parseIdea) : [];
      if (ideas.length < request.count)
        throw new Error("The ideas came back incomplete. Please try again.");
      return ideas.slice(0, request.count);
    },
    async recipes(request, signal) {
      const v = record(
        await post(
          "/api/expand-meals",
          {
            days: request.days,
            selectedIdeas: request.ideas.map(concept),
            ...profilePayload(request.profile),
            useUp: request.useUp.trim(),
            notes: request.notes.trim(),
          },
          signal,
          GENERATION_MS,
        ),
      );
      const meals = Array.isArray(v.meals) ? v.meals.map(parseMeal) : [];
      if (meals.length !== request.days.length)
        throw new Error(
          "The recipes came back incomplete. Your saved week is unchanged. Please try again.",
        );
      return meals;
    },
    async save(request) {
      const result = parsePlan(
        await post(
          "/api/plan",
          {
            weekStart: request.weekStart,
            householdSize: request.profile.householdSize,
            days: request.days,
            equipment: request.profile.equipment,
            useUp: request.useUp.trim(),
            notes: request.notes.trim(),
            meals: request.built.meals,
            expectedRevision: request.built.expectedRevision,
            requestKey: request.built.requestKey,
          },
          undefined,
          30000,
        ),
      );
      if (
        !result.plan ||
        result.plan.household_id !== householdId ||
        result.plan.week_start !== request.weekStart
      )
        throw new Error("The saved week came back for a different household.");
      return {
        id: result.plan.id,
        weekStart: request.weekStart,
        householdSize: result.plan.household_size,
        revision: result.plan.revision,
        useUp: request.useUp.trim(),
        notes: request.notes.trim(),
        meals: sortMeals(result.meals),
        groceries: result.groceryItems,
      };
    },
    async revision(weekStart) {
      const result = parsePlan(
        await json(
          `/api/plan?week_start=${encodeURIComponent(weekStart)}`,
          await token(),
        ),
      );
      return result.plan?.week_start === weekStart ? result.plan.revision : 0;
    },
    async week(weekStart) {
      return readWeek(await token(), weekStart, householdId);
    },
    async swap(request, signal) {
      const v = record(
        await post(
          "/api/swap-meal",
          {
            meal: request.meal,
            otherMeals: request.others.map((m) => ({
              title: m.title,
              day: m.day,
            })),
            ...profilePayload(request.profile),
            useUp: request.useUp,
            notes: request.notes,
          },
          signal,
          GENERATION_MS,
        ),
      );
      const meals = Array.isArray(v.alternatives)
        ? v.alternatives.map(parseMeal)
        : [];
      if (meals.length !== 2)
        throw new Error(
          "The alternatives came back incomplete. Please try again.",
        );
      return meals;
    },
    async feedback(week, mealId, makeAgain) {
      const v = record(
        await post("/api/feedback", {
          planId: week.id,
          mealId,
          makeAgain,
          // Item-level since v0.23.2: the server needs a positive revision but
          // does not compare it.
          expectedRevision: week.revision ?? 1,
        }),
      );
      return Array.isArray(v.tags) ? strings(v.tags) : [];
    },
  };
}

export function sortMeals(meals: Meal[]) {
  return [...meals].sort(
    (a, b) => DAYS.indexOf(a.day as DayName) - DAYS.indexOf(b.day as DayName),
  );
}

// Sample mode: a believable planner that never leaves the device.
const SAMPLE_IDEAS: Array<[string, string, string]> = [
  [
    "Sheet-pan chicken fajitas",
    "Peppers, onions, and chicken with warm tortillas.",
    "chicken",
  ],
  [
    "Miso-glazed salmon rice bowls",
    "Sticky salmon, rice, cucumber, and edamame.",
    "fish",
  ],
  [
    "Turkey meatballs with couscous",
    "Little meatballs, roasted carrots, and fluffy couscous.",
    "turkey",
  ],
  [
    "Black bean sweet potato tacos",
    "Smoky beans and roasted sweet potato, build your own.",
    "beans",
  ],
  ["Shrimp fried rice", "Quick wok rice with peas, egg, and shrimp.", "shrimp"],
  ["Lemon chicken orzo", "One-pot orzo with spinach and lemon.", "chicken"],
  ["Red lentil coconut curry", "Mild, creamy, and good over rice.", "lentils"],
  [
    "Baked tofu noodle bowls",
    "Crispy tofu, noodles, and crunchy vegetables.",
    "tofu",
  ],
  [
    "Veggie frittata and toast",
    "Eggs, greens, and cheese from one skillet.",
    "eggs",
  ],
  [
    "Pesto pasta with white beans",
    "Bright pesto, beans, and cherry tomatoes.",
    "beans",
  ],
  [
    "Chicken shawarma pitas",
    "Spiced chicken, cucumber, and yogurt sauce.",
    "chicken",
  ],
  ["Fish tacos with slaw", "Crispy fish, lime slaw, and avocado.", "fish"],
];
let sampleProfile: Profile = {
  adults: 2,
  children: 3,
  householdSize: 5,
  dietTags: [],
  equipment: [],
  neverUse: [],
  avoid: [],
  stores: [],
};
export function samplePlanner(): Planner {
  let round = 0;
  const wait = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 250);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      });
    });
  return {
    async profile() {
      return structuredClone(sampleProfile);
    },
    async saveProfile(profile) {
      sampleProfile = {
        ...structuredClone(profile),
        householdSize: Math.max(1, profile.adults + profile.children),
      };
      return structuredClone(sampleProfile);
    },
    async prepared() {
      return [];
    },
    async ideas(request, signal) {
      await wait(signal);
      const offset = (round++ * request.count) % SAMPLE_IDEAS.length;
      return Array.from({ length: request.count }, (_, i) => {
        const [title, description, protein] =
          SAMPLE_IDEAS[(offset + i) % SAMPLE_IDEAS.length]!;
        return {
          id: `sample-${(offset + i) % SAMPLE_IDEAS.length}`,
          title,
          description,
          emoji: "",
          total_minutes: 30,
          protein,
          tags: [],
        };
      });
    },
    async recipes(request, signal) {
      await wait(signal);
      const templates = sampleMeals();
      return request.ideas.map((idea, i) => ({
        ...templates[i % templates.length]!,
        id: `${request.days[i]!.toLowerCase()}-${idea.id}`,
        day: request.days[i]!,
        title: idea.title,
        description: idea.description,
        servings: request.profile.householdSize,
        tags: [],
      }));
    },
    async save(request) {
      const id = `demo-${request.weekStart}`;
      const meals = sortMeals(request.built.meals);
      const groceries: GroceryItem[] = shopping
        .consolidateGroceries(meals)
        .map((item, index) => ({
          ...item,
          id: `${id}-item-${index}`,
          weekly_plan_id: id,
          checked: false,
          needed_this_week: false,
          source: "generated",
          user_modified: false,
          deleted: false,
          created_at: "",
          updated_at: "",
        }));
      return {
        id,
        weekStart: request.weekStart,
        householdSize: request.profile.householdSize,
        useUp: request.useUp,
        notes: request.notes,
        meals,
        groceries,
      };
    },
    async revision() {
      return 0;
    },
    async week() {
      return null;
    },
    async swap(request, signal) {
      await wait(signal);
      const templates = sampleMeals();
      const taken = new Set([
        request.meal.title,
        ...request.others.map((m) => m.title),
      ]);
      const pool = SAMPLE_IDEAS.filter(([title]) => !taken.has(title));
      const start = (round++ * 2) % pool.length;
      const two = [pool[start]!, pool[(start + 1) % pool.length]!];
      return two.map(([title, description], i) => ({
        ...templates[(i + 1) % templates.length]!,
        id: `swap-${crypto.randomUUID()}`,
        day: request.meal.day,
        title,
        description,
        servings: request.profile.householdSize,
        tags: [],
      }));
    },
    async feedback(week, mealId, makeAgain) {
      const meal = week.meals.find((m) => m.id === mealId);
      return withMakeAgain(meal?.tags ?? [], makeAgain);
    },
  };
}

// The draft survives a reload or a trip to another screen. Its key sits under
// the account's private prefix, so signing out removes it.
export function draftKey(scope: {
  environment: string;
  userId: string;
  householdId: string;
}) {
  return `mealz:react:v1:${JSON.stringify([scope.environment, scope.userId, scope.householdId, "plan"])}`;
}
export function readDraft(storage: Storage, key: string, weekStart: string) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const v = record(JSON.parse(raw));
    if (v.weekStart !== weekStart) return null;
    const days = strings(v.days).filter((d): d is DayName =>
      DAYS.includes(d as DayName),
    );
    const ideas = Array.isArray(v.ideas) ? v.ideas.map(parseIdea) : [];
    const ids = new Set(ideas.map((i) => i.id));
    let built: BuiltWeek | null = null;
    if (v.built != null) {
      const b = record(v.built);
      if (
        Array.isArray(b.meals) &&
        typeof b.expectedRevision === "number" &&
        typeof b.requestKey === "string"
      )
        built = {
          meals: b.meals.map(parseMeal),
          expectedRevision: b.expectedRevision,
          requestKey: b.requestKey,
        };
    }
    return {
      weekStart,
      days: sortDays(days),
      useUp: typeof v.useUp === "string" ? v.useUp : "",
      notes: typeof v.notes === "string" ? v.notes : "",
      ideas,
      selected: strings(v.selected).filter((id) => ids.has(id)),
      built,
    } satisfies PlanDraft;
  } catch {
    return null;
  }
}
export function writeDraft(
  storage: Storage,
  key: string,
  draft: PlanDraft | null,
) {
  try {
    if (draft) storage.setItem(key, JSON.stringify(draft));
    else storage.removeItem(key);
  } catch {
    /* The draft is a convenience; the screen still works without storage. */
  }
}

// Same choices as the current app's profile screen.
export const DIET_GROUPS: Array<[string, string[]]> = [
  [
    "Dietary style",
    ["Vegetarian", "Vegan", "Pescatarian", "Mediterranean", "Plant-Forward"],
  ],
  [
    "Nutrition goals",
    [
      "Keto",
      "Low Carb",
      "High Protein",
      "Whole30",
      "Low Sodium",
      "Low Added Sugar",
    ],
  ],
  ["Dietary needs", ["Gluten-Free", "Dairy-Free", "Nut-Free"]],
  ["General", ["No Dietary Restrictions"]],
];
export const NO_RESTRICTIONS = "No Dietary Restrictions";
export const EQUIPMENT = [
  "Oven",
  "Stovetop",
  "Broiler",
  "Microwave",
  "Toaster",
  "Toaster Oven",
  "Air Fryer",
  "Pressure Cooker / Instant Pot",
  "Slow Cooker",
  "Griddle",
  "Grill",
  "Cast-Iron Skillet",
  "Wok",
  "Food Processor",
  "Blender",
  "Stand Mixer",
  "Rice Cooker",
  "Sous Vide",
  "Dutch Oven",
];
/** "No Dietary Restrictions" excludes every other choice, as in the current app. */
export function toggleDiet(tags: string[], tag: string) {
  if (tag === NO_RESTRICTIONS)
    return tags.includes(tag) ? [] : [NO_RESTRICTIONS];
  const rest = tags.filter((t) => t !== NO_RESTRICTIONS);
  return rest.includes(tag) ? rest.filter((t) => t !== tag) : [...rest, tag];
}
/** Comma or line separated, trimmed, de-duplicated, at most `max` entries of 60 characters. */
export function parseRules(text: string, max = 20) {
  const seen = new Set<string>(),
    out: string[] = [];
  for (const raw of text.split(/[,\n]/)) {
    const item = raw.replace(/\s+/g, " ").trim().slice(0, 60),
      key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
    if (out.length >= max) break;
  }
  return out;
}
