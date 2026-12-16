import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// Stage 3: profile and household screens in the React app.

test("sample profile edits show up when planning, with no API calls", async ({
  page,
}) => {
  const api: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      api.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Sample profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await page.getByRole("button", { name: "Fewer children" }).click();
  await page.getByRole("button", { name: "Vegetarian" }).click();
  await page.getByRole("button", { name: "No Dietary Restrictions" }).click();
  // "No restrictions" clears the other choices.
  await expect(
    page.getByRole("button", { name: "Vegetarian" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Pescatarian" }).click();
  await expect(
    page.getByRole("button", { name: "No Dietary Restrictions" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("Never use").fill("beef, pork, Beef");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(
    page.getByRole("heading", { name: "Good food. A simpler week." }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Plan this week again/ }).click();
  await expect(
    page.getByText("2 adults · 2 children · Pescatarian · never beef, pork"),
  ).toBeVisible();
  // A use-up ingredient on the never-use list gets the profile warning.
  await page.getByLabel("Any ingredients to use up?").fill("pork chops");
  await expect(
    page.getByText("These ingredients may conflict with your profile."),
  ).toBeVisible();
  expect(api).toEqual([]);
});

test("a new account creates a household, sets up its profile, and the owner can replace the invitation code", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const households: Array<Record<string, unknown>> = [];
  const profiles: Array<Record<string, unknown>> = [];
  let linked = false;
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
        if (request.method() === "POST") {
          const b = body();
          households.push(b);
          if (b.action === "create") linked = true;
          return route.fulfill({
            status: b.action === "create" ? 201 : 200,
            json: {
              ok: true,
              joinCode: b.action === "create" ? "ABCD-EFGH" : "WXYZ-2345",
            },
          });
        }
        return route.fulfill({
          json: linked
            ? {
                linked: true,
                household: {
                  id: "household-new",
                  name: "The Testers",
                  join_code_hint: "EFGH",
                },
                role: "owner",
                needsProfile: !profiles.length,
              }
            : { linked: false, household: null, role: null },
        });
      case "/api/weeks":
        return route.fulfill({ json: { current: null, next: null, past: [] } });
      case "/api/pregenerated-ideas":
        return route.fulfill({
          json: { weekStart: url.searchParams.get("week_start"), ideas: [] },
        });
      case "/api/profile":
        if (request.method() === "POST") {
          const b = body();
          profiles.push(b);
          return route.fulfill({ json: { ok: true, profile: b } });
        }
        return route.fulfill({ json: { profile: profiles.at(-1) ?? null } });
    }
    return route.fulfill({ status: 404, json: { error: "Unknown route" } });
  });
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Who are you cooking with?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create a household" }).click();
  await page.getByLabel("Household name").fill("The Testers");
  await page.getByRole("button", { name: "Create household" }).click();
  await expect(page.getByText("ABCD-EFGH")).toBeVisible();
  expect(households[0]).toEqual({ action: "create", name: "The Testers" });
  await page.getByRole("button", { name: "Set up your profile" }).click();
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  await expect(page.getByText("The Testers · preview")).toBeVisible();
  await page.getByRole("button", { name: "More children" }).click();
  await page.getByRole("button", { name: "Air Fryer" }).click();
  await page.getByLabel("Avoid when you can").fill(" mushrooms ,olives");
  await page.getByLabel("Where you shop, first choice first").fill("Wegmans");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(
    page.getByRole("link", { name: /^Plan (this|next) week$/ }),
  ).toHaveCount(2);
  expect(profiles[0]).toEqual({
    householdSize: 3,
    adults: 2,
    children: 1,
    dietTags: [],
    equipment: ["Air Fryer"],
    neverUse: [],
    avoid: ["mushrooms", "olives"],
    stores: ["Wegmans"],
  });
  // Household screen: the owner replaces the invitation code.
  await page.getByRole("link", { name: "Household", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The Testers" }),
  ).toBeVisible();
  await expect(page.getByText("The current code ends in EFGH.")).toBeVisible();
  await page
    .getByRole("button", { name: "Create a new invitation code" })
    .click();
  await expect(page.getByText("WXYZ-2345")).toBeVisible();
  expect(households[1]).toEqual({ action: "rotate" });
  expect(errors).toEqual([]);
});
