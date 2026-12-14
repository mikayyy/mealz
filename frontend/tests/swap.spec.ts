import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Stage 3: swap a dinner and mark "make again" in the React app.

test("sample mode swaps a dinner and marks make again on the device", async ({
  page,
}) => {
  const api: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      api.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "See meals" }).first().click();
  const star = page.getByRole("button", {
    name: "Make Lemon chicken pita bowls again",
  });
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  const firstCard = page.locator(".meal-card").first();
  await firstCard.getByRole("link", { name: "Swap" }).click();
  await expect(
    page.getByRole("heading", { name: "Swap Monday" }),
  ).toBeVisible();
  const choose = page.getByRole("button", { name: /^Choose / });
  await expect(choose).toHaveCount(2);
  const title = (await page.locator(".swap-choice h3").first().textContent())!;
  await choose.first().click();
  await expect(page.locator(".meal-card").first()).toContainText(title);
  await expect(page.locator(".meal-card").first()).toContainText("Monday");
  await expect(page.getByText("Lemon chicken pita bowls")).toHaveCount(0);
  expect(api).toEqual([]);
  expect(errors).toEqual([]);
});

const recipe = (
  id: string,
  day: string,
  title: string,
  tags: string[] = [],
) => ({
  id,
  day,
  title,
  description: "A mocked dinner.",
  emoji: "",
  servings: 4,
  total_minutes: 25,
  difficulty: "Easy",
  tags,
  kid_note: null,
  ingredients: [
    {
      name: "lemon",
      quantity: 1,
      unit: "whole",
      category: "Produce",
      optional: false,
    },
  ],
  steps: ["Cook it."],
});
const plan = (week: string, revision: number) => ({
  id: "plan-a",
  week_start: week,
  household_id: "household-a",
  household_size: 4,
  cooking_days: ["Monday", "Wednesday"],
  equipment: [],
  use_up: "lemons",
  notes: "quick please",
  status: "active",
  created_at: "2026-10-01",
  updated_at: "2026-10-01",
  revision,
});

test("connected swap keeps the other dinners, merges onto a newer week, and make again saves", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const swaps: Array<Record<string, unknown>> = [];
  const saves: Array<Record<string, unknown>> = [];
  const feedback: Array<Record<string, unknown>> = [];
  let current = "";
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const body = () => request.postDataJSON() as Record<string, unknown>;
    switch (url.pathname) {
      case "/api/auth-config":
        return route.fulfill({
          json: {
            enabled: true,
            supabaseUrl: "https://mealz-test.supabase.co",
            publishableKey: "public-test-key",
          },
        });
      case "/api/household":
        return route.fulfill({
          json: {
            linked: true,
            household: { id: "household-a", name: "Swap household" },
            role: "owner",
            needsProfile: false,
          },
        });
      case "/api/weeks":
        current = url.searchParams.get("current_start")!;
        return route.fulfill({
          json: {
            current: {
              id: "plan-a",
              weekStart: current,
              householdSize: 4,
              cookingDays: ["Monday", "Wednesday"],
              useUp: "lemons",
              notes: "quick please",
              mealCount: 2,
              meals: [],
              createdAt: "2026-10-01",
              updatedAt: "2026-10-01",
            },
            next: null,
            past: [],
          },
        });
      case "/api/profile":
        return route.fulfill({
          json: {
            profile: {
              adults: 2,
              children: 2,
              dietTags: [],
              equipment: ["Air fryer"],
              neverUse: ["pork"],
            },
          },
        });
      case "/api/swap-meal":
        swaps.push(body());
        return route.fulfill({
          json: {
            alternatives: [
              recipe("swap-1", "Monday", "Shrimp tacos"),
              recipe("swap-2", "Monday", "Lentil soup"),
            ],
          },
        });
      case "/api/feedback": {
        const b = body();
        feedback.push(b);
        return route.fulfill({
          json: {
            ok: true,
            makeAgain: b.makeAgain,
            tags: b.makeAgain ? ["Quick", "Make again"] : ["Quick"],
            revision: 5,
          },
        });
      }
      case "/api/plan": {
        if (request.method() === "GET")
          // First read: the week as loaded. Later reads (after a conflict):
          // someone else changed Wednesday meanwhile.
          return route.fulfill({
            json: {
              plan: plan(current, saves.length ? 9 : 4),
              meals: [
                recipe("mon", "Monday", "Chicken bowls", ["Quick"]),
                recipe(
                  "wed",
                  "Wednesday",
                  saves.length ? "Their new Wednesday" : "Fish cakes",
                ),
              ],
              groceryItems: [],
            },
          });
        const b = body();
        saves.push(b);
        if (saves.length === 1)
          return route.fulfill({
            status: 409,
            json: { error: "This week changed.", code: "WEEK_CONFLICT" },
          });
        return route.fulfill({
          json: {
            planId: "plan-a",
            revision: 10,
            plan: plan(current, 10),
            meals: b.meals,
            groceryItems: [],
          },
        });
      }
    }
    return route.fulfill({ status: 404, json: { error: "Unknown route" } });
  });
  await signIn(page);
  await expect(page.getByText("Swap household · preview")).toBeVisible();
  await page.getByRole("link", { name: "See meals" }).first().click();
  // Make again goes to the household and shows the server's tags.
  const star = page.getByRole("button", { name: "Make Chicken bowls again" });
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");
  await expect(star).toBeEnabled();
  expect(feedback[0]).toMatchObject({
    planId: "plan-a",
    mealId: "mon",
    makeAgain: true,
    expectedRevision: 4,
  });
  // Swap Monday.
  await page
    .locator(".meal-card")
    .first()
    .getByRole("link", { name: "Swap" })
    .click();
  await expect(
    page.getByRole("button", { name: "Choose Shrimp tacos" }),
  ).toBeVisible();
  expect(swaps[0]).toMatchObject({
    otherMeals: [{ title: "Fish cakes", day: "Wednesday" }],
    householdSize: 4,
    equipment: ["Air fryer"],
    neverUse: ["pork"],
    useUp: "lemons",
    notes: "quick please",
  });
  expect((swaps[0]!.meal as { title: string }).title).toBe("Chicken bowls");
  await page.getByRole("button", { name: "Choose Shrimp tacos" }).click();
  await expect(
    page.getByRole("heading", { name: "Shrimp tacos" }),
  ).toBeVisible();
  // First save: the loaded week with Monday swapped, at the loaded revision.
  expect(saves[0]).toMatchObject({
    expectedRevision: 4,
    days: ["Monday", "Wednesday"],
    useUp: "lemons",
    notes: "quick please",
    equipment: ["Air fryer"],
  });
  expect(
    (saves[0]!.meals as Array<{ title: string }>).map((m) => m.title),
  ).toEqual(["Shrimp tacos", "Fish cakes"]);
  // After the conflict: Monday swapped on the household's newer copy.
  expect(saves[1]).toMatchObject({ expectedRevision: 9 });
  expect(
    (saves[1]!.meals as Array<{ title: string; day: string }>).map(
      (m) => `${m.day}:${m.title}`,
    ),
  ).toEqual(["Monday:Shrimp tacos", "Wednesday:Their new Wednesday"]);
  expect(saves[1]!.requestKey).not.toBe(saves[0]!.requestKey);
  await expect(
    page.getByRole("heading", { name: "Their new Wednesday" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
