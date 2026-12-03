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
  await page.locator(".quick-other > summary").click();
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
  await expect(running.getByRole("listitem")).toHaveCount(0);
  await page.reload();
  await button(page, "My drafts").click();
  await button(page, "Try sample demo").click();
  await openGame(/TEST ONLY opponent/);
  await expect(player(/^#1 TEST ONLY Player B/)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(score).toHaveText("15");
  await expect(button(page, "Undo")).toBeDisabled();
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
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toHaveAttribute("role", "list", { timeout: 1200 });
    await expect(list).toHaveCSS("list-style-type", "none");
  }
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
