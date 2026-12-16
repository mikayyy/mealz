import type { Page } from "@playwright/test";

export const user = {
  id: "user-a",
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.invalid",
  app_metadata: { provider: "email" },
  user_metadata: {},
  created_at: "2026-10-01T00:00:00Z",
};
export async function signIn(page: Page) {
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
