import { expect, test, type Page } from "@playwright/test";
import { user } from "./helpers";

// Stage 3: sign-up, password reset, change password, and quick PIN unlock.

function token() {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      exp: Math.floor(Date.now() / 1000) + 3600,
      aud: "authenticated",
      role: "authenticated",
      iat: Math.floor(Date.now() / 1000),
    }),
  ).toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.test`;
}
const session = () => ({
  access_token: token(),
  refresh_token: "fake-refresh-for-test",
  token_type: "bearer",
  expires_in: 3600,
  user,
});

interface Calls {
  auth: Array<{
    path: string;
    method: string;
    body: Record<string, unknown> | null;
  }>;
  quick: Array<Record<string, unknown>>;
}
async function mock(
  page: Page,
  options: {
    signupConfirms?: boolean;
    unlock?: (
      pin: string,
      n: number,
    ) => { status: number; json: Record<string, unknown> };
  } = {},
) {
  const calls: Calls = { auth: [], quick: [] };
  await page.route(
    "https://mealz-test.supabase.co/auth/v1/**",
    async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      calls.auth.push({
        path,
        method: request.method(),
        body: request.postData()
          ? (request.postDataJSON() as Record<string, unknown>)
          : null,
      });
      if (path.endsWith("/user")) return route.fulfill({ json: user });
      if (path.endsWith("/logout")) return route.fulfill({ status: 204 });
      if (path.endsWith("/recover")) return route.fulfill({ json: {} });
      if (path.endsWith("/signup") && options.signupConfirms)
        return route.fulfill({ json: { ...user, identities: [{}] } });
      return route.fulfill({ json: session() });
    },
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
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
            household: {
              id: "household-a",
              name: "Account household",
              join_code_hint: "WXYZ",
            },
            role: "member",
            needsProfile: false,
          },
        });
      case "/api/weeks":
        return route.fulfill({ json: { current: null, next: null, past: [] } });
      case "/api/quick-login": {
        const b = request.postDataJSON() as Record<string, unknown>;
        calls.quick.push(b);
        if (b.action === "setup") {
          expect(request.headers().authorization).toMatch(/^Bearer /);
          return route.fulfill({
            status: 201,
            json: {
              ok: true,
              userId: user.id,
              email: user.email,
              label: b.label,
              deviceToken: "device-token-0123456789abcdef0123456789abcdef",
            },
          });
        }
        if (b.action === "revoke") return route.fulfill({ json: { ok: true } });
        const n = calls.quick.filter((c) => c.action === "unlock").length;
        const answer = options.unlock?.(String(b.pin), n) ?? {
          status: 200,
          json: { ok: true, tokenHash: "hash-from-server", email: user.email },
        };
        return route.fulfill(answer);
      }
    }
    return route.fulfill({ status: 404, json: { error: "Unknown route" } });
  });
  return calls;
}
async function openSignIn(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Open my household" }).click();
}

test("sign-up that needs email confirmation, and a password reset request", async ({
  page,
}) => {
  const calls = await mock(page, { signupConfirms: true });
  await openSignIn(page);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill("new@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("a-long-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText("Check your email to confirm your account"),
  ).toBeVisible();
  const signup = calls.auth.find((c) => c.path.endsWith("/signup"))!;
  expect(signup.body).toMatchObject({
    email: "new@example.invalid",
    password: "a-long-password",
  });
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await page
    .getByRole("button", { name: "Forgot or need a password?" })
    .click();
  await page.getByLabel("Email").fill("new@example.invalid");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(
    page.getByText("If an account exists for that email"),
  ).toBeVisible();
  expect(
    calls.auth.some(
      (c) =>
        c.path.endsWith("/recover") && c.body?.email === "new@example.invalid",
    ),
  ).toBe(true);
});

test("a reset link opens the new-password screen, then the household", async ({
  page,
}) => {
  const calls = await mock(page);
  await page.goto(
    `/#access_token=${token()}&refresh_token=fake-refresh-for-test&expires_in=3600&token_type=bearer&type=recovery`,
  );
  await expect(
    page.getByRole("heading", { name: "Choose a password" }),
  ).toBeVisible();
  // The tokens are gone from the address bar.
  expect(page.url()).not.toContain("access_token");
  await page
    .getByLabel("New password", { exact: true })
    .fill("another-long-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Account household · preview")).toBeVisible();
  expect(
    calls.auth.some(
      (c) =>
        c.path.endsWith("/user") &&
        c.method === "PUT" &&
        c.body?.password === "another-long-password",
    ),
  ).toBe(true);
});

test("an expired email link explains itself on the sign-in screen", async ({
  page,
}) => {
  await mock(page);
  await page.goto(
    "/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
  );
  await expect(
    page.getByText(
      "Email link is invalid or has expired. Request another link",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Open your household" }),
  ).toBeVisible();
});

test("quick login: set a code after signing in, unlock with it, and confirm the password before changing it", async ({
  page,
}) => {
  const calls = await mock(page, {
    unlock: (pin, n) =>
      pin === "1234"
        ? {
            status: 200,
            json: {
              ok: true,
              tokenHash: "hash-from-server",
              email: user.email,
            },
          }
        : {
            status: 401,
            json: {
              error: `That code did not work. 3 tries left before quick login turns off.`,
              remaining: 3,
              n,
            },
          },
  });
  await openSignIn(page);
  await page.getByLabel("Email").fill(user.email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make this device yours?" }),
  ).toBeVisible();
  await page.getByLabel("Choose a 4-digit code").fill("1234");
  await page.getByLabel("Confirm code").fill("1243");
  await page.getByRole("button", { name: "Save quick login" }).click();
  await expect(page.getByText("The codes don’t match.")).toBeVisible();
  await page.getByLabel("Confirm code").fill("1234");
  await page.getByRole("button", { name: "Save quick login" }).click();
  await expect(
    page.getByRole("heading", { name: "Make this device yours?" }),
  ).toHaveCount(0);
  expect(calls.quick[0]).toEqual({
    action: "setup",
    label: "test",
    pin: "1234",
    previousDeviceToken: null,
  });
  // Same storage as the current app, so both apps share remembered accounts.
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("mealz:quick-login:v1") ?? "[]"),
  );
  expect(stored[0]).toMatchObject({
    userId: user.id,
    email: user.email,
    label: "test",
  });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Who’s planning?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /test/ }).click();
  await page.getByLabel("4-digit code").fill("9999");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(
    page.getByText("3 tries left before quick login turns off"),
  ).toBeVisible();
  await page.getByLabel("4-digit code").fill("1234");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("Account household · preview")).toBeVisible();
  expect(
    calls.auth.some(
      (c) =>
        c.path.endsWith("/verify") && c.body?.token_hash === "hash-from-server",
    ),
  ).toBe(true);
  // Opened with a code: changing the password asks for the current one first.
  await page.getByRole("link", { name: "Household", exact: true }).click();
  await page.getByRole("button", { name: "Set or change password" }).click();
  await page.getByLabel(/Current password/).fill("synthetic-test-password");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/New password/).fill("a-new-long-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Password saved.")).toBeVisible();
  const grants = calls.auth.filter(
    (c) =>
      c.path.endsWith("/token") &&
      c.body?.password === "synthetic-test-password",
  );
  expect(grants).toHaveLength(2); // the first sign-in, then the confirmation
  expect(
    calls.auth.some(
      (c) => c.method === "PUT" && c.body?.password === "a-new-long-password",
    ),
  ).toBe(true);
  // Turning quick login off revokes the device and forgets it here.
  await page
    .getByRole("button", { name: "Turn off quick login on this device" })
    .click();
  await expect(
    page.getByText("Quick login is off on this device."),
  ).toBeVisible();
  expect(calls.quick.at(-1)).toMatchObject({
    action: "revoke",
    deviceToken: "device-token-0123456789abcdef0123456789abcdef",
  });
  expect(
    await page.evaluate(() => localStorage.getItem("mealz:quick-login:v1")),
  ).toBe("[]");
});

test("after too many wrong codes the device forgets the account", async ({
  page,
}) => {
  await mock(page, {
    unlock: () => ({
      status: 423,
      json: {
        error:
          "Too many wrong codes. Quick login is now off on this device. Sign in with your email and password, then set a new code.",
        forget: true,
      },
    }),
  });
  await page.goto("/");
  await page.evaluate((u) => {
    localStorage.setItem(
      "mealz:quick-login:v1",
      JSON.stringify([
        {
          userId: u.id,
          email: u.email,
          label: "Mike",
          deviceToken: "device-token-0123456789abcdef0123456789abcdef",
        },
      ]),
    );
  }, user);
  await page.reload();
  await page.getByRole("button", { name: "Open my household" }).click();
  await page.getByRole("button", { name: /Mike/ }).click();
  await page.getByLabel("4-digit code").fill("0000");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("Too many wrong codes.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Open your household" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("mealz:quick-login:v1")),
  ).toBe("[]");
});
