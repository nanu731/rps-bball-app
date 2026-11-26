import { test, expect, type Page } from "@playwright/test";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { newSession } from "../src/domain.ts";
const path =
  process.env.TEAMSTATS_LOCAL_FIXTURE ??
  "../.scratch/teamstats-web/actual-fixture.local.json";
const fixture = existsSync(path)
  ? JSON.parse(readFileSync(path, "utf8"))
  : null;
test.use({ actionTimeout: 10000 });
test.skip(
  !fixture,
  "Requires private synthetic isolated Auth/PostgREST fixture.",
);

const evidence = process.env.TEAMSTATS_EVIDENCE;
async function shot(page: Page, name: string) {
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: evidence + "/" + name + ".png",
      fullPage: true,
    });
  }
}
function safeFixture() {
  if (
    !fixture?.syntheticOnly ||
    new URL(fixture.apiRoot).hostname !== "127.0.0.1"
  )
    throw Error("Isolated synthetic fixture required");
}
async function signed(page: Page, role = "owner", pending?: unknown) {
  safeFixture();
  const account = fixture.actors[role];
  if (account.session.expires_at < Date.now() / 1000 + 60)
    throw Error("Local synthetic session needs private refresh");
  await page.addInitScript(
    ({ f, account, pending }) => {
      localStorage.setItem(
        "teamstats-web-public-config",
        JSON.stringify({ url: f.apiRoot, key: f.publishableKey }),
      );
      if (window.name !== "teamstats-test-account-switched") {
        localStorage.setItem(
          "teamstats-web-auth:" + f.apiRoot,
          JSON.stringify(account.session),
        );
      }
      if (pending)
        sessionStorage.setItem(
          `teamstats-web-session-buffer:${encodeURIComponent(f.apiRoot)}:${f.team}:${account.id}:pending`,
          JSON.stringify({
            actor: account.id,
            team: f.team,
            operation: pending,
          }),
        );
    },
    { f: fixture, account, pending },
  );
  await page.goto("/");
  await expect(
    page.locator("summary").filter({ hasText: "Account and team · verified" }),
  ).toBeVisible();
  await chooseTeam(page);
  await page.getByRole("button", { name: "Practices", exact: true }).click();
  await expect(page.locator(".web-sessions")).toBeVisible();
}
async function chooseTeam(page: Page) {
  const teams = page.getByRole("combobox", {
    name: "Team",
    exact: true,
    includeHidden: true,
  });
  await expect(page.locator(".account-details > summary")).toContainText(
    "verified",
  );
  if (await teams.count()) {
    if (!(await teams.isVisible()))
      await page.locator(".account-details > summary").click();
    await teams.selectOption(fixture.team);
  }
}
async function rpc(role: string, name: string, args: Record<string, unknown>) {
  safeFixture();
  const r = await fetch(fixture.apiRoot + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: fixture.publishableKey,
      Authorization: "Bearer " + fixture.actors[role].session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!r.ok)
    throw Error("Isolated signed RPC failed: " + r.status + " " + name);
  const body = await r.text();
  return body ? JSON.parse(body) : null;
}
test("uncommitted create survives remount and retries the identical retained command once", async ({
  page,
}) => {
  const s = newSession(
    "practice",
    "TEST ONLY interrupted create " + randomUUID().slice(0, 8),
    "2037-01-01",
    [],
  );
  const { manual, clock, ...snapshot } = s;
  void manual;
  void clock;
  const pending = {
    id: randomUUID(),
    action: "create",
    session: s.id,
    revision: 0,
    document: { schema: 1, session: snapshot },
    argument: {},
  };
  await signed(page, "owner", pending);
  await page
    .getByRole("button", {
      name: "Check change status",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry this same change" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry this same change" }).click();
  await expect(
    page.getByText(/Practice created|Shot chart created/),
  ).toBeVisible();
  const state = await rpc("owner", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: s.id,
  });
  expect(state.session.revision).toBe(1);
  expect(state.document.session.title).toBe(s.title);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.endsWith(":pending")),
    ),
  ).toEqual([]);
});

test("lost administration reply reconciles the actual target before enabling another command", async ({
  page,
}) => {
  await signed(page);
  await page.getByRole("button", { name: "Manage team", exact: true }).click();
  await page
    .getByText("Member access · account codes", { exact: true })
    .click();
  await shot(page, "desktop-shared-owner-administration");
  await page
    .getByRole("combobox", { name: "Existing active member", exact: true })
    .selectOption(fixture.actors.viewer.id);
  await page
    .getByRole("combobox", { name: "Access to give or remove", exact: true })
    .selectOption("sessions.clock");
  page.on("dialog", (d) => d.accept());
  let applied = 0;
  await page.route(
    "**/rpc/team_set_capability",
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      applied++;
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Allow selected access", exact: true })
    .click();
  await expect(
    page.getByText("This access change could not be confirmed.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Allow selected access",
      exact: true,
    }),
  ).toBeDisabled();
  // Simulate an expired readback without changing the actual synthetic grant.
  await page.route("**/rest/v1/capability_grants?**", async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    await route.fulfill({
      response,
      json: rows.map((row: object) => ({
        ...row,
        expires_at: "2000-01-01T00:00:00Z",
      })),
    });
  });
  await page
    .getByRole("button", {
      name: "Check current access",
      exact: true,
    })
    .click();
  await expect(
    page.getByText(
      /This permission was granted with an end date and may have expired/,
    ),
  ).toBeVisible();
  expect(applied).toBe(1);
  await page
    .getByRole("button", {
      name: "I checked access; allow another change",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Remove selected access",
      exact: true,
    }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Remove selected access", exact: true })
    .click();
  await expect(page.getByText(/Team access updated/)).toBeVisible();
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) =>
        k.startsWith("teamstats-web-admin-pending:"),
      ),
    ),
  ).toEqual([]);
});

async function recovery(page: Page) {
  const summary = page.getByText("Saved and unsaved entries", { exact: true });
  if (await summary.evaluate((e) => !e.parentElement?.hasAttribute("open")))
    await summary.click();
}
async function openGameCharts(page: Page) {
  await page.getByRole("button", { name: "Games", exact: true }).click();
  const gameRow = page
    .getByRole("button")
    .filter({ has: page.getByText(fixture.gameRow.opponent, { exact: true }) });
  const publishedGame = page.getByRole("combobox", {
    name: "Results game",
    exact: true,
  });
  await expect(gameRow.or(publishedGame)).toBeVisible();
  if (await publishedGame.isVisible()) {
    await publishedGame.selectOption(fixture.game);
    await page
      .getByRole("button", { name: "Browse game chart history", exact: true })
      .click();
    return;
  }
  await gameRow.click();
  await page
    .getByRole("button", { name: "Game shot recording", exact: true })
    .click();
}
async function openShared(
  page: Page,
  title: string,
  kind: "practice" | "game" = "practice",
) {
  if (kind === "game") await openGameCharts(page);
  await page
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
}
async function createShared(
  page: Page,
  kind: "practice" | "game",
  title: string,
) {
  if (kind === "game") {
    await openGameCharts(page);
    const settings = page.locator("details").filter({
      has: page.locator("summary").filter({
        hasText: /^(Set up shot recording|Add another shot chart)$/,
      }),
    });
    if (!(await settings.evaluate((element) => element.hasAttribute("open"))))
      await settings.locator("summary").click();
    await page
      .getByRole("textbox", { name: "Chart name", exact: true })
      .fill(title);
  } else {
    await page.getByText("Add practice", { exact: true }).click();
    await page
      .getByRole("textbox", { name: "Practice name", exact: true })
      .fill(title);
  }
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc/web_session_command") &&
      r.request().postDataJSON()?.p_action === "create",
  );
  await page
    .getByRole("button", {
      name:
        kind === "practice" ? "Create team practice" : "Create team shot chart",
      exact: true,
    })
    .click();
  const r = await response;
  expect(r.ok()).toBe(true);
  const result = await r.json();
  await expect(
    page.getByText(/Practice created|Shot chart created/),
  ).toBeVisible();
  return result.session.id as string;
}
async function assign(page: Page, recorder = "recorder") {
  const settings = page.getByText("Assign recording staff", {
    exact: true,
  });
  if (await settings.evaluate((e) => !e.parentElement?.hasAttribute("open")))
    await settings.click();
  await page
    .getByRole("combobox", { name: "Recorder", exact: true })
    .selectOption(fixture.actors[recorder].id);
  await page
    .getByRole("combobox", { name: "Clock operator", exact: true })
    .selectOption(fixture.actors.clock.id);
  await page
    .getByRole("button", {
      name: "Assign recorder & clock operator",
      exact: true,
    })
    .click();
  await expect(
    page.getByText(/Recorder and clock operator assigned/),
  ).toBeVisible();
}
test("actual signed practice plan, recording, review, accepted viewer and correction lineage", async ({
  page,
  browser,
}) => {
  await signed(page);
  const title = "TEST ONLY practice journey " + randomUUID().slice(0, 8);
  const session = await createShared(page, "practice", title);
  await page
    .getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    })
    .fill(
      "TEST ONLY protocol: observed station totals; synthetic fixture only.",
    );
  await page.getByRole("combobox", { name: "Add drill", exact: true }).selectOption("custom");
  await page
    .getByLabel("Drill name", { exact: true })
    .fill("TEST ONLY station work");
  await page.getByLabel("Minutes", { exact: true }).fill("12");
  await page
    .getByLabel("Coach’s instructions", { exact: true })
    .fill("TEST ONLY synthetic observations, no coach protocol implied.");
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(page.getByText(/Saved to team/)).toBeVisible();
  const share = page.getByRole("button", { name: "Share saved builder plan" });
  await expect(share).toBeEnabled();
  await share.click();
  await expect(page.getByRole("status").filter({ hasText: "Plan shared with the team" })).toBeVisible();
  await shot(page, "desktop-shared-practice-plan");
  await assign(page);
  // Start from historical station data to exercise existing schools' saved practices.
  const previous = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  const legacyPlayer = previous.document.session.players[0].id;
  previous.document.session.shooting[legacyPlayer] = {
    "0": { made: "", attempts: "" },
  };
  previous.document.session.ft[legacyPlayer] = { made: "", attempts: "" };
  await sessionCommand("recorder", "save", session, previous.document, {
    assignment_revision: previous.session.assignment_revision,
  });
  const recorder = await browser.newPage();
  await signed(recorder, "recorder");
  await openShared(recorder, title);
  await recorder.getByRole("button", { name: "Shooting", exact: true }).click();
  await recorder
    .getByRole("button", { name: "Nine-spot shooting", exact: true })
    .click();
  await recorder.getByLabel("Spot 1 makes", { exact: true }).fill("0");
  await recorder.getByLabel("Spot 1 attempts", { exact: true }).fill("0");
  await recorder
    .getByRole("button", { name: "Free throws", exact: true })
    .click();
  await recorder.getByLabel("Free-throw makes", { exact: true }).fill("1");
  await recorder.getByLabel("Free-throw attempts", { exact: true }).fill("2");
  await recorder
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(recorder.getByText(/Saved to team/)).toBeVisible();
  const saved = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  const player = saved.document.session.players[0].id;
  expect(saved.document.session.shooting[player]["0"]).toEqual({
    made: "0",
    attempts: "0",
  });
  expect(saved.document.session.shooting[player]["1"]).toBeUndefined();
  expect(saved.document.session.ft[player]).toEqual({
    made: "1",
    attempts: "2",
  });
  await recorder.setViewportSize({ width: 390, height: 844 });
  await shot(recorder, "phone-shared-practice-entry");
  await recovery(recorder);
  await recorder
    .getByRole("button", { name: "Reload saved entries", exact: true })
    .click();
  await recorder.getByRole("button", { name: "Shooting", exact: true }).click();
  await recorder
    .getByRole("button", { name: "Nine-spot shooting", exact: true })
    .click();
  await expect(
    recorder.getByLabel("Spot 1 makes", { exact: true }),
  ).toHaveValue("0");
  await recorder
    .getByRole("button", { name: "Send for review", exact: true })
    .click();
  await expect(
    recorder.getByRole("status").filter({ hasText: /Waiting for review/ }),
  ).toBeVisible();
  const reviewer = await browser.newPage();
  await signed(reviewer, "reviewer");
  await openShared(reviewer, title);
  reviewer.on("dialog", (d) => d.accept());
  await reviewer
    .getByRole("button", { name: "Approve & publish", exact: true })
    .click();
  await expect(
    reviewer.getByRole("status").filter({ hasText: /Published to team/ }),
  ).toBeVisible();
  const viewer = await browser.newPage();
  await signed(viewer, "viewer");
  await openShared(viewer, title);
  await expect(
    viewer
      .locator(".session-banner")
      .getByText("Published to team", { exact: true }),
  ).toBeVisible();
  await expect(
    viewer.getByRole("button", {
      name: "Save team draft",
      exact: true,
    }),
  ).toHaveCount(0);
  await viewer.waitForResponse(
    (r) => r.url().endsWith("/rpc/web_session_state"),
    { timeout: 8000 },
  );
  await expect(
    viewer.getByRole("heading", { name: "Practice observations", exact: true }),
  ).toBeVisible();
  const accepted = await rpc("viewer", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(accepted.document_scope).toBe("accepted");
  await expect(viewer.locator(".clock-strip")).toHaveCount(0);
  await viewer
    .getByRole("combobox", { name: "Results player", exact: true })
    .selectOption(fixture.roster[1]);
  await expect(
    viewer
      .getByRole("region", { name: "Practice shooting results", exact: true })
      .locator("tbody tr"),
  ).toHaveCount(1);
  await expect(
    viewer
      .getByRole("region", { name: "Practice shooting results", exact: true })
      .locator("tbody tr"),
  ).toContainText("TEST ONLY Web Player B");
  await viewer
    .getByRole("combobox", { name: "Results player", exact: true })
    .selectOption("all");
  await viewer.setViewportSize({ width: 1024, height: 768 });
  await viewer.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await shot(viewer, "tablet-shared-practice-accepted-dark");
  await recovery(recorder);
  await recorder
    .getByRole("button", { name: "Reload saved entries", exact: true })
    .click();
  await recorder
    .getByRole("button", { name: "Request a correction", exact: true })
    .click();
  await expect(recorder.getByText(/Correction request sent/)).toBeVisible();
  await recovery(reviewer);
  await reviewer
    .getByRole("button", { name: "Reload saved entries", exact: true })
    .click();
  await reviewer
    .getByRole("button", { name: "Allow correction", exact: true })
    .click();
  await expect(reviewer.getByText(/Correction approved/)).toBeVisible();
  const correction = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(correction.session.base_accepted_snapshot_id).toBe(
    accepted.session.accepted_snapshot_id,
  );
  expect(correction.session.accepted_snapshot_id).toBe(
    accepted.session.accepted_snapshot_id,
  );
  await Promise.all([recorder.close(), reviewer.close(), viewer.close()]);
});

test("separate assigned clock operator and recorder save an actual shared shot while clock runs", async ({
  page,
  browser,
}) => {
  await signed(page);
  const title = "TEST ONLY game capture " + randomUUID().slice(0, 8);
  const session = await createShared(page, "game", title);
  await assign(page);
  const clock = await browser.newPage();
  await signed(clock, "clock");
  await clock.getByRole("button", { name: "Games", exact: true }).click();
  const work = clock.getByRole("region", { name: "Team work" });
  await expect(work).toBeVisible();
  const all = work.getByRole("button", { name: "All assignments and reviews" });
  if (await all.isVisible()) await all.click();
  await work.getByRole("listitem").filter({ hasText: title })
    .getByRole("button", { name: "Open assigned game clock" }).click();
  await clock.getByText("Set shared clock", { exact: true }).click();
  await clock.getByLabel("Clock period").selectOption("Quarter 2");
  await clock.getByLabel("Time remaining (m:ss)", { exact: true }).fill("6:65");
  await expect(clock.getByRole("button", { name: "Set stopped shared clock" })).toBeDisabled();
  await clock.getByLabel("Time remaining (m:ss)", { exact: true }).fill("8:00");
  await clock
    .getByRole("button", { name: "Set stopped shared clock", exact: true })
    .click();
  await expect(clock.getByText(/Team clock updated/)).toBeVisible();
  await clock
    .getByRole("button", { name: "Start shared clock", exact: true })
    .click();
  await expect(clock.getByText(/Team clock updated/)).toBeVisible();
  const recorder = await browser.newPage({ viewport: { width: 1024, height: 590 }, hasTouch: true });
  await signed(recorder, "recorder");
  await openShared(recorder, title, "game");
  await expect(recorder.getByRole("button", { name: "Stop clock", exact: true })).toBeDisabled();
  await recorder.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await recorder.getByRole("img", { name: /Schematic court/ }).tap({ position: { x: 150, y: 170 } });
  await recorder.getByRole("button", { name: "3 points", exact: true }).tap();
  const make = recorder.getByRole("button", { name: "Make", exact: true });
  const miss = recorder.getByRole("button", { name: "Miss", exact: true });
  const status = recorder.locator(".capture-save");
  await make.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await expect(make).toBeInViewport();
  await expect(miss).toBeInViewport();
  await expect(status).toBeInViewport();
  let release!: () => void;
  const delay = new Promise<void>((resolve) => { release = resolve; });
  let writes = 0;
  await recorder.route("**/rpc/web_session_command", async (route) => {
    expect(route.request().postDataJSON().p_action).toBe("save");
    expect((await route.fetch()).ok()).toBe(true);
    writes++;
    await delay;
    await route.abort("failed");
  }, { times: 1 });
  try {
    await make.focus();
    await make.press("Enter");
    await expect(status.getByRole("status")).toContainText("Saving draft");
    await expect(make).toBeFocused();
    await expect(status.getByRole("button", { name: "Check change status" })).toBeDisabled();
    if (evidence) await recorder.screenshot({ path: evidence + "/short-recorder-pending.png" });
    expect((await make.boundingBox())!.y + (await make.boundingBox())!.height).toBeLessThan((await status.boundingBox())!.y);
  } finally { release(); }
  await expect(status.getByRole("status")).toContainText("Save unconfirmed");
  const check = status.getByRole("button", { name: "Check change status" });
  await expect(check).toBeInViewport({ ratio: 1 });
  if (evidence) await recorder.screenshot({ path: evidence + "/short-recorder-unconfirmed.png" });
  const recoveryJump = recorder.getByRole("link", { name: "Go to save status" });
  await recoveryJump.focus();
  await recoveryJump.press("Enter");
  await expect(status).toBeFocused();
  await check.focus();
  await check.press("Enter");
  await expect(status.getByRole("status")).toContainText("Saved to team. Not published yet.");
  await expect(status).toBeFocused();
  await expect(make).toBeDisabled();
  expect(writes).toBe(1);
  await recorder.evaluate(() => { document.documentElement.style.fontSize = ""; });
  const saved = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(saved.document.session.changes).toHaveLength(1);
  expect(saved.document.session.changes[0].after.value).toBe(3);
  expect(saved.session.clock_started_at).not.toBeNull();
  await recorder
    .getByRole("button", { name: "Free throw missed", exact: true })
    .click();
  await expect(
    recorder.getByText(/Player A · FT miss/, { exact: false }),
  ).toBeVisible();
  await recorder
    .getByRole("button", { name: "Undo last change", exact: true })
    .click();
  await expect(recorder.getByText(/Saved to team/)).toBeVisible();
  const after = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(after.document.session.changes.length).toBe(3);
  expect(after.document.session.changes[2].undoOf).toBe(
    after.document.session.changes[1].id,
  );
  await clock
    .getByRole("button", { name: "Stop shared clock", exact: true })
    .click();
  await expect(clock.getByText(/Team clock updated/)).toBeVisible();
  await recorder.setViewportSize({ width: 390, height: 844 });
  await shot(recorder, "phone-shared-game-capture");
  await recorder
    .getByRole("button", { name: "Send for review", exact: true })
    .click();
  await expect(
    recorder.getByRole("status").filter({ hasText: /Waiting for review/ }),
  ).toBeVisible();
  const reviewer = await browser.newPage();
  await signed(reviewer, "reviewer");
  await openShared(reviewer, title, "game");
  reviewer.on("dialog", (d) => d.accept());
  await reviewer
    .getByRole("button", { name: "Approve & publish", exact: true })
    .click();
  await expect(
    reviewer.getByRole("status").filter({ hasText: /Published to team/ }),
  ).toBeVisible();
  const viewer = await browser.newPage();
  await signed(viewer, "viewer");
  await openShared(viewer, title, "game");
  await expect(
    viewer.getByRole("heading", { name: "Shot-chart results", exact: true }),
  ).toBeVisible();
  await expect(
    viewer.getByText("Published to team · recorded attempts only", {
      exact: true,
    }),
  ).toBeVisible();
  await viewer.setViewportSize({ width: 1024, height: 768 });
  expect(
    await viewer.evaluate(() => document.documentElement.scrollWidth),
  ).toBe(1024);
  const ledger = viewer.getByRole("region", { name: "Recorded-shot totals" });
  const scrollRight = viewer.getByRole("button", {
    name: "Scroll Recorded-shot totals right",
    exact: true,
  });
  if (await ledger.evaluate((el) => el.scrollWidth > el.clientWidth))
    await scrollRight.click();
  else await expect(scrollRight).toHaveCount(0);
  await expect(
    viewer.getByRole("columnheader", { name: "Observed %", exact: true }),
  ).toBeInViewport();
  await expect(viewer.locator(".clock-strip .clock")).toHaveText(/^\d+:\d{2}$/);
  await shot(viewer, "tablet-shared-game-accepted");
  const accepted = await rpc("viewer", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(accepted.document_scope).toBe("accepted");
  expect(accepted.document.session.changes).toHaveLength(3);
  await Promise.all([
    clock.close(),
    recorder.close(),
    reviewer.close(),
    viewer.close(),
  ]);
});

async function sessionCommand(
  role: string,
  action: string,
  session: string,
  document: unknown = null,
  argument: Record<string, unknown> = {},
) {
  const state = await rpc(role, "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  const access = await rpc(role, "team_access", { p_team_id: fixture.team });
  return rpc(role, "web_session_command", {
    p_team_id: fixture.team,
    p_operation_id: randomUUID(),
    p_action: action,
    p_session_id: session,
    p_expected_revision: state.session.revision,
    p_expected_access_revision: access.access_revision,
    p_document: document,
    p_argument: argument,
  });
}
test("dirty working buffer is never relabeled accepted when server visibility falls back", async ({
  page,
  browser,
}) => {
  await signed(page);
  const title = "TEST ONLY visibility fallback " + randomUUID().slice(0, 8);
  const session = await createShared(page, "practice", title);
  await assign(page);
  const original = await rpc("recorder", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  const player = original.document.session.players[0].id;
  original.document.session.ft[player] = { made: "0", attempts: "0" };
  await sessionCommand("recorder", "save", session, original.document, {
    assignment_revision: original.session.assignment_revision,
  });
  await sessionCommand("recorder", "submit", session);
  await sessionCommand("reviewer", "review", session, null, { approve: true });
  await sessionCommand("recorder", "request_edit", session);
  await sessionCommand("reviewer", "reopen", session);
  const recorder = await browser.newPage();
  await signed(recorder, "recorder");
  await openShared(recorder, title);
  await recorder
    .getByRole("button", { name: "Free throws", exact: true })
    .click();
  await recorder.getByLabel("Free-throw makes", { exact: true }).fill("9");
  await sessionCommand("recorder", "submit", session);
  await sessionCommand("reviewer", "review", session, null, { approve: false });
  await sessionCommand("owner", "request_edit", session);
  await sessionCommand("reviewer", "reopen", session);
  await expect(
    recorder
      .locator(".session-banner")
      .getByText("Published to team", { exact: true }),
  ).toBeVisible({
    timeout: 8000,
  });
  await expect(
    recorder.getByRole("cell", { name: "0 / 0", exact: true }),
  ).toBeVisible();
  await expect(
    recorder.getByRole("button", {
      name: "Save team draft",
      exact: true,
    }),
  ).toHaveCount(0);
  const retained = await recorder.evaluate(
    ({ url, team, actor }) =>
      JSON.parse(
        sessionStorage.getItem(
          `teamstats-web-session-buffer:${encodeURIComponent(url)}:${team}:${actor}`,
        ) ?? "null",
      )?.session.ft,
    {
      url: fixture.apiRoot,
      team: fixture.team,
      actor: fixture.actors.recorder.id,
    },
  );
  expect(retained[player].made).toBe("9");
  await recorder.close();
});

test("committed save with a lost reply reconciles after remount without duplicate mutation", async ({
  page,
}) => {
  page.on("dialog", (d) => d.accept());
  await signed(page);
  const title = "TEST ONLY lost reply " + randomUUID().slice(0, 8);
  const session = await createShared(page, "practice", title);
  await page
    .getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    })
    .fill("TEST ONLY retained protocol");
  let writes = 0;
  await page.route(
    "**/rpc/web_session_command",
    async (route) => {
      expect(route.request().postDataJSON().p_action).toBe("save");
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      writes++;
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect.poll(() => writes).toBe(1);
  await expect(
    page.getByText(/We could not confirm whether this saved/),
  ).toBeVisible();
  await page.getByRole("button", { name: "My drafts", exact: true }).click();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await chooseTeam(page);
  await page.getByRole("button", { name: "Practices", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Check change status",
      exact: true,
    })
    .click();
  await expect(page.getByText(/Saved to team/)).toBeVisible();
  const saved = await rpc("owner", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(saved.session.revision).toBe(2);
  expect(saved.document.session.protocol).toBe("TEST ONLY retained protocol");
  expect(writes).toBe(1);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) => k.endsWith(":pending")),
    ),
  ).toEqual([]);
});

test("actual shared manual box, paired possessions and paint keep independent completion and accepted results", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await signed(page, "recorder");
  await page.getByRole("button", { name: "Games", exact: true }).click();
  const title = "TEST ONLY manual browser " + randomUUID().slice(0, 8);
  await page.getByText("Add game", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Opponent", exact: true })
    .fill(title);
  const created = page.waitForResponse((r) =>
    r.url().endsWith("/rpc/stats_create_game"),
  );
  await page
    .getByRole("button", { name: "Create team game", exact: true })
    .click();
  const game = await (await created).json();
  expect(game.opponent).toBe(title);
  // Populate the optional historical sheets for this compatibility journey.
  for (const kind of [
    "our_possessions",
    "opponent_possessions",
    "player_paint_touches",
  ]) {
    await rpc("recorder", "stats_open_draft", {
      p_team_id: fixture.team,
      p_game_id: game.id,
      p_dataset_type: kind,
    });
  }

  await page.getByRole("button", { name: "Enter stats", exact: true }).click();
  await page
    .getByRole("button", { name: "Open my draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Single player", exact: true })
    .click();
  await page.getByLabel("Assists", { exact: true }).fill("4");
  await page.getByLabel("Threes made", { exact: true }).fill("7");
  await expect(page.getByLabel("Points", { exact: true })).toContainText("21");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "phone-shared-manual-warning");
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(
    page.getByText(
      /Saved to team|Entry complete|Waiting for review|Published to team|Correction request sent|Correction approved/,
    ),
  ).toBeVisible();
  await page.getByLabel("Assists", { exact: true }).fill("5");
  await expect(
    page.getByText("Saved to team. Not published yet.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/Draft · not reviewed · unsaved changes/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Roster table", exact: true }).click();
  const players = ["TEST ONLY Web Player A", "TEST ONLY Web Player B"];
  for (const name of players)
    for (const label of [
      "Offensive rebounds",
      "Defensive rebounds",
      "Assists",
      "Turnovers",
      "Steals",
      "Blocks",
      "Fouls",
      "Charges drawn",
      "Twos made",
      "Twos attempted",
      "Threes made",
      "Threes attempted",
      "Free throws made",
      "Free throws attempted",
    ])
      await page.getByLabel(name + " " + label, { exact: true }).fill("0");
  await expect(page.getByText("Check scoring", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Save team draft", exact: true }),
  ).toBeDisabled();
  await page.getByText("Finish this stat sheet", { exact: true }).click();
  await page
    .getByRole("checkbox", {
      name: "I checked the game and the players included.",
      exact: true,
    })
    .check();
  await page
    .getByRole("button", { name: "Complete player box scores", exact: true })
    .click();
  await expect(page.getByText(/These entries are locked/)).toBeVisible();
  await page
    .getByRole("combobox", { name: "Stat sheet", exact: true })
    .selectOption("our_possessions");
  await page
    .getByRole("button", { name: "Open my draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add next our-team possession", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add next opponent possession", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add next opponent possession", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Save team draft", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText("1 records entered", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("2 records entered", { exact: true }),
  ).toBeVisible();
  for (const kind of ["our_possessions", "opponent_possessions"]) {
    await page
      .getByRole("combobox", { name: "Stat sheet", exact: true })
      .selectOption(kind);
    const disclosure = page.getByText("Finish this stat sheet", {
      exact: true,
    });
    if (
      await disclosure.evaluate((e) => !e.parentElement?.hasAttribute("open"))
    )
      await disclosure.click();
    await page
      .getByRole("checkbox", { name: /Blank counts in rows I added/ })
      .check();
    await page
      .getByRole("button", {
        name:
          kind === "our_possessions"
            ? "Complete our possessions"
            : "Complete opponent possessions",
        exact: true,
      })
      .click();
    await expect(page.getByText(/These entries are locked/)).toBeVisible();
  }
  await page
    .getByRole("combobox", { name: "Stat sheet", exact: true })
    .selectOption("player_paint_touches");
  await page
    .getByRole("button", { name: "Open my draft", exact: true })
    .click();
  for (const name of players)
    await page.getByLabel(name + " paint touches", { exact: true }).fill("0");
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Save team draft", exact: true }),
  ).toBeDisabled();
  await page.getByText("Finish this stat sheet", { exact: true }).click();
  await page
    .getByRole("checkbox", {
      name: "I checked the game and the players included.",
      exact: true,
    })
    .check();
  await page
    .getByRole("button", { name: "Complete player paint touches", exact: true })
    .click();
  await expect(page.getByText(/These entries are locked/)).toBeVisible();
  await page
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  for (const label of [
    "Player box scores",
    "Our possessions",
    "Opponent possessions",
    "Player paint touches",
  ]) {
    const row = page
      .locator(".version-list > section")
      .filter({ has: page.getByRole("heading", { name: label, exact: true }) });
    await row
      .getByRole("button", { name: "Send for review", exact: true })
      .click();
    await expect(row.locator(".badge").first()).toHaveText(
      "Waiting for review",
    );
  }
  const reviewer = await browser.newPage();
  await signed(reviewer, "reviewer");
  await reviewer.getByRole("button", { name: "Games", exact: true }).click();
  await reviewer
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await reviewer
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  reviewer.on("dialog", (d) => d.accept());
  for (const label of [
    "Player box scores",
    "Our possessions",
    "Opponent possessions",
    "Player paint touches",
  ]) {
    const row = reviewer.locator(".version-list > section").filter({
      has: reviewer.getByRole("heading", { name: label, exact: true }),
    });
    await row
      .getByRole("button", { name: "Approve & publish", exact: true })
      .click();
    await expect(row.locator(".badge").first()).toHaveText("Published to team");
  }
  const viewer = await browser.newPage();
  await signed(viewer, "viewer");
  await viewer
    .getByRole("navigation", { name: "Team section" })
    .getByRole("button", { name: "Games", exact: true })
    .click();
  await viewer.getByLabel("Results game").selectOption(game.id);
  await expect(viewer.locator(".published-results")).toContainText(
    "Player box score",
  );
  await shot(viewer, "desktop-shared-manual-accepted");
  await expect(
    viewer.getByRole("button", {
      name: "Open my draft",
      exact: true,
    }),
  ).toHaveCount(0);
  await Promise.all([reviewer.close(), viewer.close()]);
});

test("manual lost save stays blocked across remount and reconciles the saved revision once", async ({
  page,
}) => {
  await signed(page, "recorder");
  await page.getByRole("button", { name: "Games", exact: true }).click();
  const title = "TEST ONLY manual lost reply " + randomUUID().slice(0, 8);
  await page.getByText("Add game", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Opponent", exact: true })
    .fill(title);
  await page
    .getByRole("button", { name: "Create team game", exact: true })
    .click();
  await page.getByRole("button", { name: "Enter stats", exact: true }).click();
  await page
    .getByRole("button", { name: "Open my draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Single player", exact: true })
    .click();
  await page.getByLabel("Assists", { exact: true }).fill("4");
  await page.getByLabel("Threes made", { exact: true }).fill("7");
  let writes = 0;
  await page.route(
    "**/rpc/stats_save_draft",
    async (route) => {
      const r = await route.fetch();
      expect(r.ok()).toBe(true);
      writes++;
      await route.abort("failed");
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  await expect(
    page.getByText(
      /We could not confirm whether this saved\. Keep this tab open/,
    ),
  ).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "My drafts", exact: true }).click();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await expect(page.locator(".account-details > summary")).toContainText(
    "verified",
  );
  await chooseTeam(page);
  await page
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await expect(
    page.getByText(
      /We could not confirm whether this saved\. Keep this tab open/,
    ),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Check save status", exact: true })
    .click();
  await expect(page.getByText(/The expected change was saved/)).toBeVisible();
  await expect(page.getByLabel("Assists", { exact: true })).toHaveValue("4");
  await expect(page.getByLabel("Threes made", { exact: true })).toHaveValue(
    "7",
  );
  expect(writes).toBe(1);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).filter((k) =>
        k.startsWith("teamstats-manual-pending:"),
      ),
    ),
  ).toEqual([]);
});

test("dirty shared navigation keeps editing when recovery storage is unavailable", async ({
  page,
}) => {
  await signed(page);
  const title = "TEST ONLY navigation " + randomUUID().slice(0, 8);
  await createShared(page, "practice", title);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (
        k.startsWith("teamstats-web-session-buffer:") &&
        !k.endsWith(":pending")
      )
        throw new DOMException("TEST ONLY storage unavailable");
      return original.call(this, k, v);
    };
  });
  await page
    .getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    })
    .fill("TEST ONLY only-in-memory input");
  await expect(
    page.getByText(/This browser could not back up your unsaved entries/),
  ).toBeVisible();
  await expect(
    page.getByText("Unsaved changes", { exact: true }),
  ).toBeVisible();
  let prompts = 0;
  page.on("dialog", async (d) => {
    prompts++;
    await d.dismiss();
  });
  await page.getByRole("button", { name: "My drafts", exact: true }).click();
  expect(prompts).toBe(1);
  await expect(
    page.getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    }),
  ).toHaveValue("TEST ONLY only-in-memory input");
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await expect(
    page.getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    }),
  ).toHaveValue("TEST ONLY only-in-memory input");
  expect(prompts).toBe(2);
});

test("actual SDK account switch and browser sign-out conceal the previous account workspace", async ({
  page,
}) => {
  test.skip(
    !fixture?.actors.switchviewer,
    "Requires a separate actual session for the existing synthetic viewer.",
  );
  await signed(page);
  const title = "TEST ONLY account boundary " + randomUUID().slice(0, 8);
  await createShared(page, "practice", title);
  const switched = await page.evaluate(
    async ({ url, key, session }) => {
      const { clientFor } = await import("/src/server.ts");
      const client = clientFor(url, key);
      const { error } = await client.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
      return !error;
    },
    {
      url: fixture.apiRoot,
      key: fixture.publishableKey,
      session: fixture.actors.switchviewer.session,
    },
  );
  expect(switched).toBe(true);
  await expect(page.locator(".shared-team")).not.toContainText(
    "Team owner · access verified",
  );
  await chooseTeam(page);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toHaveCount(0);
  await chooseTeam(page);
  await expect(
    page.getByRole("button", {
      name: "Manage team",
      exact: true,
      includeHidden: true,
    }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Practices", exact: true }).click();
  await openShared(page, title);
  await expect(
    page.getByRole("heading", {
      name: "No entries available to you",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Save team draft",
      exact: true,
    }),
  ).toHaveCount(0);
  if (
    !(await page
      .getByRole("button", { name: "Sign out of this browser", exact: true })
      .isVisible())
  )
    await page.locator(".account-details > summary").click();
  await page
    .getByRole("button", { name: "Sign out of this browser", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Sign in or request team access",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const kind of ["practice", "game"] as const)
  test(
    "actual signed " +
      kind +
      " collection accepts all four frozen template kinds and type switching",
    async ({ page, browser }) => {
      await signed(page);
      const title =
        "TEST ONLY " + kind + " templates " + randomUUID().slice(0, 8);
      const session = await createShared(page, kind, title);
      const settings = page.getByText(
        kind === "practice"
          ? "Add a tracked drill"
          : "Add a game tracking rule",
        {
          exact: true,
        },
      );
      await settings.click();
      for (const type of ["count", "makes", "timed", "note"]) {
        await page
          .getByRole("textbox", { name: "Name", exact: true })
          .fill("TEST ONLY " + type);
        await page
          .getByRole("combobox", { name: "Type", exact: true })
          .selectOption(type);
        await page
          .getByRole("textbox", { name: "What counts?", exact: true })
          .fill(
            "TEST ONLY " + type + " observation rule, not a coaching protocol",
          );
        await page
          .getByRole("button", {
            name: "Add tracking rule",
            exact: true,
          })
          .click();
      }
      await page
        .getByRole("button", { name: "Save team draft", exact: true })
        .click();
      await expect(page.getByText(/Saved to team/)).toBeVisible();
      await assign(page);
      const recorder = await browser.newPage();
      await signed(recorder, "recorder");
      await openShared(recorder, title, kind);
      if (kind === "practice")
        await recorder
          .getByRole("button", { name: "Other drills", exact: true })
          .click();
      const chooser = recorder.getByRole("combobox", {
        name: kind === "practice" ? "Template" : "What to track",
        exact: true,
      });
      const select = async (type: string) =>
        chooser.selectOption({
          label: "TEST ONLY " + type + (kind === "game" ? " · v1" : ""),
        });
      const add = async () => {
        await recorder
          .getByRole("button", {
            name:
              kind === "practice" ? "Add observation to draft" : "Record event",
            exact: true,
          })
          .click();
        if (kind === "game")
          await expect(recorder.getByText(/Saved to team/)).toBeVisible();
      };
      await select("count");
      await recorder
        .getByLabel(kind === "practice" ? "Count" : "Observed count", {
          exact: true,
        })
        .fill("5");
      await select("makes");
      await recorder
        .getByLabel(kind === "practice" ? "Makes" : "Event makes", {
          exact: true,
        })
        .fill("1");
      await recorder
        .getByLabel(kind === "practice" ? "Attempts" : "Event attempts", {
          exact: true,
        })
        .fill("2");
      await add();
      await select("note");
      await recorder
        .getByRole(kind === "practice" ? "textbox" : "textbox", {
          name:
            kind === "practice" ? "Observation note" : "What counts? / note",
          exact: true,
        })
        .fill("TEST ONLY note");
      await add();
      await select("timed");
      await recorder
        .getByLabel("Event time (seconds)", { exact: true })
        .fill("90");
      await add();
      await select("count");
      await recorder
        .getByLabel(kind === "practice" ? "Count" : "Observed count", {
          exact: true,
        })
        .fill("0");
      await add();
      if (kind === "practice") {
        await recorder
          .getByRole("button", {
            name: "Save team draft",
            exact: true,
          })
          .click();
        await expect(recorder.getByText(/Saved to team/)).toBeVisible();
      }
      const saved = await rpc("recorder", "web_session_state", {
        p_team_id: fixture.team,
        p_session_id: session,
      });
      const observations =
        kind === "practice"
          ? saved.document.session.observations
          : saved.document.session.changes.map(
              (c: { after: unknown }) => c.after,
            );
      expect(
        observations.map(
          (o: { template: { kind: string } }) => o.template.kind,
        ),
      ).toEqual(["makes", "note", "timed", "count"]);
      expect(observations.map((o: { values: unknown }) => o.values)).toEqual([
        { made: "1", attempts: "2" },
        {},
        { count: "90" },
        { count: "0" },
      ]);
      await shot(recorder, kind + "-shared-typed-collection");
      await recorder.close();
    },
  );

test("authorized manual correction review shows saved base versus proposal without losing zero or missing", async ({
  page,
  browser,
}) => {
  const gameID = randomUUID(),
    title = "TEST ONLY correction compare " + randomUUID().slice(0, 8);
  await rpc("recorder", "stats_create_game", {
    p_team_id: fixture.team,
    p_game_id: gameID,
    p_date: "2037-01-01",
    p_opponent: title,
    p_home_away: "home",
    p_game_type: "regularSeason",
  });
  let v = await rpc("recorder", "stats_open_draft", {
    p_team_id: fixture.team,
    p_game_id: gameID,
    p_dataset_type: "box_scores",
  });
  const values = Object.fromEntries(
    [
      "points",
      "offensiveRebounds",
      "defensiveRebounds",
      "assists",
      "turnovers",
      "steals",
      "blocks",
      "fouls",
      "chargesDrawn",
      "twosMade",
      "twosMissed",
      "threesMade",
      "threesMissed",
      "freeThrowsMade",
      "freeThrowsMissed",
    ].map((k) => [k, 0]),
  );
  v = await rpc("recorder", "stats_save_draft", {
    p_team_id: fixture.team,
    p_version_id: v.id,
    p_expected_revision: v.revision,
    p_records: fixture.roster.map((id: string) => ({
      gameID: gameID,
      playerID: id,
      values,
    })),
    p_covered_roster: fixture.roster.map((id: string) => ({ id, version: 1 })),
  });
  v = await rpc("recorder", "stats_complete", {
    p_team_id: fixture.team,
    p_version_id: v.id,
    p_expected_revision: v.revision,
    p_confirm_roster: true,
  });
  v = await rpc("recorder", "stats_submit", {
    p_team_id: fixture.team,
    p_version_id: v.id,
    p_expected_revision: v.revision,
  });
  await rpc("reviewer", "stats_review", {
    p_team_id: fixture.team,
    p_version_id: v.id,
    p_expected_revision: v.revision,
    p_approve: true,
    p_reason: "",
  });
  await signed(page, "recorder");
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await page
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await page
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  page.on("dialog", (d) =>
    d.type() === "prompt"
      ? d.accept("TEST ONLY correction comparison")
      : d.accept(),
  );
  await page
    .getByRole("button", { name: "Request a correction", exact: true })
    .click();
  await expect(
    page.getByText("Correction request · Waiting for approval", {
      exact: true,
    }),
  ).toBeVisible();
  const reviewer = await browser.newPage();
  await signed(reviewer, "reviewer");
  await reviewer.getByRole("button", { name: "Games", exact: true }).click();
  await reviewer
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await reviewer
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  reviewer.on("dialog", (d) => d.accept());
  await reviewer
    .getByRole("button", { name: "Allow correction", exact: true })
    .click();
  await expect(
    reviewer.getByText("Correction request · Approved", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Back to shared games", exact: true })
    .click();
  await page
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await page
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Edit this draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Single player", exact: true })
    .click();
  await page.getByLabel("Blocks", { exact: true }).fill("");
  await page.getByLabel("Assists", { exact: true }).fill("1");
  const savedResponse = page.waitForResponse((r) =>
    r.url().endsWith("/rpc/stats_save_draft"),
  );
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  const response = await savedResponse;
  expect(response.ok()).toBe(true);
  const savedProposal = await response.json();
  await expect(
    page.getByText(
      /Saved to team|Entry complete|Waiting for review|Published to team|Correction request sent|Correction approved/,
    ),
  ).toBeVisible();
  await expect(reviewer.locator(".version-list > section")).toHaveCount(1);
  await page.getByText("Finish this stat sheet", { exact: true }).click();
  await page
    .getByRole("checkbox", {
      name: "I checked the game and the players included.",
      exact: true,
    })
    .check();
  await page
    .getByRole("button", { name: "Complete player box scores", exact: true })
    .click();
  await expect(page.getByText(/These entries are locked/)).toBeVisible();
  await page
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  const submittedResponse = page.waitForResponse((r) =>
    r.url().endsWith("/rpc/stats_submit"),
  );
  await page
    .getByRole("button", { name: "Send for review", exact: true })
    .click();
  const submitted = await (await submittedResponse).json();
  expect(submitted.revision).toBe(savedProposal.revision + 2);
  expect(submitted.status).toBe("submitted");
  await expect(
    page.getByRole("status").filter({ hasText: "Waiting for review." }),
  ).toBeVisible();
  await reviewer
    .getByRole("button", { name: "Back to shared games", exact: true })
    .click();
  await reviewer
    .getByRole("button", { name: new RegExp("^" + title + " ") })
    .click();
  await reviewer
    .getByRole("button", { name: "Review & history", exact: true })
    .click();
  await expect(reviewer.locator(".version-list > section")).toHaveCount(2);
  const proposal = reviewer.locator(".version-list > section").filter({
    has: reviewer.getByRole("button", {
      name: "Approve & publish",
      exact: true,
    }),
  });
  await proposal
    .getByText("View saved stats and changes", { exact: true })
    .click();
  const changes = proposal.getByRole("region", {
    name: "Correction changes",
    exact: true,
  });
  await expect(
    changes.getByRole("row").filter({
      has: reviewer.getByRole("cell", { name: "Blocks", exact: true }),
    }),
  ).toContainText("0Not entered");
  await expect(
    changes.getByRole("row").filter({
      has: reviewer.getByRole("cell", { name: "Assists", exact: true }),
    }),
  ).toContainText("01");
  await shot(reviewer, "desktop-authorized-correction-comparison");
  await reviewer.close();
});

test("shared Save stays in flow without covering the banner and works in a short viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 540 });
  await signed(page);
  const title = "TEST ONLY unobstructed Save " + randomUUID().slice(0, 8);
  const session = await createShared(page, "practice", title);
  const geometry = await page.evaluate(() => {
    const a = document
        .querySelector(".session-banner")!
        .getBoundingClientRect(),
      b = document.querySelector(".shared-save")!.getBoundingClientRect();
    return { bannerBottom: a.bottom, saveTop: b.top };
  });
  expect(geometry.saveTop).toBeGreaterThanOrEqual(geometry.bannerBottom);
  await page
    .getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    })
    .fill("TEST ONLY short viewport saved protocol");
  const save = page.getByRole("button", {
    name: "Save team draft",
    exact: true,
  });
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport();
  await save.click();
  await expect(page.getByText(/Saved to team/)).toBeVisible();
  const state = await rpc("owner", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: session,
  });
  expect(state.document.session.protocol).toBe(
    "TEST ONLY short viewport saved protocol",
  );
  expect(state.session.revision).toBe(2);
  await page
    .getByRole("button", { name: "Back to practices", exact: true })
    .click();
  await openShared(page, title);
  await expect(
    page.getByRole("textbox", {
      name: "Sets, rotations, baskets and collector responsibility",
      exact: true,
    }),
  ).toHaveValue("TEST ONLY short viewport saved protocol");
  await shot(page, "phone-shared-short-viewport-save");
});

test("practice list opens a practice and game charts open from their game", async ({
  page,
}) => {
  await signed(page);
  const section = page.getByRole("region", {
    name: "Team practices",
    exact: true,
  });
  const practice = section
    .getByRole("button", { name: /Open practice/ })
    .first();
  const title = await practice.locator("strong").innerText();
  await page.setViewportSize({ width: 390, height: 900 });
  await shot(page, "shared-list-practice");
  await expect(
    page.getByRole("region", { name: "Game shot charts" }),
  ).toHaveCount(0);
  await practice.click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Back to practices", exact: true })
    .click();
  await page.setViewportSize({ width: 1024, height: 900 });
  await openGameCharts(page);
  await expect(
    page.getByRole("region", { name: "Game shot charts" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Team practices" }),
  ).toHaveCount(0);
  await shot(page, "shared-list-game");
});

test("existing outsider and already signed-out synthetic session cannot read protected team data", async ({
  browser,
}) => {
  safeFixture();
  // The SDK sign-out journey invalidated switchviewer; no memberships or grants are changed here.
  for (const role of ["outsider", fixture.actors.switchviewer ? "switchviewer" : "signed-out"]) {
    const page = await browser.newPage();
    await page.addInitScript(
      ({ f, role }) => {
        localStorage.setItem(
          "teamstats-web-public-config",
          JSON.stringify({ url: f.apiRoot, key: f.publishableKey }),
        );
        if (role !== "signed-out") localStorage.setItem(
          "teamstats-web-auth:" + f.apiRoot,
          JSON.stringify(f.actors[role].session),
        );
      },
      { f: fixture, role },
    );
    await page.goto("/");
    if (role === "outsider")
      await expect(
        page.getByRole("heading", { name: "Preview — no team data", exact: true }),
      ).toBeVisible();
    else if (role === "signed-out")
      await expect(page.getByRole("heading", { name: "Sign in to TeamStats" })).toBeVisible();
    else
      await expect(page.getByRole("alert")).toContainText(
        "Your current sign-in or team access does not allow this action",
      );
    await expect(page.locator(".shared-team")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^(Save team draft|Save to team|Save)$/ }),
    ).toHaveCount(0);
    const response = await fetch(fixture.apiRoot + "/rest/v1/rpc/team_access", {
      method: "POST",
      headers: {
        apikey: fixture.publishableKey,
        ...(role === "signed-out" ? {} : { Authorization: "Bearer " + fixture.actors[role].session.access_token }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_team_id: fixture.team }),
    });
    expect([401, 403]).toContain(response.status);
    await page.close();
  }
});

test("synthetic capability and membership revocation conceal team data and restore original access", async ({
  page,
}) => {
  safeFixture();
  const headers = (role: string) => ({
    apikey: fixture.publishableKey,
    Authorization: "Bearer " + fixture.actors[role].session.access_token,
    "Content-Type": "application/json",
  });
  const read = async (path: string) => {
    const response = await fetch(fixture.apiRoot + "/rest/v1/" + path, {
      headers: headers("owner"),
    });
    expect(response.ok).toBe(true);
    return response.json();
  };
  // Removal revokes grants; only an ordinary synthetic member with no grants is safe to restore exactly.
  const team = await read(
    "teams?select=name,owner_auth_uuid&id=eq." + fixture.team,
  );
  expect(team[0].name).toMatch(/^TEST ONLY/);
  expect(team[0].owner_auth_uuid).toBe(fixture.actors.owner.id);
  const user = await fetch(fixture.apiRoot + "/auth/v1/user", {
    headers: headers("viewer"),
  });
  expect(user.ok).toBe(true);
  const identity = await user.json();
  expect(identity.id).toBe(fixture.actors.viewer.id);
  expect(identity.email).toMatch(/^test-only-web-.*@example\.invalid$/);
  const original = await rpc("viewer", "team_access", {
    p_team_id: fixture.team,
  });
  expect(original.is_owner).toBe(false);
  expect(original.capabilities).toEqual([]);
  const membership = await read(
    "team_memberships?select=status&team_id=eq." +
      fixture.team +
      "&user_id=eq." +
      identity.id,
  );
  expect(membership).toEqual([{ status: "active" }]);
  const grants = await read(
    "capability_grants?select=id&team_id=eq." +
      fixture.team +
      "&user_id=eq." +
      identity.id +
      "&revoked_at=is.null",
  );
  const envelopes = await read(
    "delegation_envelopes?select=id&team_id=eq." +
      fixture.team +
      "&delegate_user_id=eq." +
      identity.id +
      "&revoked_at=is.null",
  );
  expect(grants).toEqual([]);
  expect(envelopes).toEqual([]);
  const published = await read(
    "web_sessions?select=id&team_id=eq." +
      fixture.team +
      "&accepted_snapshot_id=not.is.null&limit=1",
  );
  expect(published).toHaveLength(1);
  const before = await rpc("viewer", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: published[0].id,
  });
  expect(before.document_scope).toBe("accepted");
  await signed(page, "viewer");
  const command = async (name: string, args: Record<string, unknown>) => {
    const access = await rpc("owner", "team_access", {
      p_team_id: fixture.team,
    });
    await rpc("owner", name, {
      p_team_id: fixture.team,
      p_user_id: identity.id,
      p_expected_access_revision: access.access_revision,
      ...args,
    });
  };
  let granted = false;
  let removed = false;
  try {
    granted = true;
    await command("team_set_capability", {
      p_capability: "sessions.clock",
      p_enabled: true,
    });
    expect(
      (await rpc("viewer", "team_access", { p_team_id: fixture.team }))
        .capabilities,
    ).toContain("sessions.clock");
    await command("team_set_capability", {
      p_capability: "sessions.clock",
      p_enabled: false,
    });
    granted = false;
    expect(
      (await rpc("viewer", "team_access", { p_team_id: fixture.team }))
        .capabilities,
    ).toEqual([]);
    removed = true;
    await command("team_set_membership", { p_status: "removed" });
    for (const [name, args] of [
      ["team_access", { p_team_id: fixture.team }],
      [
        "web_session_state",
        { p_team_id: fixture.team, p_session_id: published[0].id },
      ],
    ] as const) {
      const response = await fetch(fixture.apiRoot + "/rest/v1/rpc/" + name, {
        method: "POST",
        headers: headers("viewer"),
        body: JSON.stringify(args),
      });
      expect(response.status).toBe(403);
    }
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "No accessible teams", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".shared-team")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Save team draft", exact: true }),
    ).toHaveCount(0);
  } finally {
    if (granted)
      await command("team_set_capability", {
        p_capability: "sessions.clock",
        p_enabled: false,
      });
    if (removed) await command("team_set_membership", { p_status: "active" });
  }
  expect(
    (await rpc("viewer", "team_access", { p_team_id: fixture.team }))
      .capabilities,
  ).toEqual(original.capabilities);
  const after = await rpc("viewer", "web_session_state", {
    p_team_id: fixture.team,
    p_session_id: published[0].id,
  });
  expect(after.session.accepted_snapshot_id).toBe(
    before.session.accepted_snapshot_id,
  );
  expect(after.document).toEqual(before.document);
  await page.reload();
  await expect(
    page.locator("summary").filter({ hasText: "Account and team · verified" }),
  ).toBeVisible();
});

test("manual completion confirmation waits for the pending draft save", async ({
  page,
}) => {
  await signed(page, "coach");
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Games", exact: true }).click();
  await page.getByRole("button", { name: "Record stats", exact: true }).click();
  await page.getByText("Add game", { exact: true }).click();
  await page
    .getByRole("textbox", { name: "Opponent", exact: true })
    .fill("TEST ONLY pending confirmation " + randomUUID().slice(0, 8));
  const created = page.waitForResponse((response) => response.url().endsWith("/rpc/stats_create_game"));
  await page.getByRole("button", { name: "Create team game", exact: true }).click();
  const game = await (await created).json();
  await page.getByRole("button", { name: "Enter stats", exact: true }).click();
  await page
    .getByRole("button", { name: "Open my draft", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Single player", exact: true })
    .click();
  await page.getByLabel("Assists", { exact: true }).fill("0");
  await page.getByText("Finish this stat sheet", { exact: true }).click();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let committed = false;
  await page.route(
    "**/rpc/stats_save_draft",
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      committed = true;
      await held;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await page
    .getByRole("button", { name: "Save team draft", exact: true })
    .click();
  try {
    await expect.poll(() => committed).toBe(true);
    await expect(
      page.getByRole("checkbox", {
        name: "I checked the game and the players included.",
        exact: true,
      }),
    ).toBeDisabled();
  } finally {
    release();
  }
  await expect(
    page.getByText("Saved to team. Not published yet.", { exact: true }),
  ).toBeVisible();
  const confirmation = page.getByRole("checkbox", {
    name: "I checked the game and the players included.",
    exact: true,
  });
  await expect(confirmation).toBeEnabled();
  await confirmation.check();
  const complete = page.getByRole("button", { name: "Complete player box scores", exact: true });
  await complete.click();
  await page.getByRole("button", { name: "Send for review", exact: true }).click();
  await expect(page.getByText("Waiting for review.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve & publish", exact: true }).click();
  await expect(page.getByText("Published to team.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enter stats", exact: true })).toHaveAttribute("aria-current", "page");
  const accepted = await rpc("coach", "web_results", { p_team_id: fixture.team, p_game_id: game.id });
  expect(accepted.versions.some((version: {dataset_type: string}) => version.dataset_type === "box_scores")).toBe(true);
});


test("recorder holds a bounded chart draft offline and reconciles before sending once", async ({ page, browser }) => {
  await signed(page);
  const title = "TEST ONLY offline chart " + randomUUID().slice(0, 8);
  const session = await createShared(page, "game", title);
  await assign(page);
  const recorder = await browser.newPage({ viewport: { width: 820, height: 670 } });
  await signed(recorder, "recorder");
  await recorder.getByRole("button", { name: "Games", exact: true }).click();
  const work = recorder.getByRole("region", { name: "Team work" });
  await expect(work).toBeVisible();
  const expand = work.getByRole("button", { name: "All assignments and reviews" });
  if (await expand.isVisible()) await expand.click();
  const assignment = work.getByRole("listitem").filter({ hasText: title });
  await assignment.getByRole("button", { name: "Open assigned game chart" }).click();
  await expect(recorder.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await recorder.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await recorder.getByText("Private scratch notes", { exact: true }).click();
  await recorder.getByRole("textbox", { name: "Scratch note" }).fill("TEST ONLY held note");
  await recorder.getByRole("button", { name: "Hold note" }).click();
  await expect(recorder.getByRole("list", { name: "Held scratch notes" })).toContainText("TEST ONLY held note");
  await recorder.getByText("Private scratch notes", { exact: true }).click();
  await recorder.context().setOffline(true);
  for (const result of ["Make", "Miss"]) {
    await recorder.getByRole("img", { name: /Schematic court/ }).click({ position: { x: 130, y: 150 } });
    await recorder.getByRole("button", { name: result, exact: true }).click();
  }
  await expect(recorder.getByText(/Entries held on this tab for your account/)).toBeVisible();
  const before = await rpc("owner", "web_session_state", { p_team_id: fixture.team, p_session_id: session });
  expect(before.document.session.changes).toHaveLength(0);
  await recorder.context().setOffline(false);
  const writes: string[] = [];
  recorder.on("request", (request) => {
    if (request.url().endsWith("/rpc/web_session_command")) writes.push(request.postDataJSON()?.p_operation_id);
  });
  await expect(recorder.getByRole("button", { name: "Check change status" })).toBeEnabled();
  await recorder.getByRole("button", { name: "Check change status" }).click();
  await expect(recorder.getByRole("button", { name: "Send held entries" })).toBeVisible();
  expect(writes).toHaveLength(0);
  await recorder.getByRole("button", { name: "Send held entries" }).click();
  await expect(recorder.getByText(/Saved to team/)).toBeVisible();
  const after = await rpc("owner", "web_session_state", { p_team_id: fixture.team, p_session_id: session });
  expect(after.document.session.changes).toHaveLength(2);
  expect(writes).toHaveLength(1);

  await recorder.context().setOffline(true);
  await recorder.getByRole("img", { name: /Schematic court/ }).click({ position: { x: 130, y: 150 } });
  await recorder.getByRole("button", { name: "Make", exact: true }).click();
  await recovery(page);
  const refreshed = page.waitForResponse((r) => r.url().endsWith("/rpc/web_session_state"));
  await page.getByRole("button", { name: "Reload saved entries", exact: true }).click();
  expect((await refreshed).ok()).toBe(true);
  await assign(page, "owner");
  await recorder.context().setOffline(false);
  await recorder.getByRole("button", { name: "Check change status" }).click();
  await recorder.getByRole("button", { name: "Send held entries" }).click();
  await expect(recorder.getByText(/chart or its assignment changed/)).toBeVisible();
  expect(writes).toHaveLength(1);
  const retained = await rpc("owner", "web_session_state", { p_team_id: fixture.team, p_session_id: session });
  expect(retained.document.session.changes).toHaveLength(2);

  await recorder.evaluate(({ url, next }) => {
    window.name = "teamstats-test-account-switched";
    localStorage.setItem("teamstats-web-auth:" + url, JSON.stringify(next));
  }, { url: fixture.apiRoot, next: fixture.actors.viewer.session });
  await recorder.reload();
  await chooseTeam(recorder);
  await recorder.getByRole("button", { name: "Games", exact: true }).click();
  await expect(recorder.getByText("Check an unconfirmed save")).toHaveCount(0);
  await expect(recorder.getByText("TEST ONLY held note")).toHaveCount(0);
  await expect(recorder.getByText(/chart or its assignment changed/)).toHaveCount(0);
  await recorder.close();
});

test("a signed recorder reopens their assigned practice hoop and sees one held change", async ({ page, browser }) => {
  await signed(page);
  const title = "TEST ONLY hoop shortcut " + randomUUID().slice(0, 8);
  const practice = await createShared(page, "practice", title);
  await assign(page);
  const recorder = await browser.newPage({ viewport: { width: 1024, height: 650 }, hasTouch: true });
  // Isolate this new practice in the list; keep claims, authority and state on the signed service.
  await recorder.route((url) => url.pathname === "/rest/v1/web_sessions" && url.searchParams.get("select") === "*", async (route) => {
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    const rows = (await response.json()) as { id: string }[];
    await route.fulfill({ response, json: rows.filter((row) => row.id === practice) });
  });
  await signed(recorder, "recorder");
  await openShared(recorder, title);
  await recorder.getByRole("button", { name: "Record at a hoop" }).tap();
  await recorder.getByRole("checkbox", { name: /Player A/ }).check();
  await recorder.getByRole("button", { name: "Start rotation 1" }).tap();
  await expect(recorder.getByText(/Hoop 1 is ready/)).toBeVisible();
  await recorder.getByRole("button", { name: "Back to practice", exact: true }).tap();
  await recorder.getByRole("button", { name: "Back to practices", exact: true }).tap();
  await recorder.getByRole("button", { name: new RegExp("Open assigned hoop 1.*" + title) }).tap();
  await expect(recorder.getByText("Recording station · Hoop 1", { exact: true })).toBeVisible();
  const make = recorder.getByRole("button", { name: /Make for .*Player A/ });
  await make.tap();
  await expect(recorder.getByText("Hoop 1 · 1 change held on this tab.")).toBeVisible();
  const before = await make.boundingBox();
  await recorder.getByRole("button", { name: /Miss for .*Player A/ }).tap();
  await expect(recorder.getByText("1 made · 1 missed")).toBeVisible();
  expect(before).not.toBeNull();
  await recorder.touchscreen.tap(before!.x + before!.width / 2, before!.y + before!.height / 2);
  await expect(recorder.getByText("2 made · 1 missed")).toBeVisible();
  await recorder.getByRole("button", { name: "Undo", exact: true }).tap();
  await expect(recorder.getByText("1 made · 1 missed")).toBeVisible();
  await recorder.getByRole("button", { name: "Save hoop to practice" }).tap();
  await expect(recorder.getByText(/^Hoop 1 saved to practice/)).toBeVisible();
  await recorder.getByRole("button", { name: "Back to practice", exact: true }).tap();
  await recorder.getByRole("button", { name: "Back to practices", exact: true }).tap();
  const next = recorder.getByRole("region", { name: "Next practice" });
  await expect(next).toContainText(title);
  await next.getByRole("button", { name: "Open next practice" }).tap();
  await expect(recorder.getByRole("button", { name: "Record at a hoop" })).toBeVisible();
  await expect(recorder.getByText("Recording station · Hoop 1", { exact: true })).toHaveCount(0);
  await recorder.getByRole("button", { name: "Back to practices", exact: true }).tap();
  await recorder.getByRole("button", { name: new RegExp("Open assigned hoop 1.*" + title) }).tap();
  await expect(recorder.getByText("Recording station · Hoop 1", { exact: true })).toBeVisible();
  await recorder.close();
});

test("recovering a confirmed free-throw correction leaves the next attempt a new shot", async ({ page }) => {
  await signed(page);
  const session = await createShared(page, "game", "TEST ONLY recovered correction " + randomUUID().slice(0, 8));
  const capture = page.getByRole("heading", { name: "Record a field goal" });
  const status = page.locator(".capture-save");
  const missed = page.getByRole("button", { name: "Free throw missed", exact: true });
  const made = page.getByRole("button", { name: "Free throw made", exact: true });
  const shooter = page.getByRole("group", { name: "Quick player selection" })
    .getByRole("button", { name: /Player B/ });
  await shooter.click();
  await missed.click();
  await expect(status.getByRole("status")).toContainText("Saved to team");
  const original = await rpc("owner", "web_session_state", { p_team_id: fixture.team, p_session_id: session });
  const first = original.document.session.changes[0].after;
  await page.locator(".observation").filter({ hasText: "FT miss" }).getByRole("button", { name: "Correct", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Correct recorded event" })).toBeVisible();

  let writes = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/rpc/web_session_command") && request.postDataJSON()?.p_action === "save") writes++;
  });
  await page.route("**/rpc/web_session_command", async (route) => {
    expect(route.request().postDataJSON().p_action).toBe("save");
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort("failed");
  }, { times: 1 });
  await made.click();
  await expect(status.getByRole("status")).toContainText("Save unconfirmed");
  await expect(page.getByRole("heading", { name: "Correct recorded event" })).toBeVisible();
  await status.getByRole("button", { name: "Check change status" }).click();
  await expect(status.getByRole("status")).toContainText("Saved to team");
  expect(writes).toBe(1);
  await expect(capture).toBeVisible();
  await expect(shooter).toHaveAttribute("aria-pressed", "true");

  await missed.click();
  await expect(status.getByRole("status")).toContainText("Saved to team");
  const saved = await rpc("owner", "web_session_state", { p_team_id: fixture.team, p_session_id: session });
  const changes = saved.document.session.changes;
  expect(changes).toHaveLength(3);
  expect(writes).toBe(2);
  expect(changes[1].after).toMatchObject({ id: first.id, playerID: first.playerID, clock: first.clock, made: true });
  expect(changes[2].after).toMatchObject({ playerID: first.playerID, made: false });
  expect(changes[2].after.id).not.toBe(first.id);
  expect(saved.session.clock_revision).toBe(original.session.clock_revision);
});

for (const exit of ["cancel", "recover"] as const) {
  test(`copied practice ${exit} does not seed the next blank practice`, async ({ page }) => {
    await signed(page);
    const sourceTitle = "TEST ONLY source plan " + randomUUID().slice(0, 8);
    await createShared(page, "practice", sourceTitle);
    await page.getByLabel("Sets, rotations, baskets and collector responsibility", { exact: true }).fill("TEST ONLY copied protocol");
    await page.getByRole("combobox", { name: "Add drill", exact: true }).selectOption("custom");
    await page.getByLabel("Drill name", { exact: true }).fill("TEST ONLY copied drill");
    await page.getByRole("button", { name: "Save team draft", exact: true }).click();
    await page.getByRole("button", { name: "Share saved builder plan", exact: true }).click();
    await expect(page.getByText("Plan shared with the team. Practice results are separate.")).toBeVisible();

    const requests: { p_session_id: string; p_document: { session: ReturnType<typeof newSession> } }[] = [];
    const isCreate = (request: import("@playwright/test").Request) =>
      request.url().endsWith("/rpc/web_session_command") && request.postDataJSON()?.p_action === "create";
    page.on("request", (request) => { if (isCreate(request)) requests.push(request.postDataJSON()); });
    await page.getByRole("button", { name: "Copy plan to a new practice", exact: true }).click();
    const name = page.getByRole("textbox", { name: "Practice name", exact: true });
    const addPractice = page.getByText("Add practice", { exact: true });
    const cancelCopy = page.getByRole("button", { name: "Cancel copy", exact: true });
    await expect(name).toHaveValue("Copy of " + sourceTitle);

    if (exit === "cancel") {
      await cancelCopy.click();
      await expect(addPractice).toBeFocused();
      expect(requests).toHaveLength(0);
    } else {
      await page.route("**/rpc/web_session_command", async (route) => {
        expect(isCreate(route.request())).toBe(true);
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort("failed");
      }, { times: 1 });
      await page.getByRole("button", { name: "Create team practice", exact: true }).click();
      await expect(page.getByText("Save unconfirmed.", { exact: true })).toBeVisible();
      await expect(cancelCopy).toBeDisabled();
      await page.getByRole("button", { name: "Check change status", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Copy of " + sourceTitle, exact: true })).toBeVisible();
      expect(requests).toHaveLength(1);
      const copied = await rpc("owner", "web_session_state", {
        p_team_id: fixture.team, p_session_id: requests[0].p_session_id,
      });
      expect(copied.document.session.plan).toMatchObject([{ name: "TEST ONLY copied drill" }]);
      expect(copied.document.session.protocol).toBe("TEST ONLY copied protocol");
      await page.getByRole("button", { name: "Back to practices", exact: true }).click();
    }

    if (!(await name.isVisible())) await addPractice.press("Enter");
    await expect(name).toHaveValue("");
    await expect(page.getByText(/Copied builder drills and instructions/)).toHaveCount(0);
    if (exit === "cancel") {
      await openShared(page, sourceTitle);
      await page.getByRole("button", { name: "Copy plan to a new practice", exact: true }).click();
      await name.fill("TEST ONLY manually edited title");
      await cancelCopy.click();
      if (!(await name.isVisible())) await addPractice.press("Enter");
      await expect(name).toHaveValue("TEST ONLY manually edited title");
      expect(requests).toHaveLength(0);
    }
    const plainTitle = "TEST ONLY blank practice " + randomUUID().slice(0, 8);
    await name.fill(plainTitle);
    await page.getByRole("button", { name: "Create team practice", exact: true }).click();
    await expect(page.getByRole("heading", { name: plainTitle, exact: true })).toBeVisible();
    expect(requests).toHaveLength(exit === "cancel" ? 1 : 2);
    expect(requests.at(-1)?.p_document.session).toMatchObject({ title: plainTitle, plan: [], protocol: "" });
  });
}

test("signed planned shooting keeps held work on its occurrence and publishes 12 and 25 minute charts", async ({ page, browser }) => {
  test.setTimeout(120000);
  await signed(page);
  const title = "TEST ONLY timed shooting " + randomUUID().slice(0, 8);
  const practiceID = await createShared(page, "practice", title);
  const template = page.getByRole("combobox", { name: "Add drill", exact: true });
  await template.selectOption({ label: "12 minute shooting" });
  await template.selectOption({ label: "25 minute shooting" });
  await page.getByRole("button", { name: "Save team draft", exact: true }).click();
  await expect(page.getByText(/Saved to team/)).toBeVisible();

  const args = { p_team_id: fixture.team, p_session_id: practiceID };
  const planned = await rpc("owner", "web_session_state", args);
  const [short, long] = planned.document.session.plan;
  expect([short, long]).toMatchObject([
    { name: "12 minute shooting", minutes: "12" },
    { name: "25 minute shooting", minutes: "25" },
  ]);
  const player = planned.document.session.players[0];
  const start = async (name: string) => {
    await page.getByRole("button", { name: "Record " + name, exact: true }).click();
    await page.getByRole("checkbox", { name: new RegExp(player.name) }).check();
    await page.getByRole("button", { name: "Start rotation 1", exact: true }).click();
    await expect(page.getByRole("button", { name: "Make for " + player.name, exact: true })).toBeEnabled();
  };
  const make = page.getByRole("button", { name: "Make for " + player.name, exact: true });
  const miss = page.getByRole("button", { name: "Miss for " + player.name, exact: true });
  const save = page.getByRole("button", { name: "Save hoop to practice", exact: true });
  const back = page.getByRole("button", { name: "Back to practice", exact: true });
  const spots = page.getByRole("group", { name: "Shooting location" });
  const finishTurn = async (last: boolean) => {
    await page.getByRole("button", { name: "Next shooter", exact: true }).click();
    await page.getByRole("button", { name: last ? "Finish drill" : "Next rotation", exact: true }).click();
  };
  const perimeterRounds = [
    ["Right corner three", "Right elbow three"],
    ["Right elbow three", "Top of key three"],
    ["Top of key three", "Left elbow three"],
    ["Left elbow three", "Left corner three"],
  ];
  // The perimeter sequence starts at the right spot even though the left button comes first.
  await start("25 minute shooting");
  await make.click();
  await miss.click();
  await back.click();
  await page.getByRole("button", { name: "Record 12 minute shooting", exact: true }).click();
  await expect(page.getByText("25 minute shooting · Drill 2", { exact: true })).toBeVisible();
  await expect(page.getByText(/2 changes held on this tab/)).toBeVisible();
  await save.click();
  await expect(save).toHaveAttribute("aria-disabled", "true");
  const held = await rpc("owner", "web_session_state", args);
  const attempted = (row: { values: { attempts?: string } }) => row.values.attempts === "1";
  expect(held.document.session.observations.filter(attempted).map((row: { note: string }) => row.note)).toEqual([
    `Hoop 1 / Drill ${long.id} / 25 · 1 · Right elbow`,
    `Hoop 1 / Drill ${long.id} / 25 · 1 · Right short corner`,
  ]);
  await finishTurn(false);
  for (let index = 1; index < 7; index++) {
    const pair = perimeterRounds[index - 3];
    if (pair) {
      const [right, left] = pair;
      await expect(spots.getByRole("button")).toHaveText([left, right]);
      const buttons = await spots.getByRole("button").all();
      const [leftBounds, rightBounds] = await Promise.all(buttons.map((button) => button.boundingBox()));
      expect(leftBounds!.x + leftBounds!.width).toBeLessThanOrEqual(rightBounds!.x);
      await expect(spots.getByRole("button", { name: right, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
    await make.click();
    if (pair) await expect(spots.getByRole("button", { name: pair[1], exact: true })).toHaveAttribute("aria-pressed", "true");
    await miss.click();
    await finishTurn(index === 6);
  }
  await save.click();
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await back.click();

  await page.getByRole("button", { name: "Record 25 minute shooting", exact: true }).click();
  await page.getByText("Recording station · Hoop 1 · 25 minute shooting", { exact: true }).click();
  await page.getByRole("combobox", { name: "Hoop", exact: true }).selectOption("Hoop 2");
  const secondPlayer = planned.document.session.players[1];
  await page.getByRole("checkbox", { name: new RegExp(secondPlayer.name) }).check();
  await page.getByRole("button", { name: "Start rotation 1", exact: true }).click();
  await page.getByRole("button", { name: "Make for " + secondPlayer.name, exact: true }).click();
  for (let index = 0; index < 7; index++) await finishTurn(index === 6);
  await save.click();
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await back.click();

  await start("12 minute shooting");
  for (let index = 0; index < 4; index++) {
    if (index === 3) await expect(spots).toHaveText("Top of the key · 3PT");
    await make.click();
    await finishTurn(index === 3);
  }
  await save.click();
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await back.click();

  const saved = await rpc("owner", "web_session_state", args);
  const shots = saved.document.session.observations.filter(attempted);
  expect(shots.filter((row: {note: string}) => row.note.startsWith("Hoop 1 / Drill " + long.id + " / 25 · "))).toHaveLength(14);
  expect(shots.filter((row: {note: string}) => row.note.startsWith("Hoop 2 / Drill " + long.id + " / 25 · "))).toHaveLength(1);
  expect(shots.filter((row: {note: string}) => row.note.startsWith("Hoop 1 / Drill " + short.id + " / 12 · "))).toHaveLength(4);

  await page.getByRole("button", { name: "Share saved builder plan", exact: true }).click();
  await expect(page.getByText("Plan shared with the team. Practice results are separate.")).toBeVisible();
  await page.getByRole("button", { name: "Copy plan to a new practice", exact: true }).click();
  const copiedResponse = page.waitForResponse((response) => response.url().endsWith("/rpc/web_session_command") && response.request().postDataJSON()?.p_action === "create");
  await page.getByRole("button", { name: "Create team practice", exact: true }).click();
  const copy = (await (await copiedResponse).json()).document.session;
  expect(copy.plan.map((row: { name: string }) => row.name)).toEqual([short.name, long.name]);
  expect(copy.plan.map((row: { id: string }) => row.id)).not.toEqual([short.id, long.id]);
  expect(copy.observations).toEqual([]);
  await page.getByRole("button", { name: "Back to practices", exact: true }).click();
  await openShared(page, title);

  expect((await rpc("viewer", "web_session_state", args)).document).toBeNull();
  await page.getByRole("button", { name: "Send for review", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /Waiting for review/ })).toBeVisible();
  const reviewer = await browser.newPage();
  await signed(reviewer, "reviewer");
  await openShared(reviewer, title);
  reviewer.on("dialog", (dialog) => dialog.accept());
  await reviewer.getByRole("button", { name: "Approve & publish", exact: true }).click();
  await expect(reviewer.getByRole("status").filter({ hasText: /Published to team/ })).toBeVisible();
  expect((await rpc("viewer", "web_session_state", args)).document_scope).toBe("accepted");

  const viewer = await browser.newPage();
  await signed(viewer, "viewer");
  await openShared(viewer, title);
  for (const [name, teamTotal, playerTotal, chartLocation] of [
    ["25 minute shooting · Drill 2", "8 made · 7 missed · 15 attempts", "7 made · 7 missed · 14 attempts", "Left corner three"],
    ["12 minute shooting · Drill 1", "4 made · 0 missed · 4 attempts", "4 made · 0 missed · 4 attempts", "Top of the key"],
  ]) {
    await viewer.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "View shooting results" }).click();
    await expect(viewer.getByText("Team total: " + teamTotal, { exact: true })).toBeVisible();
    await expect(viewer.getByText(playerTotal, { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: "View shot chart for " + player.name, exact: true }).click();
    const chart = viewer.getByRole("table", { name: "All attempts by shooting spot" });
    await expect(chart.getByRole("rowheader", { name: chartLocation, exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: "Back to totals", exact: true }).click();
  }
});

test("one staff Save shares manual game stats with a separate player and keeps corrections editable", async ({ page, browser }) => {
  safeFixture();
  const game = randomUUID();
  const title = "TEST ONLY one-save game " + game.slice(0, 8);
  await rpc("manager", "stats_create_game", { p_team_id: fixture.team, p_game_id: game,
    p_date: "2037-01-01", p_opponent: title, p_home_away: "home", p_game_type: "regularSeason" });
  async function openGame(target: Page, role: "manager" | "viewer") {
    await target.addInitScript(({ api, key, session }) => {
      localStorage.setItem("teamstats-web-public-config", JSON.stringify({url: api, key}));
      localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify(session));
    }, {api: fixture.apiRoot, key: fixture.publishableKey, session: fixture.actors[role].session});
    await target.goto("/#team/" + fixture.team + "/" + (role === "manager" ? "review/" : "game/") + game);
  }
  await openGame(page, "manager");
  await page.getByRole("button", {name:"Enter stats",exact:true}).click();
  await page.getByRole("button", {name:"Open stat sheet",exact:true}).click();
  await page.getByRole("button", {name:"Single player",exact:true}).click();
  const assists = page.getByLabel("Assists", {exact:true});
  await assists.fill("4");
  await page.getByRole("button",{name:"Save",exact:true}).click();
  await expect(page.getByText("Saved. The team can see these stats.", {exact:true})).toBeVisible();
  const player = await browser.newPage();
  await openGame(player, "viewer");
  await expect(player.getByLabel("Results game")).toHaveValue(game);
  const coverage = player.getByText("Stat coverage", {exact:true});
  await coverage.click();
  const total = player.getByRole("row", {name:/^Assists /}).getByRole("cell").first();
  await expect(total).toHaveText("4");
  await expect(player.getByRole("button", {name:"Enter stats",exact:true})).toHaveCount(0);
  await assists.fill("7");
  let writes = 0;
  await page.route("**/rpc/web_save_game_stats", async route => {
    expect((await route.fetch()).ok()).toBe(true); writes++;
    await route.abort("failed");
  }, {times:1});
  await page.getByRole("button", {name:"Save",exact:true}).click();
  await page.getByRole("button", {name:"Check save status",exact:true}).click();
  await expect(page.getByText(/The expected change was saved/)).toBeVisible();
  expect(writes).toBe(1);
  await player.reload();
  await coverage.click();
  await expect(total).toHaveText("7");
  await player.close();
});
