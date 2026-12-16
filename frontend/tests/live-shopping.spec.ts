import { expect, test } from "@playwright/test";

// D9 (2026-12-09): connected check-offs go to the item-level API, offline taps
// wait on the phone, and the latest tap wins when the phone reconnects.
const user = {
  id: "user-a",
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.invalid",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2026-10-01T00:00:00Z",
};
const meal = {
  id: "meal-a",
  day: "Monday",
  title: "Test-household dinner",
  description: "Saved through the existing API contract.",
  emoji: "",
  servings: 5,
  total_minutes: 20,
  difficulty: "Easy",
  tags: [],
  kid_note: null,
  ingredients: [],
  steps: ["Cook."],
};

test("check-offs sync to the household, queue offline, and the latest tap wins", async ({
  page,
  context,
}) => {
  const server = {
    id: "grocery-a",
    weekly_plan_id: "plan-a",
    name: "cucumber",
    quantity: 1,
    unit: "whole",
    category: "Produce",
    checked: false,
    needed_this_week: false,
    source: "generated",
    source_key: "cucumber::count",
    user_modified: false,
    deleted: false,
    created_at: "2026-10-01",
    updated_at: "v1",
  };
  const lime = {
    ...server,
    id: "grocery-b",
    name: "lime",
    source_key: "lime::count",
  };
  const items: Record<string, typeof server> = {
    [server.id]: server,
    [lime.id]: lime,
  };
  let slow = false;
  const patches: Array<Record<string, unknown>> = [];
  let current = "";
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname === "/api/auth-config")
      return route.fulfill({
        json: {
          enabled: true,
          supabaseUrl: "https://mealz-test.supabase.co",
          publishableKey: "public-test-key",
        },
      });
    if (url.pathname === "/api/household")
      return route.fulfill({
        json: {
          linked: true,
          household: { id: "household-a", name: "Test household" },
          role: "member",
        },
      });
    if (url.pathname === "/api/weeks") {
      current = url.searchParams.get("current_start")!;
      return route.fulfill({
        json: {
          current: {
            id: "plan-a",
            weekStart: current,
            householdSize: 5,
            cookingDays: ["Monday"],
            useUp: "",
            notes: "",
            mealCount: 1,
            meals: [meal],
            createdAt: "2026-10-01",
            updatedAt: "2026-10-01",
          },
          next: null,
          past: [],
        },
      });
    }
    if (url.pathname === "/api/plan" && request.method() === "PATCH") {
      const body = request.postDataJSON() as Record<string, unknown>;
      patches.push(body);
      const target = items[body.itemId as string]!;
      if (slow) await new Promise((done) => setTimeout(done, 400));
      target.checked = body.checked as boolean;
      target.updated_at = `v${patches.length + 1}`;
      return route.fulfill({ json: { item: { ...target }, revision: 3 } });
    }
    if (url.pathname === "/api/plan")
      return route.fulfill({
        json: {
          plan: {
            id: "plan-a",
            week_start: current,
            household_id: "household-a",
            household_size: 5,
            cooking_days: ["Monday"],
            equipment: [],
            use_up: null,
            notes: null,
            status: "active",
            created_at: "2026-10-01",
            updated_at: "2026-10-01",
            revision: 3,
          },
          meals: [meal],
          groceryItems: [server, lime],
        },
      });
    return route.fulfill({ status: 404, json: { error: "Unknown route" } });
  });
  await page.route("https://mealz-test.supabase.co/auth/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/user")) return route.fulfill({ json: user });
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        exp: Math.floor(Date.now() / 1000) + 3600,
        aud: "authenticated",
        role: "authenticated",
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
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Open my household" }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("synthetic");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Test household · preview")).toBeVisible();
  await page.getByRole("link", { name: "Groceries", exact: true }).click();
  const cucumber = page.getByRole("checkbox", {
    name: "1 whole cucumber",
    exact: true,
  });

  // Online: the tap goes straight to the item-level API.
  await cucumber.check();
  await expect.poll(() => patches.length).toBe(1);
  expect(patches[0]).toMatchObject({
    action: "toggle",
    planId: "plan-a",
    itemId: "grocery-a",
    checked: true,
    expectedRevision: 3,
  });
  await expect(page.getByText("Changes sync to your household.")).toBeVisible();

  // Offline: the tap waits on the phone.
  await context.setOffline(true);
  await cucumber.uncheck();
  await expect(
    page.getByText("1 change is saved on this phone", { exact: false }),
  ).toBeVisible();
  expect(patches.length).toBe(1);

  // Meanwhile a partner touches the same item. The later offline tap still wins.
  server.checked = true;
  server.updated_at = "partner";
  await context.setOffline(false);
  await expect.poll(() => patches.length).toBe(2);
  expect(patches[1]).toMatchObject({ action: "toggle", checked: false });
  expect(server.checked).toBe(false);
  await expect(page.getByText("Changes sync to your household.")).toBeVisible();
  await expect(cucumber).not.toBeChecked();

  // Fast taps while the server is slow: the second tap must not flick back
  // when the first one's answer arrives, and both reach the household.
  slow = true;
  const limeBox = page.getByRole("checkbox", {
    name: "1 whole lime",
    exact: true,
  });
  await cucumber.check();
  await limeBox.check();
  await page.waitForTimeout(500);
  await expect(limeBox).toBeChecked();
  await expect.poll(() => patches.length).toBe(4);
  await expect.poll(() => lime.checked).toBe(true);
  expect(server.checked).toBe(true);
  await expect(cucumber).toBeChecked();
  await expect(limeBox).toBeChecked();
});
