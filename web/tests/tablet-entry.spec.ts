import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { currentEvents, newSession } from "../src/domain.ts";
import { goToTeamPage } from "./team-navigation";

// Synthetic team with one assigned manager. No live services or student records.
async function openStation(page: Page, kind: "box" | "chart", compact = false) {
  const api = "http://127.0.0.1:59990",
    team = "test-team";
  const user = {
    id: "test-manager",
    email: "test@example.invalid",
    email_confirmed_at: "2037-01-01",
    role: "authenticated",
  };
  const roster = Array.from({ length: 12 }, (_, index) => ({
    id: crypto.randomUUID(),
    name: compact ? "Sample " + String.fromCharCode(65 + index) : String.fromCharCode(65 + index) + "very Test",
    number: compact ? String(index + 1).padStart(2, "0") : String(index + 1),
    version: 1,
    available: true,
  }));
  const rows = roster.map((p) => ({
    id: p.id,
    roster_id: p.id,
    display_name: p.name,
    jersey_number: p.number,
    version: 1,
    archived_at: null,
  }));
  const game = {
    id: "test-game",
    team_id: team,
    date: "2037-01-03",
    opponent: "TEST ONLY opponent",
    home_away: "home",
    game_type: "regularSeason",
    publication_generation: 0,
    game_roster: roster,
  };
  const entry = newSession("game", game.opponent, game.date, roster);
  const chart = {
    id: entry.id,
    kind: "game",
    game_id: game.id,
    team_id: team,
    title: game.opponent,
    session_date: game.date,
    status: "draft",
    recorder_user_id: user.id,
    author_user_id: user.id,
    revision: 1,
    assignment_revision: 1,
    clock_revision: 0,
    clock_period: "Quarter 1",
    clock_seconds: 0,
    box_shooting: true,
    accepted_snapshot_id: "initial",
    current_snapshot_id: "initial",
  };
  const reply = {
    session: chart,
    document_scope: "working",
    server_time: entry.savedAt,
    document: { schema: 1, session: { ...entry, courtBox: true } },
  };
  const draft = {
    id: "test-box",
    dataset_id: "test-dataset",
    team_id: team,
    game_id: game.id,
    author_user_id: user.id,
    dataset_type: "box_scores",
    status: "draft",
    revision: 1,
    base_published_version_id: null,
    records: [],
    covered_roster: roster.map(({ id, version }) => ({ id, version })),
  };
  const writes: { id: string }[] = [];
  let chartReceipt = "";
  await page.addInitScript(
    ({ api, user }) => {
      localStorage.setItem(
        "teamstats-web-public-config",
        JSON.stringify({ url: api, key: "sb_publishable_test_only_tablet" }),
      );
      localStorage.setItem(
        "teamstats-web-auth:" + api,
        JSON.stringify({
          user,
          access_token: "TEST_ONLY",
          refresh_token: "TEST_ONLY",
          expires_at: Date.now() / 1000 + 3600,
        }),
      );
    },
    { api, user },
  );
  await page.route(api + "/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    const name = new URL(request.url()).pathname.split("/").at(-1)!;
    const data: Record<string, unknown> = {
      user,
      web_signup_status: { has_access: true, configured: true, request: null },
      teams: [{ id: team, name: "TEST ONLY team" }],
      team_access: {
        team_id: team,
        user_id: user.id,
        access_revision: 1,
        is_owner: false,
        can_propose_stats: true,
        capabilities: [
          "stats.record",
          "stats.publish",
          "sessions.record",
          "sessions.publish",
          "sessions.manage",
        ],
      },
      web_announcements: { can_post: false, posts: [] },
      games: [game],
      roster_entries: rows,
      roster_entry_revisions: rows,
      web_team_work: [
        {
          kind,
          reason: "assigned",
          target: game.id,
          title: game.opponent,
          date: game.date,
          session: kind === "chart" ? chart.id : null,
        },
      ],
      web_results: { games: [game], versions: [], charts: [] },
      web_stats_export_access: { allowed: false },
      web_game_seats: {
        owner: false,
        candidates: [],
        box: { user_id: kind === "box" ? user.id : "other", eligible: true, revision: 1 },
        chart: { user_id: kind === "chart" ? user.id : "other", eligible: true, revision: 1 },
      },
      web_game_report: {
        started: false,
        game_roster: roster,
        participation: {},
        box: null,
        chart: null,
        status: "open",
      },
      web_sessions: [chart],
      web_session_state: reply,
      stats_open_draft: draft,
      web_plus_minus: { holder: null, eligible: false, revision: 1 },
      web_score_batch: { revision: 1 },
      stat_versions: writes,
      stat_datasets: writes.map(v => ({ dataset_type: "box_scores", published_version_id: v.id })),
    };
    if (name === "web_save_game_stats") {
      const [item] = request.postDataJSON().p_items;
      writes.push({ ...draft, ...item, id: item.result_id, status: "published", revision: 2 });
      return route.abort("failed");
    }
    if (name === "web_session_receipt") {
      if (!chartReceipt) return route.fulfill({ headers, body: "null", contentType: "application/json" });
      expect(request.postDataJSON().p_operation_id).toBe(chartReceipt);
      data[name] = { ...reply, operation_id: chartReceipt };
    }
    if (name === "web_session_command") {
      const args = request.postDataJSON();
      chart.revision++;
      reply.document = args.p_document;
      chartReceipt = args.p_operation_id;
      // Drop only the reply to the correction. A receipt check must recover the original write.
      if (chart.revision === 4) return route.abort("failed");
      data[name] = { ...reply, operation_id: args.p_operation_id };
    }
    return route.fulfill({ headers, json: data[name] ?? [] });
  });
  await page.goto("/");
  await goToTeamPage(page, "Games");
  await page
    .getByRole("region", { name: "Team work" })
    .getByRole("button", { name: /Resume/ })
    .tap();
  return { writes, reply };
}

async function capture(page: Page, name: string) {
  const dir = process.env.TEAMSTATS_EVIDENCE;
  if (dir) {
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: dir + "/" + name + "-" + page.viewportSize()!.width + ".png" });
  }
}
test.use({ hasTouch: true, isMobile: true, reducedMotion: "reduce" });
for (const [width, height] of [
  [768, 1024],
  [1024, 768],
  [1180, 820],
]) {
  test("Assigned box score at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { writes } = await openStation(page, "box");
    const box = page.getByRole("region", { name: "Quick box-score entry" });
    const make = box.getByRole("button", { name: "Record 2P make" });
    await expect(make).toBeEnabled();
    await capture(page, "box-open");
    const top = await page.evaluate(() => scrollY);
    await box.locator(".quick-player").last().tap();
    await make.tap();
    await capture(page, "box-made");
    expect(await page.evaluate(() => scrollY)).toBe(top);
    await expect(box.locator(".quick-matchup")).toContainText("#12 Lvery Test");
    await expect(box.locator(".quick-receipt-actions")).toContainText("Unsaved changes");
    await expect(box.locator(".quick-matchup")).toBeInViewport({ ratio: 1 });
    await expect(box.getByRole("button", { name: /Undo 2P make for Lvery/ })).toBeInViewport({ ratio: 1 });
    expect((await box.locator(".quick-slip").boundingBox())!.y).toBeGreaterThan(
      (await box.locator(".quick-matchup").boundingBox())!.y,
    );
    await box.getByRole("button", { name: "Save", exact: true }).tap();
    const check = page.getByRole("button", { name: "Check save status", exact: true });
    await expect(check).toBeVisible();
    await expect(box.locator(".quick-receipt-actions")).toContainText("Save unconfirmed");
    await capture(page, "box-recover");
    let reads = 0;
    await page.route("**/stat_versions?*", async route => {
      if (route.request().method() === "GET") reads++;
      await route.fallback();
    });
    await check.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page.getByText(/The expected change was saved/)).toBeVisible();
    expect(writes).toHaveLength(1);
    await page.getByRole("navigation", { name: "Team game section" }).getByRole("button", { name: "Results", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Leave recorder", exact: true }).click();
    expect(reads).toBe(1);
    await expect(page.getByText("1 saved sheet available to the team.")).toBeVisible();
  });
  test("Assigned shot chart at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { reply } = await openStation(page, "chart");
    const rail = page.locator(".chart-rail");
    const make = rail.getByRole("button", { name: "Make", exact: true });
    await expect(make).toBeVisible();
    await capture(page, "chart-open");
    await rail.locator("svg.court").scrollIntoViewIfNeeded();
    await expect(rail.locator("svg.court")).toBeInViewport({ ratio: 1 });
    await rail.locator(".quick-player").last().tap();
    await rail.locator("svg.court").tap({ position: { x: 150, y: 75 } });
    await make.tap();
    await expect(rail.locator(".capture-feedback")).toContainText("Save confirmed");
    const end = page.getByRole("button", { name: "End game", exact: true });
    const history = page.getByRole("heading", { name: "Recorded shots & stats" });
    await expect(end).toHaveCount(1);
    await expect(end).toBeVisible();
    expect((await end.boundingBox())!.y).toBeLessThan((await history.boundingBox())!.y);
    await capture(page, "chart-made");
    const correct = page.getByRole("button", { name: "Correct", exact: true });
    await expect(correct).toBeVisible();
    await expect(rail.getByRole("button", { name: /Undo Lvery/ })).toBeVisible();
    await rail.locator("svg.court").tap({ position: { x: 160, y: 65 } });
    await page.getByRole("button", { name: "Next quarter" }).tap();
    await page.getByRole("button", { name: "Confirm quarter change" }).tap();
    await expect(page.locator(".chart-score")).toContainText("Quarter 2");
    await expect(make).toBeDisabled();
    await correct.tap();
    await expect(page.locator("#active-chart-correction")).toBeFocused();
    await rail.locator(".quick-player").first().tap();
    await rail.getByRole("button", { name: "Miss", exact: true }).tap();
    const recovery = rail.getByRole("button", { name: "Check change status" });
    await expect(recovery).toBeEnabled();
    await expect(rail.locator(".capture-save")).toContainText("Save unconfirmed");
    await expect(end).toBeDisabled();
    await expect(make).toBeDisabled();
    await recovery.tap();
    await expect(rail.locator(".capture-feedback")).toContainText(/Corrected Avery.*Save confirmed/);
    expect(reply.session.revision).toBe(4);
    expect(reply.document.session.changes.at(-1)?.after).toMatchObject({ period: "Quarter 1", made: false });
    expect(currentEvents(reply.document.session.changes)).toMatchObject([
      { period: "Quarter 1", made: false, playerID: reply.document.session.players[0].id },
    ]);
    if (width === 1024) {
      // Reopen from the simulated server after a dropped correction reply.
      await page.reload();
      await goToTeamPage(page, "Games");
      await page.getByRole("region", { name: "Team work" }).getByRole("button", { name: /Resume/ }).tap();
      await expect(rail.getByRole("button", { name: /Undo correction to Avery/ })).toBeVisible();
      expect(reply.session.revision).toBe(4);
    }
    await rail.getByRole("button", { name: /Undo correction to Avery/ }).tap();
    await expect(rail.locator(".capture-feedback")).toContainText(/Undid .*Save confirmed/);
    await capture(page, "chart-restored");
    await expect(rail.getByRole("button", { name: /Undo Lvery/ })).toBeVisible();
    await expect(end).toHaveCount(1);
    expect(currentEvents(reply.document.session.changes)).toMatchObject([{
      period: "Quarter 1", made: true, playerID: reply.document.session.players.at(-1)?.id,
    }]);
    if (width === 1024) {
      for (const quarter of [3, 4]) {
        await page.getByRole("button", { name: "Next quarter" }).tap();
        await page.getByRole("button", { name: "Confirm quarter change" }).tap();
        await expect(page.locator(".chart-score")).toContainText("Quarter " + quarter);
      }
      for (let i = 0; i < 15; i++) {
        await rail.getByRole("button", { name: "Free throw made" }).tap();
        await expect(page.locator(".observation")).toHaveCount(i + 2);
      }
      await expect(end).toHaveCount(1);
      await expect(end).toBeEnabled();
      expect((await end.boundingBox())!.y).toBeLessThan((await history.boundingBox())!.y);
    }
  });
}

for (const [width, height] of [[820, 1024], [390, 844], [320, 760]]) {
  test("Rapid box score correction at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (width === 820) {
      await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = "200%";
      }));
    }
    await openStation(page, "box", true);
    if (width === 820) await expect(page.locator("html")).toHaveCSS("font-size", "32px");
    const box = page.getByRole("region", { name: "Quick box-score entry" });
    const make = box.getByRole("button", { name: "Record 2P make" });
    await expect(make).toBeEnabled();
    await box.locator(".quick-player").last().tap();
    await make.tap();
    await capture(page, "box-made");
    const undo = box.getByRole("button", { name: /Undo 2P make/ });
    const save = box.getByRole("button", { name: "Save", exact: true });
    // The original comparison table precedes the controls, so short screens can require scrolling.
    await box.locator(".quick-receipt-actions").scrollIntoViewIfNeeded();
    for (const action of [undo, save]) {
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await action.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })).toBe(true);
    }
    // A physical tap must hit Undo without Playwright scrolling the target into view.
    const bounds = (await undo.boundingBox())!;
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await expect(box.locator(".quick-slip")).toContainText("Undid 2p make");
    await make.tap();
    await expect(box.getByLabel("Team points from 0 to 2")).toBeVisible();
    await save.scrollIntoViewIfNeeded();
    await expect(save).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("Shot correction stays reachable on a narrow screen at enlarged text", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openStation(page, "chart");
  await page.addStyleTag({ content: ":root {font-size: 200%}" });
  const rail = page.locator(".chart-rail");
  await rail.getByRole("button", { name: "Free throw made" }).tap();
  await expect(rail.locator(".capture-feedback")).toContainText("Save confirmed");
  const correct = page.getByRole("button", { name: "Correct", exact: true });
  await correct.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#active-chart-correction")).toBeFocused();
  await page.getByRole("button", { name: "Cancel correction" }).tap();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("A late court refresh and an older backup cannot replace a confirmed basket", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  const { reply } = await openStation(page, "chart");
  await expect(page.locator(".chart-rail")).toBeVisible();
  const previous = structuredClone(reply);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const poll = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/web_session_state"));
  let delayed = false;
  await page.route("**/web_session_state", async route => {
    if (route.request().method() !== "POST" || delayed) return route.fallback();
    delayed = true;
    await held;
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: previous });
  });
  await page.waitForRequest(request => request.method() === "POST" && request.url().endsWith("/web_session_state"));
  const rail = page.locator(".chart-rail");
  await rail.getByRole("button", { name: "Free throw made" }).tap();
  await expect(rail.locator(".capture-feedback")).toContainText("Save confirmed");
  release();
  await (await poll).finished();
  expect(delayed).toBe(true);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator(".observation")).toHaveCount(1);
  await page.getByText("Saved and unsaved entries", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Restore my unsaved entries" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download unsaved entries" })).toBeEnabled();
});

for (const reassigned of [false, true]) {
  test("Offline shots after reconnect " + (reassigned ? "stay held on reassignment" : "save once"), async ({ page }) => {
    const { reply } = await openStation(page, "chart");
    const rail = page.locator(".chart-rail");
    const make = rail.getByRole("button", { name: "Free throw made" });
    await expect(make).toBeEnabled();
    await page.context().setOffline(true);
    for (let i = 1; i <= 3; i++) {
      await make.tap();
      await expect(rail.locator(".capture-recovery")).toContainText(i + " changes");
    }
    expect(reply.session.revision).toBe(1);
    if (reassigned) reply.session.assignment_revision++;
    await page.context().setOffline(false);
    await rail.getByRole("button", { name: "Check change status" }).tap();
    await rail.getByRole("button", { name: "Send held entries" }).tap();
    if (reassigned) {
      await expect(rail.getByText(/chart or its assignment changed/)).toBeVisible();
      expect(reply.session.revision).toBe(1);
      await expect(rail.locator(".capture-recovery")).toContainText("3 changes");
    } else {
      await expect(rail.locator(".capture-recovery")).toHaveCount(0);
      expect(reply.session.revision).toBe(2);
      expect(currentEvents(reply.document.session.changes)).toHaveLength(3);
    }
  });
}
