import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { demoLedger, newSession } from "../src/domain.ts";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function openBox(page: Page) {
  await page.goto("/");
  await button(page, "My drafts").click();
  await button(page, "Try sample demo").click();
  await page.getByRole("button", { name: /TEST ONLY opponent/ }).click();
  await button(page, "Record box score").click();
}

test("new games default to one-tap tracking with a persistent shooter and reversible counts", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBox(page);
  const modes = page.getByRole("navigation", { name: "Box-score entry mode" });
  await expect(modes.getByRole("button")).toHaveText([
    "Quick entry",
    "Shot chart",
    "Roster table",
    "Single player",
  ]);
  await expect(button(page, "Quick entry")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(button(page, "Possessions")).toHaveCount(0);
  await expect(button(page, "Paint touches")).toHaveCount(0);
  const roster = page.getByRole("group", {
    name: "Quick box-score player selection",
  });
  const playerB = roster.getByRole("button", {
    name: /^#1 TEST ONLY Player B/,
  });
  await playerB.click();
  await button(page, "Record 2P make").click();
  await button(page, "Record 3P make").click();
  await button(page, "Record FT miss").click();
  await expect(playerB).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Points", { exact: true })).toHaveText("5");
  await button(page, "Record Offensive rebounds: Not entered").click();
  await expect(button(page, "Record Offensive rebounds: 1")).toBeVisible();
  await button(page, "Undo Offensive rebounds for TEST ONLY Player B").click();
  await expect(
    button(page, "Record Offensive rebounds: Not entered"),
  ).toBeVisible();
  await expect(
    page
      .getByRole("complementary", { name: "Last entry" })
      .getByText("Undid offensive rebounds for TEST ONLY Player B.", {
        exact: true,
      }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("5");
  const last = page.getByRole("complementary", { name: "Last entry" });
  await expect(
    page.getByRole("list", { name: "Running score" }).getByRole("listitem"),
  ).toHaveText(["12#1", "345#1"]);
  await button(page, "Undo FT miss for TEST ONLY Player B").click();
  await expect(
    last.getByRole("img", { name: "Team points from 5 to 5" }),
  ).toBeVisible();
  await button(page, "Undo 3P make for TEST ONLY Player B").click();
  await expect(
    last.getByRole("img", { name: "Team points from 5 to 2" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("2");
  await expect(
    page.getByRole("list", { name: "Running score" }).getByRole("listitem"),
  ).toHaveCount(1);
  await button(page, "Record 3P make").click();
  await button(page, "Record FT miss").click();
  await expect(
    last.getByText("Unsaved changes", { exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  if (process.env.TEAMSTATS_EVIDENCE) {
    mkdirSync(process.env.TEAMSTATS_EVIDENCE, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: process.env.TEAMSTATS_EVIDENCE + "/box-quick-phone.png",
      fullPage: true,
    });
  }
  await modes.getByRole("button", { name: "Shot chart" }).click();
  await expect(button(page, "Free throw made")).toBeVisible();
  await button(page, "Record box score").click();
  await expect(playerB).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Points", { exact: true })).toHaveText("5");
  await button(page, "Single player").click();
  await expect(
    page
      .getByRole("combobox", { name: "Player", exact: true })
      .locator("option:checked"),
  ).toHaveText(/TEST ONLY Player B/);
  await expect(
    page.getByLabel("Free throws attempted", { exact: true }),
  ).toHaveValue("1");
  await expect(
    page.getByLabel("Free throws made", { exact: true }),
  ).toHaveValue("0");
  await expect(
    page.getByLabel("Offensive rebounds", { exact: true }),
  ).toHaveValue("");
});

test("manual attempts use lossless legacy pairs and a rejected save leaves the last valid draft intact", async ({
  page,
}) => {
  await openBox(page);
  await button(page, "Single player").click();
  const twoA = page.getByLabel("Twos attempted", { exact: true });
  const twoM = page.getByLabel("Twos made", { exact: true });
  const threeA = page.getByLabel("Threes attempted", { exact: true });
  await twoA.fill("5");
  await twoM.fill("2");
  await threeA.fill("0");
  const save = button(page, "Save in this browser");
  await save.click();
  await expect(
    page.getByText("Sample data saved in this browser only."),
  ).toBeVisible();
  await twoA.fill("1");
  await expect(page.getByText("Makes cannot exceed attempts.")).toBeVisible();
  await save.click();
  await expect(
    page.getByText("Makes cannot exceed attempts.").last(),
  ).toBeVisible();
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("teamstats.web.demo.v1")!).sessions.find(
      (s: { kind: string }) => s.kind === "game",
    ),
  );
  expect(stored.manual.box[stored.players[0].id]).toMatchObject({
    twosMade: "2",
    twosMissed: "3",
    threesAttempts: "0",
    points: "4",
  });
  expect(stored.manual.box[stored.players[0].id]).not.toHaveProperty(
    "twosAttempts",
  );
  page.once("dialog", (dialog) => void dialog.accept());
  await openBox(page);
  await expect(twoA).toHaveValue("5");
  await expect(threeA).toHaveValue("0");
  await expect(page.getByLabel("Threes made", { exact: true })).toHaveValue("");
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addStyleTag({ content: ":root {font-size:23px}" });
  await button(page, "Roster table").click();
  const charges = page.getByLabel("TEST ONLY Player B Charges drawn", {
    exact: true,
  });
  await charges.focus();
  await expect(charges).toBeInViewport();
  if (process.env.TEAMSTATS_EVIDENCE)
    await page.screenshot({
      path: process.env.TEAMSTATS_EVIDENCE + "/box-table-tablet.png",
      fullPage: true,
    });
});

test("historical entry tabs and scoring disagreements remain visible", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((s) => s.kind === "game")!;
  game.manual.box[game.players[0].id] = { points: "4", threesMade: "7" };
  game.manual.paint[game.players[0].id] = "0";
  game.manual.ours.push({
    id: "synthetic-possession",
    number: 1,
    values: {},
    turnover: null,
  });
  await page.addInitScript(
    (db) => localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(db)),
    fixture,
  );
  await openBox(page);
  await expect(page.getByText("Check scoring", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Entered 4; made baskets imply at least 21/),
  ).toBeVisible();
  await expect(page.getByLabel("Points", { exact: true })).toHaveText("21");
  await expect(page.getByText(/Previously entered points: 4/)).toBeVisible();
  await button(page, "Paint touches").click();
  await expect(
    page.getByLabel("TEST ONLY Player A paint touches", { exact: true }),
  ).toHaveValue("0");
  await button(page, "Possessions").click();
  await expect(page.getByRole("group", { name: "Possession 1" })).toBeVisible();
  await button(page, "Box scores").click();
  await page.getByLabel("Threes made", { exact: true }).fill("6");
  await expect(page.getByText("Check scoring", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Points", { exact: true })).toHaveText("18");
});

test("Quick entry remembers each game's shooter and leaves saved totals without an invented scoring order", async ({
  page,
}) => {
  const fixture = demoLedger();
  const first = fixture.sessions.find((session) => session.kind === "game")!;
  const second = newSession(
    "game",
    "TEST ONLY second game",
    "2026-11-18",
    first.players,
  );
  first.manual.box[first.players[0].id] = {
    points: "12",
    twosMade: "1",
    twosMissed: "0",
  };
  fixture.sessions.push(second);
  await page.addInitScript((ledger) => {
    if (!localStorage.getItem("teamstats.web.demo.v1"))
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger));
  }, fixture);
  const openGame = async (name: RegExp) => {
    await page.getByRole("button", { name }).click();
    await button(page, "Record box score").click();
    await button(page, "Quick entry").click();
  };
  await page.goto("/");
  await button(page, "My drafts").click();
  await button(page, "Try sample demo").click();
  await openGame(/TEST ONLY opponent/);
  const player = (name: RegExp) =>
    page
      .getByRole("group", { name: "Quick box-score player selection" })
      .getByRole("button", { name });
  const score = page.getByLabel("Entered team points", { exact: true });
  const running = page.getByRole("list", { name: "Running score" });
  await expect(score).toHaveText("12");
  await expect(running.getByRole("listitem")).toHaveCount(0);
  await player(/^#1 TEST ONLY Player B/).click();
  await button(page, "Record 3P make").click();
  await expect(
    page.getByRole("img", { name: "Team points from 12 to 15" }),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem", { name: /Player B.*total 15/ }),
  ).toBeVisible();
  await button(page, "Save in this browser").click();
  await expect(
    page
      .getByRole("complementary", { name: "Last entry" })
      .getByText("Saved in this browser", { exact: true }),
  ).toBeVisible();

  await button(page, "All practices & games").click();
  await openGame(/TEST ONLY second game/);
  await expect(player(/^#0 TEST ONLY Player A/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(score).toHaveText("0");
  await expect(running.getByRole("listitem")).toHaveCount(0);
  await button(page, "Record 3P make").click();
  await button(page, "Save in this browser").click();
  await expect(score).toHaveText("3");
  await button(page, "All practices & games").click();
  await openGame(/TEST ONLY opponent/);
  await expect(player(/^#1 TEST ONLY Player B/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(score).toHaveText("15");
  await expect(running.getByRole("listitem")).toHaveCount(1);
  await expect(running.getByRole("listitem", { name: /Player B.*total 15/ })).toBeVisible();
  await page.reload();
  await button(page, "My drafts").click();
  await button(page, "Try sample demo").click();
  await openGame(/TEST ONLY opponent/);
  await expect(player(/^#1 TEST ONLY Player B/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(score).toHaveText("15");
  await expect(button(page, "Undo 3P make for TEST ONLY Player B")).toBeEnabled();
});

test("manual corrections invalidate quick Undo without replacing the corrected player row", async ({
  page,
}) => {
  await openBox(page);
  await button(page, "Record 2P make").click();
  await button(page, "Record 3P make").click();
  await button(page, "Single player").click();
  await page.getByLabel("Twos made", { exact: true }).fill("0");
  await button(page, "Quick entry").click();
  await expect(button(page, "Undo")).toBeDisabled();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("3");
  await expect(
    page.getByRole("list", { name: "Running score" }).getByRole("listitem"),
  ).toHaveCount(0);
  await button(page, "Record FT make").click();
  await button(page, "Undo FT make for TEST ONLY Player A").click();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("3");
  await button(page, "Save in this browser").click();
  await expect(
    page.getByText("Sample data saved in this browser only.", { exact: true }),
  ).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("teamstats.web.demo.v1")!).sessions.find(
      (s: { kind: string }) => s.kind === "game",
    ),
  );
  expect(saved.manual.box[saved.players[0].id]).toMatchObject({
    points: "3",
    twosMade: "0",
    twosMissed: "1",
    threesMade: "1",
  });
});

test("phone keeps the named correction alongside the selected pad in a full roster", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((s) => s.kind === "game")!;
  game.players = [
    ...game.players,
    ...Array.from({ length: 8 }, (_, i) => ({
      id: crypto.randomUUID(),
      name: `TEST ONLY Player ${i + 2}`,
      number: String(i + 2),
      version: 1,
    })),
  ];
  await page.addInitScript(
    (ledger) =>
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
    fixture,
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await openBox(page);
  const row = page
    .getByRole("group", { name: "Quick box-score player selection" })
    .getByRole("button", { name: /^#1 TEST ONLY Player B/ });
  await row.click();
  const make = button(page, "Record 2P make");
  await make.click();
  const undo = button(page, "Undo 2P make for TEST ONLY Player B");
  await expect(undo).toBeInViewport({ ratio: 1 });
  await expect(make).toBeInViewport({ ratio: 1 });
  await expect(
    page.getByRole("img", { name: "Team points from 0 to 2" }),
  ).toBeInViewport();
  await undo.click();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("0");
  const miss = button(page, "Record 2P miss");
  const live = page
    .getByRole("complementary", { name: "Last entry" })
    .getByRole("status");
  await miss.click();
  await expect(live).toContainText("Twos: 0 made · 1 attempted");
  await miss.click();
  await expect(live).toContainText("Twos: 0 made · 2 attempted");
  if (process.env.TEAMSTATS_EVIDENCE)
    await page.screenshot({
      path: process.env.TEAMSTATS_EVIDENCE + "/quick-phone-ten-players.png",
    });

  await page.addStyleTag({ content: ":root { font-size: 200%; }" });
  const freeThrow = button(page, "Record FT make");
  await freeThrow.focus();
  await expect(freeThrow).toBeFocused();
  await expect(freeThrow).toBeInViewport();
  const quick = page.getByRole("region", { name: "Quick box-score entry" });
  expect(
    await quick.evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    ),
  ).toBeLessThanOrEqual(2);
  await expect(button(page, "Save in this browser")).toBeInViewport();
});

test("Quick entry leaves a conflicting legacy total for deliberate correction", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((s) => s.kind === "game")!;
  game.manual.box[game.players[0].id] = {
    points: "4",
    twosMade: "0",
    threesMade: "7",
    freeThrowsMade: "0",
  };
  await page.addInitScript(
    (ledger) =>
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
    fixture,
  );
  await openBox(page);
  await button(page, "Quick entry").click();
  await expect(page.getByText("Check scoring", { exact: true })).toBeVisible();
  await expect(
    page.getByLabel("Entered team points", { exact: true }),
  ).toHaveText("Unavailable");
  await expect(button(page, "Record 3P make")).toHaveCount(0);
  await expect(button(page, "Edit shooting totals")).toBeVisible();
  await expect(button(page, "Save in this browser")).toBeDisabled();
});

test("an attempt total cannot turn a new miss into inferred earlier baskets", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((session) => session.kind === "game")!;
  game.manual.box[game.players[0].id] = { points: "0", twosMissed: "1" };
  await page.addInitScript(
    (ledger) =>
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
    fixture,
  );
  await openBox(page);
  await page.getByLabel("Twos attempted", { exact: true }).fill("3");
  await button(page, "Quick entry").click();
  const score = page.getByLabel("Entered team points", { exact: true });
  await expect(score).toHaveText("0");
  await expect(button(page, "Record 2P make")).toBeDisabled({ timeout: 1200 });
  await expect(button(page, "Record 2P miss")).toBeDisabled();
  await page.getByLabel("Twos: How many were made?").fill("2");
  await button(page, "Set makes").click();
  await expect(score).toHaveText("4");
  await button(page, "Record 2P miss").click();
  await expect(score).toHaveText("4");
  await expect(
    page.getByRole("img", { name: "Team points from 4 to 4" }),
  ).toBeVisible();
});

for (const pointsNeutral of [true, false]) {
  test(`Undo restores the prior tape after a ${pointsNeutral ? "points-neutral" : "points-changing"} repair`, async ({
    page,
  }) => {
    const fixture = demoLedger();
    const game = fixture.sessions.find((session) => session.kind === "game")!;
    game.manual.box[game.players[1].id] = pointsNeutral
      ? { points: "2", twosMade: "1" }
      : { twosAttempts: "3" };
    await page.addInitScript(
      (ledger) =>
        localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
      fixture,
    );
    await openBox(page);
    await button(page, "Quick entry").click();
    await button(page, "Record 3P make").click();
    const tape = page.getByRole("list", { name: "Running score" });
    const firstPlay = tape.getByRole("listitem", {
      name: `TEST ONLY Player A, 3P make, running total ${pointsNeutral ? 5 : 3}`,
    });
    await expect(firstPlay).toBeVisible();
    await page.getByRole("button", { name: /^#1 TEST ONLY Player B/ }).click();
    await page
      .getByLabel(
        pointsNeutral
          ? "Twos: How many were attempted?"
          : "Twos: How many were made?",
      )
      .fill("1");
    await button(page, pointsNeutral ? "Set attempts" : "Set makes").click();
    await expect(firstPlay).toHaveCount(pointsNeutral ? 1 : 0, {
      timeout: 1200,
    });
    await button(
      page,
      "Undo Twos totals updated for TEST ONLY Player B",
    ).click();
    await expect(firstPlay).toBeVisible({ timeout: 1200 });
    await button(page, "Undo 3P make for TEST ONLY Player A").click();
    await expect(tape.getByRole("listitem")).toHaveCount(0);
  });
}

test("Quick entry starts at known makes when no points were saved", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((session) => session.kind === "game")!;
  game.manual.box[game.players[0].id] = { twosMade: "1", twosMissed: "0" };
  await page.addInitScript(
    (ledger) =>
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
    fixture,
  );
  await openBox(page);
  await button(page, "Quick entry").click();
  const score = page.getByLabel("Entered team points", { exact: true });
  const tape = page.getByRole("list", { name: "Running score" });
  await expect(score).toHaveText("2", { timeout: 1200 });
  await expect(tape.getByRole("listitem")).toHaveCount(0);
  await button(page, "Record 3P make").click();
  await expect(
    page.getByRole("img", { name: "Team points from 2 to 5" }),
  ).toBeVisible();
  await expect(
    tape.getByRole("listitem", {
      name: "TEST ONLY Player A, 3P make, running total 5",
    }),
  ).toBeVisible();
});

test("both marker-free Quick entry lists explicitly expose list semantics", async ({
  page,
}) => {
  await openBox(page);
  await button(page, "Record 2P make").click();
  await button(page, "Record 2P miss").click();
  for (const name of ["Running score", "Recent quick entries"]) {
    const list = page.getByRole("list", { name });
    await expect(list.getByRole("listitem")).toHaveCount(name === "Running score" ? 1 : 2);
    await expect(list).toHaveAttribute("role", "list", { timeout: 1200 });
    await expect(list).toHaveCSS("list-style-type", "none");
  }
});

test("Matchup compares totals and keeps player and opponent corrections independent after reload", async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.route("**/quick-rail-fixture", route => route.fulfill({
    contentType: "text/html",
    body: `<main></main><script type="module">
    import Refresh from "/@react-refresh";
    Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
    window.__vite_plugin_react_preamble_installed__=true;
    await import("/tests/box-entry-fixture.tsx");
    </script>`,
  }));
  await page.goto("/quick-rail-fixture");
  await button(page, "Quick entry").click();
  await button(page, "Record 2P make").click();
  await button(page, "Record opponent 3P make").click();
  await button(page, "Record 2P miss").click();
  const team = page.getByLabel("Entered team points");
  const opponent = page.getByLabel("Opponent points");
  await expect(team).toHaveText("4");
  await expect(opponent).toHaveText("3");
  const shooting = page.getByRole("table", { name: "Entered shooting totals" });
  await expect(shooting.locator("tbody tr").nth(1).getByRole("cell").first()).toHaveText("66.7%2/3");
  await expect(shooting.locator("tbody tr").nth(0).getByRole("cell").first()).toHaveText("50.0%1/2");
  const counts = page.getByRole("table", { name: "Entered counting totals" });
  await expect(counts.locator("tbody tr").nth(1).getByRole("cell").nth(4)).toHaveText("—");
  await button(page, "#1 TEST ONLY Player B").click();
  await expect(shooting.getByRole("rowheader", { name: "#1 TEST ONLY Player B" })).toHaveCount(1);
  await expect(shooting.locator("tbody tr").nth(0).getByRole("cell").first()).toHaveText("100%1/1");
  await button(page, "#0 TEST ONLY Player A").click();
  const recent = page.getByRole("list", { name: "Recent quick entries" });
  const away = await page.getByRole("region", { name: "Opponent shooting" }).boundingBox();
  const rail = await page.getByRole("complementary", { name: "Recent plays" }).boundingBox();
  expect(rail!.x).toBeGreaterThan(away!.x + away!.width);
  if (process.env.TEAMSTATS_EVIDENCE) {
    mkdirSync(process.env.TEAMSTATS_EVIDENCE, { recursive: true });
    await page.screenshot({ path: process.env.TEAMSTATS_EVIDENCE + "/quick-matchup-1194.png", fullPage: true });
  }
  const play = recent.getByRole("button", { name: /Player A 2P make/ });
  await play.click();
  const dialog = page.getByRole("dialog", { name: "Correct entry" });
  await dialog.getByRole("combobox", { name: "Entry", exact: true }).selectOption("3P make");
  await dialog.getByRole("button", { name: "Apply correction" }).click();
  await expect(team).toHaveText("5");
  await expect(recent.getByRole("button", { name: /Player A 2P miss/ })).toBeVisible();
  await expect(opponent).toHaveText("3");
  await page.reload();
  await button(page, "Quick entry").click();
  await expect(team).toHaveText("5");
  await expect(opponent).toHaveText("3");
  await button(page, "Undo opponent 3P make").click();
  await expect(opponent).toHaveText("0");
  const opponentDraft = () => page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("test-only-rail-draft")!).opponentBox);
  expect(await opponentDraft()).toEqual({});
  await button(page, "Record opponent 2P make").click();
  await recent.getByRole("button", { name: /opponent 2P make/i }).click();
  await dialog.getByRole("button", { name: "Remove entry" }).click();
  expect(await opponentDraft()).toEqual({});
  await expect(opponent).toHaveText("0");
  await expect(team).toHaveText("5");
  await button(page, "Undo correction to 3P make for TEST ONLY Player A").click();
  await expect(team).toHaveText("4");
  await expect(opponent).toHaveText("0");
  await button(page, "Undo 2P miss for TEST ONLY Player A").click();
  await expect(team).toHaveText("4");
  await expect(recent.getByRole("button", { name: /Player A 2P miss/ })).toHaveCount(0);
});

test.describe("Matchup touch entry", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("Matchup keeps a partial shooting denominator unknown and offers two-tap entry for every stat", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/quick-rail-fixture?partial", route => route.fulfill({
      contentType: "text/html",
      body: `<meta name="viewport" content="width=device-width, initial-scale=1"><main></main><script type="module">
      import Refresh from "/@react-refresh";
      Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      await import("/tests/box-entry-fixture.tsx");
      </script>`,
    }));
    await page.goto("/quick-rail-fixture?partial");
    await button(page, "Quick entry").tap();
    const totals = page.getByRole("region", { name: "Player and team comparison" });
    const lastEntry = page.getByRole("complementary", { name: "Last entry" });
    expect((await lastEntry.boundingBox())!.y).toBeGreaterThan((await totals.boundingBox())!.y);
    const shooting = totals.getByRole("table", { name: "Entered shooting totals" });
    const teamFG = shooting.locator("tbody tr").nth(1).getByRole("cell").first();
    const playerFG = shooting.locator("tbody tr").nth(0).getByRole("cell").first();
    const tally = totals.getByRole("table", { name: "Entered counting totals" });
    await expect(tally.locator("tbody tr").nth(1).getByRole("cell").nth(4)).toHaveText("0");
    await expect(tally.locator("tbody tr").nth(0).getByRole("cell").nth(4)).toHaveText("—");
    await button(page, "Record 2P make").tap();
    await expect(teamFG).toHaveText("—3/–");
    const twoRate = page.locator(".quick-shot-totals .shot-rate").first();
    await expect(twoRate).toHaveText("100%");
    await button(page, "Record 2P miss").tap();
    await expect(twoRate).toHaveText("50%");
    await button(page, "Undo 2P miss for TEST ONLY Player A").tap();
    await expect(twoRate).toHaveText("100%");
    await expect(playerFG).toHaveText("100%1/1");
    await button(page, "Undo 2P make for TEST ONLY Player A").tap();
    const quick = page.getByRole("region", { name: "Quick box-score entry" });
    for (const action of ["2P make", "3P make", "FT make", "2P miss", "3P miss", "FT miss",
      "Offensive rebounds", "Defensive rebounds", "Assists", "Steals", "Blocks", "Turnovers", "Fouls", "Charges drawn"]) {
      await button(page, "#1 TEST ONLY Player B").tap();
      await button(page, "#0 TEST ONLY Player A").tap();
      const record = quick.getByRole("button", { name: new RegExp(`^Record ${action}(?::|$)`) });
      const target = await record.boundingBox();
      expect(target?.width).toBeGreaterThanOrEqual(44);
      expect(target?.height).toBeGreaterThanOrEqual(44);
      await record.tap();
      await expect(quick.getByRole("complementary", { name: "Last entry" })).toContainText(`TEST ONLY Player A · ${action}`);
    }
    expect(await totals.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    if (process.env.TEAMSTATS_EVIDENCE) {
      mkdirSync(process.env.TEAMSTATS_EVIDENCE, { recursive: true });
      await page.screenshot({ path: process.env.TEAMSTATS_EVIDENCE + "/quick-matchup-390.png", fullPage: true });
    }
    await page.addStyleTag({ content: ":root { font-size: 200%; }" });
    expect(await totals.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await expect(quick.getByRole("button", { name: /^Record Charges drawn:/ })).toBeEnabled();
  });
});

test("a changed game roster starts a new running total with the rows that can be saved", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL?.startsWith("http://127.0.0.1"),
    "Local synthetic roster refresh fixture",
  );
  await page.route("**/quick-roster-fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<main></main><script type="module">
      import Refresh from "/@react-refresh";
      Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      await import("/tests/box-entry-fixture.tsx");
    </script>`,
    }),
  );
  await page.goto("/quick-roster-fixture");
  await button(page, "Quick entry").click();
  await button(page, "Record 3P make").click();
  const score = page.getByLabel("Entered team points", { exact: true });
  const tape = page.getByRole("list", { name: "Running score" });
  await expect(tape.getByRole("listitem")).toHaveCount(1);
  await expect(score).toHaveText("5");
  await button(page, "Make second player unavailable").click();
  await expect(score).toHaveText("3");
  await expect(page.getByLabel("Box score points to save")).toHaveText("3");
  await expect(tape.getByRole("listitem")).toHaveCount(0, { timeout: 1200 });
  await expect(button(page, "Undo")).toBeDisabled();
  await button(page, "Restore second player").click();
  await expect(score).toHaveText("5");
  await expect(tape.getByRole("listitem")).toHaveCount(0);
  await button(page, "Record FT make").click();
  await expect(
    page.getByRole("img", { name: "Team points from 5 to 6" }),
  ).toBeVisible();
});

test.describe("two-tap box score", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [device, width, height] of [
    ["iphone", 375, 812],
    ["ipad", 1024, 768],
  ] as const) {
    test(`all 12 players can enter and undo all 14 stats on ${device}`, async ({
      page,
    }) => {
      test.setTimeout(150_000);
      const fixture = demoLedger();
      const game = fixture.sessions.find((session) => session.kind === "game")!;
      game.players = Array.from({ length: 12 }, (_, index) => ({
        id: crypto.randomUUID(),
        name: `TEST ONLY Player ${String.fromCharCode(65 + index)}`,
        number: String(index + 1),
        version: 1,
      }));
      await page.addInitScript(
        (ledger) =>
          localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
        fixture,
      );
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const activate = (name: string) => button(page, name).tap();
      await page.goto("/");
      await activate("My drafts");
      await activate("Try sample demo");
      await page.getByRole("button", { name: /TEST ONLY opponent/ }).tap();
      await activate("Record box score");

      const quick = page.getByRole("region", { name: "Quick box-score entry" });
      const chooser = quick.getByRole("group", {
        name: "Quick box-score player selection",
      });
      const receipt = quick
        .getByRole("complementary", { name: "Last entry" })
        .getByRole("status");
      const score = page.getByLabel("Entered team points");
      const players = chooser.getByRole("button");
      await expect(players).toHaveCount(12);
      const shotTotals = await quick.locator(".quick-shots").ariaSnapshot();
      for (const category of ["Twos", "Threes", "Free throws"])
        expect(shotTotals).toContain(category + ":");
      const positions = () =>
        players.evaluateAll((nodes) => {
          const panel = nodes[0]
            .closest(".quick-scorebook")!
            .getBoundingClientRect();
          return nodes.map((node) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return { x: x - panel.x, y: y - panel.y, width, height };
          });
        });
      const initialGrid = await positions();
      expect(new Set(initialGrid.map((rect) => rect.y)).size).toBe(device === "iphone" ? 3 : 2);
      expect(
        initialGrid.every((rect) => rect.width >= 44 && rect.height >= 44),
      ).toBe(true);
      const actions = [
        ["2P make", "twosMade", 2],
        ["3P make", "threesMade", 3],
        ["FT make", "freeThrowsMade", 1],
        ["2P miss", "twosMissed", 0],
        ["3P miss", "threesMissed", 0],
        ["FT miss", "freeThrowsMissed", 0],
        ["Offensive rebounds", "offensiveRebounds", 0],
        ["Defensive rebounds", "defensiveRebounds", 0],
        ["Assists", "assists", 0],
        ["Steals", "steals", 0],
        ["Blocks", "blocks", 0],
        ["Turnovers", "turnovers", 0],
        ["Fouls", "fouls", 0],
        ["Charges drawn", "chargesDrawn", 0],
      ] as const;
      let total = 0;
      const entered: { player: string; stat: string; points: number }[] = [];
      for (const [index, [stat, , points]] of actions.entries()) {
        for (let offset = 0; offset < game.players.length; offset++) {
          const player = game.players[(offset + 1) % game.players.length];
          const select = chooser.getByRole("button", {
            name: `#${player.number} ${player.name}`,
            exact: true,
          });
          await expect(select).toHaveAttribute("aria-pressed", "false");
          await expect(select).toBeInViewport({ ratio: 1 });
          expect(
            await select.evaluate((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return node.contains(
                document.elementFromPoint(x + width / 2, y + height / 2),
              );
            }),
          ).toBe(true);
          await select.tap();
          const action = button(
            page,
            `Record ${stat}${index >= 6 ? ": Not entered" : ""}`,
          );
          await expect(action).toBeInViewport({ ratio: 1 });
          expect(
            await action.evaluate((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return (
                width >= 44 &&
                height >= 44 &&
                node.contains(
                  document.elementFromPoint(x + width / 2, y + height / 2),
                )
              );
            }),
          ).toBe(true);
          await action.tap();
          await expect(receipt).toContainText(`${player.name} · ${stat}`);
          total += points;
          entered.push({ player: player.name, stat, points });
        }
      }
      expect(entered).toHaveLength(168);
      expect(await positions()).toEqual(initialGrid);
      await expect(score).toHaveText("72");
      await players.nth(1).tap();
      const lastUndo = button(
        page,
        "Undo Charges drawn for TEST ONLY Player A",
      );
      await expect(lastUndo).toContainText("Undo Charges drawn");
      await expect(lastUndo).toContainText("TEST ONLY Player A");
      if (process.env.TEAMSTATS_EVIDENCE) {
        mkdirSync(process.env.TEAMSTATS_EVIDENCE, { recursive: true });
        await page.screenshot({
          path: process.env.TEAMSTATS_EVIDENCE + `/two-tap-${device}.png`,
        });
      }
      const storedBox = () =>
        page.evaluate(
          () =>
            JSON.parse(
              localStorage.getItem("teamstats.web.demo.v1")!,
            ).sessions.find(
              (session: { kind: string }) => session.kind === "game",
            ).manual.box,
        );
      await activate("Save in this browser");
      await expect(
        page.getByText("Sample data saved in this browser only.", {
          exact: true,
        }),
      ).toBeVisible();
      const allOne = Object.fromEntries(
        actions.map(([, field]) => [field, "1"]),
      );
      expect(await storedBox()).toEqual(
        Object.fromEntries(
          game.players.map((player) => [player.id, { ...allOne, points: "6" }]),
        ),
      );
      for (const { player, stat, points } of entered.reverse()) {
        await activate(`Undo ${stat} for ${player}`);
        await expect(receipt).toContainText(
          `Undid ${stat.toLowerCase()} for ${player}.`,
        );
        total -= points;
        if (points) await expect(score).toHaveText(String(total));
      }
      expect(total).toBe(0);
      await expect(score).toHaveText("0");
      await expect(button(page, "Undo")).toBeDisabled();
      await expect(
        quick
          .getByRole("list", { name: "Running score" })
          .getByRole("listitem"),
      ).toHaveCount(0);
      await activate("Save in this browser");
      await expect(
        page.getByText("Sample data saved in this browser only.", {
          exact: true,
        }),
      ).toBeVisible();
      expect(await storedBox()).toEqual({});

      if (device === "iphone") {
        await page.setViewportSize({ width: 332, height });
        const panelWidth = await quick.evaluate((node) => node.clientWidth);
        expect(panelWidth).toBeGreaterThan(288);
        expect(panelWidth).toBeLessThan(300);
        const narrowGrid = await positions();
        expect(new Set(narrowGrid.map((rect) => rect.y)).size).toBe(3);
        expect(
          narrowGrid.every((rect) => rect.width >= 44 && rect.height >= 44),
        ).toBe(true);
      }
    });
  }
});

test("switching players never carries a typed legacy shooting repair to the next player", async ({
  page,
}) => {
  const fixture = demoLedger();
  const game = fixture.sessions.find((session) => session.kind === "game")!;
  for (const player of game.players)
    game.manual.box[player.id] = { twosAttempts: "3" };
  await page.addInitScript(
    (ledger) =>
      localStorage.setItem("teamstats.web.demo.v1", JSON.stringify(ledger)),
    fixture,
  );
  await openBox(page);
  await button(page, "Quick entry").click();
  const repair = page.getByLabel("Twos: How many were made?");
  await repair.fill("2");
  await button(page, "#1 TEST ONLY Player B").click();
  await expect(repair).toHaveValue("");
  await expect(button(page, "Set makes")).toBeDisabled();
  await expect(button(page, "Save in this browser")).toBeDisabled();
});
