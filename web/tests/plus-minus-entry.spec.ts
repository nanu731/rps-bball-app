import { expect, test } from "@playwright/test";
import type { Tracking } from "../src/plus-minus";

test.use({ hasTouch: true, isMobile: true });

for (const [width, height] of [[768, 1024], [1024, 768], [1024, 640], [1180, 820]]) {
  test(`plus/minus protects a pending switch and an uncertain save at ${width}x${height}`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height });
    const api = "http://127.0.0.1:59982";
    const actor = "test-manager";
    const account = { id: actor, email: "manager@example.invalid", email_confirmed_at: "2037-01-01", role: "authenticated" };
    const team = "test-team";
    const players = Array.from({ length: 15 }, (_, i) => ({
      id: "p" + i, name: i === 0 ? "Avery West" : i === 5 ? "Avery Wong" : "Sample " + i,
      number: String(i), version: 1, available: true,
    }));
    const game = { id: "test-game", team_id: team, date: "2037-01-01", opponent: "TEST ONLY opponent",
      home_away: "home", game_type: "regularSeason", publication_generation: 0, game_roster: players };
    const report = { status: "open", started: false, game_roster: players, participation: {}, box: null, chart: null };
    const tracking: Tracking = { holder: actor, label: "Recorder", eligible: true, finished: false,
      revision: 1, plays: [], runs: [], score: [0, 0], flags: [], moves: {}, history: [], pending: [] };
    let saves = 0;
    let offline = false;
    await page.addInitScript(({ api, account, team }) => {
      localStorage.setItem("teamstats-web-public-config", JSON.stringify({ url: api, key: "sb_publishable_test_only_plus_minus" }));
      localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify({ access_token: "TEST_ONLY",
        refresh_token: "TEST_ONLY", expires_at: Date.now() / 1000 + 3600, user: account }));
      localStorage.setItem("teamstats-assignment-notices:" + api + ":" + account.id + ":" + team, "on");
    }, { api, account, team });
    await page.route(api + "/**", async route => {
      const request = route.request();
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
      const name = new URL(request.url()).pathname.split("/").at(-1)!;
      if (name === "web_plus_minus") {
        const { p_action, p_input, p_game_id } = request.postDataJSON();
        expect(p_game_id).toBe(game.id);
        if (p_action === "save") {
          expect(p_input.revision).toBe(tracking.revision);
          tracking.runs = p_input.runs;
          tracking.revision++;
          // The last reply disappears after the server commits. Its first readback fails too.
          if (++saves === 3) offline = true;
        }
        if (offline) return route.abort();
        return route.fulfill({ headers, json: tracking });
      }
      const data: Record<string, unknown> = {
        user: account, teams: [{ id: team, name: "Test team" }],
        web_signup_status: { has_access: true, configured: true, request: null },
        team_access: { team_id: team, user_id: actor, is_owner: false, can_propose_stats: true,
          capabilities: ["stats.record", "stats.publish"], access_revision: 1 },
        web_team_work: [{ kind: "plus_minus", target: game.id, title: game.opponent, date: game.date, reason: "assigned" }],
        web_announcements: { can_post: true, posts: [] }, games: [game], web_game_report: report,
        web_results: { games: [game], versions: [], charts: [] },
        web_game_seats: { owner: false, candidates: [], box: { user_id: "other", eligible: true, revision: 1 },
          chart: { user_id: "another", eligible: true, revision: 1 } },
        roster_entries: players.map(p => ({ id: p.id, display_name: p.name, jersey_number: p.number, version: 1, archived_at: null })),
        roster_entry_revisions: players.map(p => ({ roster_id: p.id, display_name: p.name, jersey_number: p.number, version: 1 })),
        stat_versions: [], stat_edit_requests: [], stat_datasets: [],
      };
      expect(data).toHaveProperty(name);
      await route.fulfill({ headers, json: data[name] });
    });
    await page.goto("/");
    await page.getByRole("button", { name: /Open assigned plus\/minus/ }).tap();
    const station = page.getByRole("region", { name: "Plus/minus recorder" });
    const pick = (index: number) => station.locator(`[data-pm="p${index}"]`);
    const confirm = station.getByRole("button", { name: "Confirm sub" });
    for (let i = 0; i < 5; i++) await pick(i).tap();
    await station.getByRole("button", { name: "Start tracking" }).tap();
    await expect(station.getByText("On court")).toBeVisible();
    await pick(0).tap();
    await pick(5).tap();
    const timing = station.locator(".pm-confirm small[role=status]");
    await expect(timing).toContainText("If confirmed now: before play 1");
    offline = true;
    await expect(timing).toHaveText("Refresh lineup to verify the current five and score.");
    await expect(confirm).toBeDisabled();
    offline = false;
    await station.getByRole("button", { name: "Refresh lineup" }).tap();
    await expect(confirm).toBeEnabled();
    if (width === 768) {
      await expect(confirm).toBeInViewport({ ratio: 1 });
      await page.setViewportSize({ width: height, height: width });
    }
    tracking.plays.push([2, 0]);
    tracking.score = [2, 0];
    await expect(station.locator(".pm-bar")).toContainText("2–0");
    await expect(timing).toContainText("If confirmed now: after play 1 · 2–0");
    await expect(station.locator(".pm-confirm")).toContainText("Out #0 Avery West / In #5 Avery Wong");
    if (process.env.TEAMSTATS_PM_CAPTURE)
      await page.screenshot({ path: process.env.TEAMSTATS_PM_CAPTURE + "/lineup-" + (width === 768 ? "rotated-1024x768" : width + "x" + height) + ".png" });
    await expect(confirm).toBeInViewport({ ratio: 1 });
    expect((await station.locator(".pm-bar").boundingBox())!.y).toBeGreaterThanOrEqual(
      (await page.locator(".hub-context").boundingBox())!.height,
    );
    if (width === 768) {
      await confirm.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    } else await confirm.tap();
    await expect(station.getByText("Substitution saved", { exact: true })).toBeVisible();
    expect(saves).toBe(2);
    if (width === 768) await page.setViewportSize({ width, height });
    expect(tracking.runs[1]).toMatchObject({ at: 1, five: ["p5", "p1", "p2", "p3", "p4"] });
    if (browserName === "chromium") {
      // Exercise native touch panning and capture on a diagonal across rows.
      const touch = await page.context().newCDPSession(page);
      const start = (await pick(1).boundingBox())!;
      const end = (await pick(6).boundingBox())!;
      expect(Math.min(start.y, end.y)).toBeGreaterThanOrEqual((await page.locator(".hub-context").boundingBox())!.height);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        await touch.send("Input.dispatchTouchEvent", {
          type: i === 0 ? "touchStart" : "touchMove",
          touchPoints: [{
            x: (start.x + start.width / 2) * (1 - t) + (end.x + end.width / 2) * t,
            y: (start.y + start.height / 2) * (1 - t) + (end.y + end.height / 2) * t,
          }],
        });
      }
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await touch.detach();
    } else {
      await pick(1).dragTo(pick(6));
    }
    await expect(confirm).toBeEnabled();
    await confirm.tap();
    await expect(page.getByText(/Change unconfirmed/)).toBeVisible();
    await expect(timing).toHaveText("Refresh lineup to verify the current five and score.");
    await expect(station.getByText(/Saved to team/)).toHaveCount(0);
    await expect(confirm).toBeDisabled();
    const refresh = page.getByRole("button", { name: "Refresh lineup" });
    await expect(refresh).toBeInViewport({ ratio: 1 });
    offline = false;
    await refresh.tap();
    await expect(refresh).toHaveCount(0);
    await expect(station.locator(".pm-columns > div:first-child [data-pm=p6]")).toBeVisible();
    await expect(station.locator("[aria-pressed=true]")).toHaveCount(0);
    expect(saves).toBe(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
