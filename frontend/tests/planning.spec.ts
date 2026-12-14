import { expect, test, type Page } from "@playwright/test";

// Stage 3: plan a week (days → ideas → recipes → save) in the React app.

test("sample mode plans a week on the device without calling the API", async ({
  page,
}) => {
  const errors: string[] = [];
  const api: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      api.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: /Plan this week again/ }).click();
  await expect(page.getByRole("heading", { name: /^Plan / })).toBeVisible();
  for (const day of [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ])
    if (
      (await page
        .getByRole("button", { name: day })
        .getAttribute("aria-pressed")) === "true"
    )
      await page.getByRole("button", { name: day }).click();
  await page.getByRole("button", { name: "Monday" }).click();
  await page.getByRole("button", { name: "Wednesday" }).click();
  await page.getByRole("button", { name: "Find 6 meal ideas" }).click();
  await expect(
    page.getByRole("heading", { name: "Pick 2 dinners" }),
  ).toBeVisible();
  const ideas = page.locator(".idea-card");
  await expect(ideas).toHaveCount(6);
  const first = (await ideas.nth(0).locator(".idea-title").textContent())!;
  const second = (await ideas.nth(2).locator(".idea-title").textContent())!;
  await ideas.nth(0).click();
  await expect(ideas.nth(0)).toHaveAttribute("aria-pressed", "true");
  await ideas.nth(2).click();
  // A third pick is not possible once every day has a dinner.
  await expect(ideas.nth(1)).toBeDisabled();
  await expect(page.getByText("2 of 2 picked")).toBeVisible();
  await page.getByRole("button", { name: "Build my week" }).click();
  await expect(page.getByRole("heading", { name: first })).toBeVisible();
  await expect(page.getByRole("heading", { name: second })).toBeVisible();
  await expect(page.locator(".meal-card")).toHaveCount(2);
  await page.getByRole("link", { name: "Groceries", exact: true }).click();
  await expect(page.getByRole("checkbox").first()).toBeVisible();
  expect(api).toEqual([]);
  expect(errors).toEqual([]);
});

const user = {
  id: "user-a",
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.invalid",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2026-10-01T00:00:00Z",
};
const recipe = (day: string, title: string) => ({
  id: `${day.toLowerCase()}-${title}`,
  day,
  title,
  description: "Built by the mocked recipe engine.",
  emoji: "",
  servings: 4,
  total_minutes: 25,
  difficulty: "Easy",
  tags: [],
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
async function signIn(page: Page) {
  await page.route(
    "https://mealz-test.supabase.co/auth/v1/**",
    async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/user")) return route.fulfill({ json: user });
      if (path.endsWith("/logout")) return route.fulfill({ status: 204 });
      const payload = Buffer.from(
        JSON.stringify({
          sub: user.id,
          exp: Math.floor(Date.now() / 1000) + 3600,
          aud: "authenticated",
          role: "authenticated",
          iat: Math.floor(Date.now() / 1000),
        }),
      ).toString("base64url");
      return route.fulfill({
        json: {
          access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.test`,
          refresh_token: "fake-refresh-for-test",
          token_type: "bearer",
          expires_in: 3600,
          user,
        },
      });
    },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Open my household" }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("connected planning sends the profile, retries a save without new recipes, and replaces only when asked", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const ideaBodies: Array<Record<string, unknown>> = [];
  const recipeBodies: Array<Record<string, unknown>> = [];
  const saves: Array<Record<string, unknown>> = [];
  let target = "";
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
            household: { id: "household-a", name: "Planning household" },
            role: "owner",
            needsProfile: false,
          },
        });
      case "/api/weeks":
        return route.fulfill({ json: { current: null, next: null, past: [] } });
      case "/api/profile":
        return route.fulfill({
          json: {
            profile: {
              adults: 2,
              children: 2,
              householdSize: 4,
              dietTags: ["No Dietary Restrictions"],
              equipment: ["Instant Pot"],
              neverUse: ["beef", "pork"],
              avoid: ["mushrooms"],
              stores: ["Wegmans"],
            },
          },
        });
      case "/api/pregenerated-ideas":
        return route.fulfill({
          json: { weekStart: url.searchParams.get("week_start"), ideas: [] },
        });
      case "/api/generate-ideas": {
        const b = body();
        ideaBodies.push(b);
        const round = ideaBodies.length;
        return route.fulfill({
          json: {
            ideas: Array.from({ length: Number(b.ideaCount) }, (_, i) => ({
              id: `r${round}-idea-${i}`,
              title: `Round ${round} dinner ${i + 1}`,
              emoji: "",
              description: "A mocked idea.",
              total_minutes: 30,
              protein: "chicken",
              tags: [],
            })),
          },
        });
      }
      case "/api/expand-meals": {
        const b = body();
        recipeBodies.push(b);
        const ideas = b.selectedIdeas as Array<{ title: string }>;
        const days = b.days as string[];
        return route.fulfill({
          json: { meals: days.map((day, i) => recipe(day, ideas[i]!.title)) },
        });
      }
      case "/api/plan": {
        if (request.method() === "GET")
          return route.fulfill({
            json: {
              plan: {
                id: "plan-other",
                week_start: target,
                household_id: "household-a",
                household_size: 4,
                cooking_days: ["Monday"],
                equipment: [],
                use_up: null,
                notes: null,
                status: "active",
                created_at: "2026-10-01",
                updated_at: "2026-10-01",
                revision: 7,
              },
              meals: [recipe("Monday", "Their dinner")],
              groceryItems: [],
            },
          });
        const b = body();
        saves.push(b);
        if (saves.length === 1)
          return route.fulfill({
            status: 504,
            body: "<html>Gateway Timeout</html>",
          });
        if (saves.length === 2)
          return route.fulfill({
            status: 409,
            json: { error: "This week changed.", code: "WEEK_CONFLICT" },
          });
        return route.fulfill({
          json: {
            planId: "plan-new",
            revision: 8,
            replayed: false,
            plan: {
              id: "plan-new",
              week_start: b.weekStart,
              household_id: "household-a",
              household_size: 4,
              cooking_days: b.days,
              equipment: [],
              use_up: null,
              notes: null,
              status: "active",
              created_at: "2026-10-01",
              updated_at: "2026-10-01",
              revision: 8,
            },
            meals: b.meals,
            groceryItems: [
              {
                id: "g-1",
                weekly_plan_id: "plan-new",
                name: "lemon",
                quantity: 2,
                unit: "whole",
                category: "Produce",
                checked: false,
                needed_this_week: false,
                source: "generated",
                source_key: "lemon::count",
                user_modified: false,
                deleted: false,
                created_at: "2026-10-01",
                updated_at: "2026-10-01",
              },
            ],
          },
        });
      }
    }
    return route.fulfill({ status: 404, json: { error: "Unknown route" } });
  });
  await signIn(page);
  await expect(page.getByText("Planning household · preview")).toBeVisible();
  const plan = page.getByRole("link", { name: /^Plan (this|next) week$/ });
  target = (await plan.getAttribute("href"))!.split("/").pop()!;
  await plan.click();
  await expect(
    page.getByText(/2 adults · 2 children · never beef, pork/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tuesday" }).click();
  await page.getByRole("button", { name: "Thursday" }).click();
  await page.getByLabel("Any ingredients to use up?").fill("lemons");
  await page.getByRole("button", { name: "Find 6 meal ideas" }).click();
  await expect(
    page.getByRole("heading", { name: "Pick 2 dinners" }),
  ).toBeVisible();
  expect(ideaBodies[0]).toMatchObject({
    days: ["Tuesday", "Thursday"],
    ideaCount: 6,
    householdSize: 4,
    adults: 2,
    children: 2,
    dietTags: [],
    equipment: ["Instant Pot"],
    neverUse: ["beef", "pork"],
    avoid: ["mushrooms"],
    stores: ["Wegmans"],
    useUp: "lemons",
  });
  // Different ideas name the ones already shown.
  await page.getByRole("button", { name: "Show 6 different ideas" }).click();
  await expect(page.getByText("Round 2 dinner 1")).toBeVisible();
  expect((ideaBodies[1]!.previousIdeas as string[]).length).toBe(6);
  // Picks map to days in the order they're made.
  await page.getByRole("button", { name: /Round 2 dinner 3/ }).click();
  await page.getByRole("button", { name: /Round 2 dinner 1/ }).click();
  await page.getByRole("button", { name: "Build my week" }).click();
  // The first save times out at the gateway; the recipes are kept.
  await expect(
    page.getByRole("heading", { name: "Your recipes are ready" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("timed out");
  expect(recipeBodies).toHaveLength(1);
  expect(recipeBodies[0]).toMatchObject({ days: ["Tuesday", "Thursday"] });
  expect(
    (recipeBodies[0]!.selectedIdeas as Array<{ title: string }>).map(
      (x) => x.title,
    ),
  ).toEqual(["Round 2 dinner 3", "Round 2 dinner 1"]);
  // Reloading keeps the unsaved recipes on this device.
  await page.reload();
  await page
    .getByRole("button", { name: "Open remembered or downloaded household" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your recipes are ready" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save my week" }).click();
  // Someone else saved meanwhile: nothing is overwritten until asked.
  await expect(page.getByRole("alert")).toContainText(
    "while you were planning",
  );
  expect(saves[1]!.requestKey).toBe(saves[0]!.requestKey);
  expect(saves[0]!.expectedRevision).toBe(0);
  expect(recipeBodies).toHaveLength(1);
  await page
    .getByRole("button", { name: "Replace it with my dinners" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Round 2 dinner 3" }),
  ).toBeVisible();
  expect(saves).toHaveLength(3);
  expect(saves[2]!.expectedRevision).toBe(7);
  expect(saves[2]!.requestKey).not.toBe(saves[0]!.requestKey);
  expect(saves[2]).toMatchObject({
    weekStart: target,
    householdSize: 4,
    days: ["Tuesday", "Thursday"],
    useUp: "lemons",
  });
  await page.getByRole("link", { name: "Groceries", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "2 whole lemon", exact: true }),
  ).toBeVisible();
  // The new week is on the home screen and the plan card is gone.
  await page.getByRole("link", { name: "mealz — your weeks" }).click();
  await expect(
    page.getByRole("link", { name: /^Plan (this|next) week$/ }),
  ).toHaveCount(0);
  await expect(page.getByText("Round 2 dinner 1")).toBeVisible();
  expect(errors).toEqual([]);
});
