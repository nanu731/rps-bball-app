import { test, expect, type Page } from "@playwright/test";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { goToTeamPage, openTeamMenu, teamSections } from "./team-navigation";
const path = process.env.TEAMSTATS_FINISHED_FIXTURE ?? "";
const fixture =
  path && existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
const load = (name: string) =>
  JSON.parse(readFileSync(join(dirname(path), name), "utf8"));
const filesGateway =
  process.env.TEAMSTATS_LOCAL_FILES_GATEWAY ?? "http://127.0.0.1:55878";
const filesRelay =
  process.env.TEAMSTATS_LOCAL_FILES_RELAY ?? "http://127.0.0.1:55880/functions/v1/teamstats-files";
if (fixture && (!fixture.syntheticOnly ||
  [fixture.apiRoot, filesGateway, filesRelay].some(url => new URL(url).hostname !== "127.0.0.1")))
  throw Error("Synthetic loopback fixtures and file services required");

test.use({ actionTimeout: 10000 });
test.skip(!fixture, "Requires private signed local synthetic team fixture.");
test.beforeEach(({ baseURL }) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Synthetic loopback web app required");
});
async function signed(
  page: Page,
  role: string,
  gateway = filesGateway,
) {
  await page.addInitScript(
    ({ f, role, filesGateway }) => {
      localStorage.setItem(
        "teamstats-web-public-config",
        JSON.stringify({
          url: f.apiRoot,
          key: f.publishableKey,
          filesGateway,
        }),
      );
      localStorage.setItem(
        "teamstats-web-auth:" + f.apiRoot,
        JSON.stringify(f.actors[role].session),
      );
    },
    { f: fixture, role, filesGateway: gateway },
  );
  await page.goto("/");
  const nav = await openTeamMenu(page);
  await expect(nav.getByRole("button")).toHaveText([...teamSections]);
  await expect(nav.getByRole("button", { name: "Announcements", exact: true })).toHaveAttribute("aria-current", "page");

}
async function openPlanPractice(page: Page) {
  const date = load("plan-journey.local.json").date ?? "2037-02-01";
  await goToTeamPage(page, "Practices");
  await page.getByRole("region", { name: "Team practices" })
    .getByRole("button", { name: /Open practice/ })
    .filter({ has: page.locator(`time[datetime="${date}"]`) })
    .click();
}

async function plans(role = "player") {
  const reply = await fetch(fixture.apiRoot + "/rest/v1/rpc/web_plan_list", {
    method: "POST",
    headers: {
      ...fileHeaders(role),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      p_team_id: fixture.team,
      p_practice_id: load("plan-journey.local.json").practice,
    }),
  });
  if (!reply.ok) throw Error("Synthetic plan fixture read failed");
  return (await reply.json()) as { revision: number; pdf_version_id: string | null; operation_id: string | null }[];
}
async function screenshot(page: Page, name: string) {
  const root = process.env.TEAMSTATS_EVIDENCE;
  if (root) {
    mkdirSync(root, { recursive: true });
    await page.screenshot({ path: join(root, name + ".png"), fullPage: true });
  }
}
test("player opens independently shared PDF and retained history without editing controls", async ({
  page,
}) => {
  const current = (await plans())[0].revision;
  await signed(page, "player");
  await openPlanPractice(page);
  await page.getByText("Saved plans and attachments", { exact: true }).click();
  const section = page.locator(".shared-practice-plan");
  await expect(
    section.getByText("Current shared plan", { exact: false }),
  ).toBeVisible();
  await expect(
    section.getByText("Upload a practice plan PDF", { exact: true }),
  ).toHaveCount(0);
  await section
    .getByRole("button", { name: "Open PDF version " + current, exact: true })
    .click();
  await expect(
    section.locator("iframe[title='Shared practice plan PDF']"),
  ).toHaveAttribute("src", /^blob:/);
  await section
    .locator("summary")
    .filter({ hasText: "Earlier shared plans" })
    .click();
  await section
    .getByRole("button", { name: "Open PDF version 2", exact: true })
    .click();
  await expect(
    section.getByText("TEST ONLY synthetic instructions", { exact: true }),
  ).toBeVisible();
  await screenshot(page, "player-retained-plan");
});

function fileHeaders(role: string) {
  return {
    apikey: fixture.publishableKey,
    Authorization: "Bearer " + fixture.actors[role].session.access_token,
  };
}

// Set up the receipt a prior browser would have retained, using the real signed
// reservation and Storage endpoints. No new-upload control is available in the archive.
async function legacyReservation(storeBytes: boolean) {
  const { practice, resource, revision } = load("plan-journey.local.json");
  const role = "manager";
  const headers = fileHeaders(role);
  const resourceReply = await fetch(
    `${fixture.apiRoot}/rest/v1/file_resources?select=published_version_id&id=eq.${resource}`,
    { headers },
  );
  expect(resourceReply.ok).toBe(true);
  const [{ published_version_id: base }] = await resourceReply.json();
  const pdf = readFileSync(join(dirname(path), "../pdf-spike/fixtures/valid.pdf"));
  const operation = randomUUID();
  const title = "TEST ONLY legacy upload " + operation.slice(0, 8);
  const reserve = await fetch(fixture.apiRoot + "/rest/v1/rpc/file_reserve", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_team_id: fixture.team,
      p_kind: "practice_plan",
      p_resource_id: resource,
      p_target_id: practice,
      p_operation_id: operation,
      p_declared_bytes: pdf.length,
      p_title: title,
      p_base_published_version_id: base,
    }),
  });
  expect(reserve.ok, `Signed test reservation returned ${reserve.status}`).toBe(true);
  const { id: version } = await reserve.json();
  if (storeBytes) {
    const stored = await fetch(`${filesGateway}/uploads/${operation}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/pdf" },
      body: new Uint8Array(pdf),
    });
    expect(stored.ok).toBe(true);
    expect(await stored.json()).toMatchObject({ id: version, status: "ready" });
  }
  return {
    operation, version, resource, base, title, bytes: pdf.length,
    teamSave: { operation: randomUUID(), revision },
  };
}

type LegacyReservation = Awaited<ReturnType<typeof legacyReservation>>;
type RecoveryTicket = Omit<LegacyReservation, "teamSave" | "version"> &
  Partial<Pick<LegacyReservation, "teamSave" | "version">>;

async function openRecovery(page: Page, ticket: RecoveryTicket) {
  const { practice } = load("plan-journey.local.json");
  const storageKey = `teamstats-plan:${encodeURIComponent(fixture.apiRoot)}:${fixture.team}:${fixture.actors.manager.id}:${practice}:upload`;
  await page.addInitScript(({ storageKey, ticket }) => {
    // Retain the same tab's receipt on the first load, including on a fresh test retry.
    if (!sessionStorage.getItem("test-only-legacy-receipt-seeded")) {
      sessionStorage.setItem(storageKey, JSON.stringify(ticket));
      sessionStorage.setItem("test-only-legacy-receipt-seeded", "yes");
    }
  }, { storageKey, ticket });
  await signed(page, "manager");
  await openPlanPractice(page);
  await page.getByText("Recover practice plan", { exact: true }).click();
  const panel = page.locator(".shared-practice-plan");
  await panel.getByText("Upload a practice plan PDF", { exact: true }).click();
  return { panel, storageKey };
}

test("staff can inspect the PDF archive and have no new-upload controls without a recovery receipt", async ({ page }) => {
  await signed(page, "owner");
  await openPlanPractice(page);
  await page.getByText("Saved plans and attachments", { exact: true }).click();
  const panel = page.locator(".shared-practice-plan");
  await expect(panel.getByRole("button", { name: /Open PDF version/ })).toBeVisible();
  await expect(panel.getByText("Upload a practice plan PDF", { exact: true })).toHaveCount(0);
});

for (const shareIntent of [true, false]) {
  test(`reconcile a stored legacy PDF ${shareIntent ? "using its original share intent" : "before explicit sharing"}`, async ({ page, browser }) => {
    const ticket = await legacyReservation(true);
    const current = (await plans())[0].revision;
    const { teamSave, ...unshared } = ticket;
    const { panel, storageKey } = await openRecovery(page, shareIntent ? ticket : unshared);
    const mutations: string[] = [];
    page.on("request", request => {
      if (request.method() === "POST" && request.url().includes("/uploads/"))
        mutations.push(new URL(request.url()).pathname);
    });
    await panel.getByRole("button", { name: "Check PDF upload status" }).click();
    if (!shareIntent) {
      const draft = panel.getByRole("region", { name: "Validated PDF draft" }).filter({ hasText: ticket.title });
      await expect(draft).toBeVisible();
      expect((await plans())[0].revision).toBe(current);
      await draft.getByRole("button", { name: "Save PDF to team", exact: true }).click();
    }
    await expect.poll(async () => (await plans("manager"))[0]).toMatchObject({
      revision: current + 1, pdf_version_id: ticket.version,
      ...(shareIntent ? { operation_id: teamSave.operation } : {}),
    });
    expect((await plans())[0].operation_id).toBeNull();
    expect(mutations).toEqual([new URL(`${filesGateway}/uploads/${ticket.operation}/reconcile`).pathname]);
    expect(await page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBeNull();

    const viewer = await browser.newPage();
    try {
      await signed(viewer, "player");
      await openPlanPractice(viewer);
      await viewer.getByText("Saved plans and attachments", { exact: true }).click();
      await viewer.getByRole("button", { name: "Open PDF version " + (current + 1), exact: true }).click();
      await expect(viewer.locator("iframe[title='Shared practice plan PDF']")).toHaveAttribute("src", /^blob:/);
    } finally {
      await viewer.close();
    }
  });
}

test("a legacy upload confirmed absent clears only the local recovery marker", async ({ page }) => {
  const ticket = await legacyReservation(false);
  const current = (await plans())[0].revision;
  const { panel, storageKey } = await openRecovery(page, ticket);
  await panel.getByRole("button", { name: "Check PDF upload status" }).click();
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBeNull();
  const response = await fetch(
    `${fixture.apiRoot}/rest/v1/file_resource_versions?select=id,status&operation_id=eq.${ticket.operation}`,
    { headers: fileHeaders("manager") },
  );
  expect(response.ok).toBe(true);
  expect(await response.json()).toEqual([{ id: ticket.version, status: "uploading" }]);
  expect((await plans())[0].revision).toBe(current);
});

test("a conflicting legacy reservation cannot replace its original signed operation", async ({ page }) => {
  const ticket = await legacyReservation(false);
  const { version, ...unresolved } = ticket;
  try {
    const { panel, storageKey } = await openRecovery(page, { ...unresolved, bytes: unresolved.bytes + 1 });
    const conflict = page.waitForResponse(response => response.url().endsWith("/rpc/file_reserve"));
    await panel.getByRole("button", { name: "Retry same upload reservation" }).click();
    expect((await conflict).status()).toBe(409);
    await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), storageKey)).toBeNull();
    const response = await fetch(
      `${fixture.apiRoot}/rest/v1/file_resource_versions?select=id,status&operation_id=eq.${ticket.operation}`,
      { headers: fileHeaders("manager") },
    );
    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual([{ id: version, status: "uploading" }]);
  } finally {
    const absent = await fetch(`${filesGateway}/uploads/${ticket.operation}/reconcile`, {
      method: "POST",
      headers: fileHeaders("manager"),
    });
    expect(await absent.json()).toMatchObject({ error: "upload_not_stored_start_new_operation" });
  }
});

for (const width of [390, 1024, 1440])
  test(`published season results preserve missingness and weighted ratios at ${width}px`, async ({
    page,
  }) => {
    const season = load("results-journey.local.json");
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({
      colorScheme: width === 1024 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await signed(page, "player");
    await goToTeamPage(page, "Games");
    await page.getByRole("button", { name: "Season", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Season", exact: true })
      .selectOption(season.season);
    await page.getByText("Which stats are included?", { exact: true }).click();
    await expect(
      page
        .getByRole("region", { name: "Published shooting percentages" })
        .getByText("30.0%", { exact: true }),
    ).toBeVisible();
    const row = page.getByRole("row").filter({
      has: page.getByRole("rowheader", { name: "Assists", exact: true }),
    });
    await expect(row).toContainText("Entered-data subtotal");
    await expect(row).toContainText("1 of 2 games");
    await page
      .getByRole("combobox", { name: "Player", exact: true })
      .selectOption(season.player);
    await expect(
      page
        .getByRole("region", { name: "Published shooting percentages" })
        .getByText("30.0%", { exact: true }),
    ).toBeVisible();
    if (width === 390)
      await page.addStyleTag({ content: "html {font-size:24px !important}" });
    await page
      .getByRole("heading", { name: "Shot charts", exact: true })
      .scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (width === 390) {
      const ledger = page.getByRole("region", {
        name: "Player box score",
        exact: true,
      });
      await page
        .getByRole("button", {
          name: "Scroll Player box score right",
          exact: true,
        })
        .click();
      await expect
        .poll(() => ledger.evaluate((el) => el.scrollLeft))
        .toBeGreaterThan(0);
      expect(
        await ledger.evaluate((el) => getComputedStyle(el).scrollbarWidth),
      ).toBe("none");
    }
    await screenshot(page, "season-results-" + width);
    if (width === 390) {
      await goToTeamPage(page, "Roster");
      await expect(
        page.getByRole("heading", { name: "Roster", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Add player", exact: true }),
      ).toHaveCount(0);
      await goToTeamPage(page, "Games");
      await expect(page.locator(".published-results")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Review & history", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Enter stats", exact: true }),
      ).toHaveCount(0);
    }
  });

test("actual local Edge relay supports browser preflight and verified PDF viewing", async ({
  page,
}) => {
  const current = (await plans())[0].revision;
  await signed(
    page,
    "player",
    filesRelay,
  );
  await openPlanPractice(page);
  await page.getByText("Saved plans and attachments", { exact: true }).click();
  await page
    .getByRole("button", { name: "Open PDF version " + current, exact: true })
    .click();
  await expect(
    page.locator("iframe[title='Shared practice plan PDF']"),
  ).toHaveAttribute("src", /^blob:/);
});
test("responsive sign-in has one rendered root and reachable primary action", async ({
  page,
}) => {
  await page.addInitScript(
    (f) =>
      localStorage.setItem(
        "teamstats-web-public-config",
        JSON.stringify({ url: f.apiRoot, key: f.publishableKey }),
      ),
    fixture,
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Team", exact: true }).click();
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({
      colorScheme: width === 1024 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await expect(page.locator(".sign-in-page")).toHaveCount(1);
    await expect(page.locator(".brand-header")).toHaveCount(1);
    const action = page
      .getByRole("button", { name: "Sign in", exact: true })
      .last();
    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width === 390)
      expect(
        (await action.boundingBox())!.y + (await action.boundingBox())!.height,
      ).toBeLessThanOrEqual(844);
    expect(
      await page
        .locator(".skip")
        .evaluate((el) => el.getBoundingClientRect().bottom),
    ).toBeLessThanOrEqual(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await screenshot(page, "final-signin-" + width);
    if (process.env.TEAMSTATS_EVIDENCE)
      await page.screenshot({
        path: join(
          process.env.TEAMSTATS_EVIDENCE,
          `signin-viewport-${width}.png`,
        ),
        fullPage: false,
      });
  }
});

test("unconfirmed season creation retains its identity across navigation until authoritative readback", async ({
  page,
}) => {
  await signed(page, "owner");
  await goToTeamPage(page, "Settings");
  await expect(page.getByRole("button", { name: "Signup requests", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Game seasons", exact: true }).click();
  await expect(page.getByLabel("Season name")).toBeAttached();
  const newSeason = page.locator("summary").filter({hasText: /^New season$/});
  if (await newSeason.count()) await newSeason.click();
  const name = "TEST ONLY season recovery " + randomUUID().slice(0, 8);
  await page.getByLabel("Season name", { exact: true }).fill(name);
  let seasonID = "";
  let writes = 0;
  await page.route("**/rpc/team_save_season", async (route) => {
    writes++;
    seasonID = route.request().postDataJSON().p_season_id;
    if (writes === 1) {
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page
    .getByRole("button", { name: "Create season", exact: true })
    .click();
  await expect(
    page.getByText(/This setup change is unconfirmed/),
  ).toBeVisible();
  await page.route("**/web_seasons?*", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ code: "SYNTHETIC_OFFLINE" }),
    }),
  );
  await goToTeamPage(page, "Practices");
  await goToTeamPage(page, "Settings");
  await page.getByRole("button", { name: "Game seasons", exact: true }).click();
  await page.getByLabel("Season name", { exact: true }).fill(name);
  await expect(
    page.getByRole("button", { name: "Create season", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Retry same setup request", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry same setup request", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Create season", exact: true }),
  ).toBeDisabled();
  await page.unroute("**/web_seasons?*");
  await page
    .getByRole("button", { name: "Check whether the season change was saved", exact: true })
    .click();
  await expect(page.getByLabel("Season name", { exact: true })).toHaveValue("");
  expect(writes).toBe(2);
  const query =
    fixture.apiRoot +
    "/rest/v1/web_seasons?select=id&team_id=eq." +
    fixture.team +
    "&name=eq." +
    encodeURIComponent(name);
  const read = await fetch(query, {
    headers: {
      apikey: fixture.publishableKey,
      Authorization: "Bearer " + fixture.actors.owner.session.access_token,
    },
  });
  expect(read.ok).toBe(true);
  expect(await read.json()).toEqual([{ id: seasonID }]);
});

test("an owner can create an away playoff game and safely group it by season on iPad", async ({browser}) => {
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  try {
    await signed(page, "owner");
    await goToTeamPage(page, "Games");
    await page.getByRole("button", {name: "Record stats", exact: true}).tap();
    await page.getByText("Add game", {exact: true}).tap();
    const opponent = "TEST ONLY menu " + randomUUID().slice(0, 8);
    await page.getByLabel("Opponent", {exact: true}).fill(opponent);
    const date = await page.getByLabel("Date", {exact: true}).inputValue();
    await page.getByRole("radio", {name: "Away", exact: true}).check();
    await page.getByRole("radio", {name: "Playoff", exact: true}).check();
    const players = page.getByRole("group", { name: "Players available for this game" }).getByRole("checkbox");
    expect(await players.count()).toBeGreaterThan(0);
    for (const player of await players.all()) {
      await expect(player).toBeChecked();
      await player.uncheck();
    }
    await expect(page.getByRole("button", {name: "Create team game"})).toBeDisabled();
    await page.getByRole("button", {name:"Select all",exact:true}).tap();
    const create = page.waitForRequest(r => r.url().endsWith("/rpc/web_create_assigned_game"));
    await page.getByRole("button", {name: "Create team game"}).tap();
    expect((await create).postDataJSON()).toMatchObject({p_home_away:"away",p_game_type:"playoff"});
    await expect(page.getByRole("heading", {name: opponent})).toBeVisible();
    await expect(page.getByRole("navigation", {name: "Game workspace"})).toHaveCount(0);
    await page.getByRole("button", {name:"Back to team games"}).tap();
    await page.getByText("Add game", {exact:true}).tap();
    await page.getByLabel("Opponent", {exact:true}).fill(opponent);
    await page.getByRole("button", {name:"Open existing game"}).tap();
    await expect(page.getByRole("heading", {name: opponent})).toBeVisible();

    await goToTeamPage(page, "Settings");
    await page.getByRole("button", {name: "Game seasons", exact:true}).tap();
    const seasons = page.getByRole("region", {name: "Game seasons"});
    const names = ["A", "B"].map(suffix => opponent + " " + suffix);
    for (const name of names) {
      await expect(seasons.getByLabel("Season name")).toBeAttached();
      if (!await seasons.getByLabel("Season name").isVisible()) await seasons.getByText("New season", {exact:true}).tap();
      await seasons.getByLabel("Season name").fill(name);
      await seasons.getByRole("button", {name:"Create season"}).tap();
      await expect(seasons.getByRole("heading", {name: "Choose games for " + name})).toBeVisible();
      if (name === names[0]) {
        await seasons.getByRole("button", {name: `Add ${opponent} on ${date} to ${name}`,exact:true}).tap();
        await expect(seasons.getByRole("listitem").filter({hasText:opponent})).toContainText("In this season");
      }
    }
    const move = seasons.getByRole("button", {name: `Move ${opponent} on ${date} to ${names[1]}`,exact:true});
    const dialog = page.getByRole("dialog", { name: "Move game to another season?" });
    await move.tap();
    await expect(dialog).toContainText(`from ${names[0]} to ${names[1]}`);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).tap();
    await expect(move).toBeEnabled();
    await move.tap();
    await dialog.getByRole("button", { name: "Move game", exact: true }).tap();
    await expect(seasons.getByRole("listitem").filter({hasText:opponent})).toContainText("In this season");
  } finally { await page.close(); }
});
