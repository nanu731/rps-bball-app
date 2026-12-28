import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { goToTeamPage } from "./team-navigation";

for (const [role, width] of [["player", 390], ["player", 820], ["owner", 1180], ["owner", 1280], ["owner", 1440]] as const) {
  test(`${role} at ${width}px stats include scrimmages only when selected`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const api = "http://127.0.0.1:59992", team = "test-stats-team", player = "test-stats-player";
    const account = { id: "test-stats-" + role, email: role + "@example.invalid",
      email_confirmed_at: "2037-01-01", role: "authenticated" };
    const owner = role === "owner";
    const roster = [{ id: player, name: "TEST ONLY stats player", number: "12", version: 1 }];
    const games = [
      { id: "test-league", date: "2037-01-01", opponent: "TEST ONLY Harbor North", game_type: "regularSeason" },
      { id: "test-playoff", date: "2037-01-02", opponent: "TEST ONLY Harbor North", game_type: "playoff" },
      { id: "test-scrimmage", date: "2037-01-03", opponent: "TEST ONLY scrimmage", game_type: "scrimmage" },
    ].map(game => ({ ...game, team_id: team, home_away: "home", publication_generation: 1 }));
    const season = { id: "test-stats-season", name: "TEST ONLY season" };
    const resultsFor = (gameId?: string | null) => {
      const selected = games.filter(game => !gameId || game.id === gameId);
      return { games: selected, versions: selected.map(game => ({
        id: game.id + "-box", game_id: game.id, dataset_type: "box_scores",
        records: [{ playerID: player, values: game.id === "test-league"
          ? { points: 22, offensiveRebounds: 2, defensiveRebounds: 6, assists: 5,
              twosMade: 6, twosAttempts: 10, threesMade: 2, threesAttempts: 5, freeThrowsMade: 4, freeThrowsAttempts: 4 }
          : game.id === "test-playoff"
            ? { points: 12, twosMade: 2, twosAttempts: 4, threesMade: 2, threesAttempts: 4, freeThrowsMade: 2, freeThrowsAttempts: 2 }
            : { points: 40, twosMade: 6, threesMade: 0 } }],
      })), charts: selected.map(game => ({ id: game.id + "-chart", game_id: game.id,
        title: game.opponent, snapshot_id: game.id + "-snapshot", players: roster,
        events: [{ id: "shot", kind: "shot", team: "ours", playerID: player, made: game.id !== "test-league", value: 2, x: .35, y: .5 }],
      })) };
    };
    const resultRequests: (string | null)[] = [];
    await page.addInitScript(({ api, account }) => {
      localStorage.setItem("teamstats-web-public-config", JSON.stringify({ url: api, key: "sb_publishable_test_stats_scrimmage" }));
      localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify({ access_token: "TEST_ONLY",
        refresh_token: "TEST_ONLY", expires_at: Date.now() / 1000 + 3600, user: account }));
    }, { api, account });
    await page.route(api + "/**", async route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
      const name = new URL(request.url()).pathname.split("/").at(-1)!;
      if (name === "web_results_batch") {
        const ids: string[] = request.postDataJSON().p_game_ids;
        resultRequests.push(...ids);
        const parts = ids.map(resultsFor);
        return route.fulfill({ headers, json: { games: parts.flatMap(p => p.games),
          versions: parts.flatMap(p => p.versions), charts: parts.flatMap(p => p.charts) } });
      }
      if (name === "web_results") {
        const gameId = request.postDataJSON().p_game_id;
        resultRequests.push(gameId);
        return route.fulfill({ headers, json: resultsFor(gameId) });
      }
      const replies: Record<string, unknown> = {
        user: account, web_signup_status: { configured: true, has_access: true, request: null },
        teams: [{ id: team, name: "TEST ONLY stats team" }],
        team_access: { team_id: team, user_id: account.id, is_owner: owner, can_propose_stats: owner,
          capabilities: [], access_revision: 1 },
        web_announcements: { can_post: owner, posts: [] },
        games, roster_entries: [{ id: player, display_name: roster[0].name, jersey_number: "12", version: 1, archived_at: null }],
        roster_entry_revisions: [], web_sessions: [], team_player_accounts: [{ player_id: player }], web_team_work: [],
        web_seasons: [season], web_season_games: [],
        web_stats_export_access: { allowed: owner },
        web_stats_export: { results: resultsFor(), roster, player_id: null },
      };
      expect(replies, name).toHaveProperty(name);
      return route.fulfill({ headers, json: replies[name] });
    });
    await page.goto("/");
    await goToTeamPage(page, "Stats");
    const stats = page.locator(".team-stats");
    const scope = stats.getByLabel("Games included");
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await menu.click();
    const drawer = page.getByRole("dialog", { name: "Team menu" });
    await expect(drawer.getByRole("button", { name: "Stats", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(drawer.getByText("Current", { exact: true })).toHaveCount(0);
    await expect(drawer.getByRole("button", { name: "Close menu" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    const points = stats.getByRole("row", { name: /TEST ONLY stats player/ });
    const chart = stats.locator("figcaption");
    const personalPoints = stats.locator(".personal-totals dd").first();
    const pointsFor = (view: string) => view === "My stats" ? personalPoints : points.locator('[data-metric="PTS"]');
    const csv = async () => {
      const pending = page.waitForEvent("download");
      await stats.getByRole("button", { name: "Download stats (CSV)", exact: true }).click();
      return readFile((await (await pending).path())!, "utf8");
    };
    for (const view of owner ? ["Team stats"] : ["My stats", "Team stats"]) {
      if (view === "Team stats" && !owner) await stats.getByRole("button", { name: view, exact: true }).click();
      await expect(stats.getByRole("heading", { name: new RegExp("^" + view) })).toBeVisible();
      await expect(scope).toHaveValue("all");
      await expect(pointsFor(view)).toHaveText("17.0");
      if (view === "My stats") {
        const screen = width === 820 ? { width, height: 1024 } : { width: 320, height: 812 };
        await page.setViewportSize(screen);
        if (width === 820) await page.evaluate(() => document.documentElement.style.fontSize = "200%");
        const totals = stats.locator(".personal-totals");
        await expect(totals.getByLabel("Shooting makes and attempts")).toContainText("12/23");
        const brokenValues = await totals.locator("dd").evaluateAll(values => values.filter(dd => {
          const number = document.createRange();
          number.selectNodeContents(dd.firstChild!);
          return number.getClientRects().length !== 1 || dd.scrollWidth > dd.clientWidth;
        }).map(dd => dd.textContent));
        expect(brokenValues).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.width);
        await page.evaluate(() => document.documentElement.style.fontSize = "");
        await page.setViewportSize({ width, height: 844 });
      }
      if (view === "Team stats") {
        await expect(points.locator('[data-metric="FG%"]')).toHaveText("52.2%");
        const table = stats.getByRole("table", { name: "Player statistics" });
        await expect(table).toHaveAccessibleDescription("Sorted by PRA (points + rebounds + assists), highest first");
        await expect(table.locator("thead tr").last().getByRole("columnheader")).toHaveCount(16);
        const overflow = await table.evaluate(t => t.parentElement!.scrollWidth - t.parentElement!.clientWidth);
        if (width >= 1180) expect(overflow).toBeLessThanOrEqual(1);
        if (width < 1180) {
          const scroll = stats.getByRole("region", { name: "Player per-game averages" });
          await stats.getByRole("button", { name: "Scroll Player per-game averages right" }).click();
          await expect.poll(() => scroll.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
          await stats.getByRole("button", { name: "Scroll Player per-game averages left" }).click();
          await expect.poll(() => scroll.evaluate(element => element.scrollLeft)).toBe(0);
        }
        await points.focus();
        await points.press("Space");
        await expect(points).toHaveAttribute("data-highlighted", "true");
        await scope.focus();
        await expect(points).toHaveAttribute("aria-current", "true");
        const backgrounds = await points.evaluate(row => Array.from(row.children, cell => getComputedStyle(cell).backgroundColor));
        expect(new Set(backgrounds).size).toBe(1);
        const teamRow = stats.locator(".stats-average-footer tr");
        await expect(teamRow.getByRole("cell", { name: "5.0 (1g)", exact: true })).toBeVisible();
        await expect(teamRow.getByRole("cell", { name: "35.0 (1g)", exact: true })).toBeVisible();
      }
      if (view === "Team stats") await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
      await expect(chart).toBeVisible();
      await expect(chart).toContainText("1 of 2 field goals made");
      await stats.getByRole("button", { name: "Next shot", exact: true }).click();
      const overlap = stats.getByRole("button", { name: /Overlap 1 of 2/ });
      await expect(overlap).toBeVisible();
      const shotDetails = stats.locator(".stats-shot-details p");
      await expect(shotDetails).toContainText("Harbor North · 2037-01-01");
      await overlap.click();
      await expect(stats.getByRole("button", { name: /Overlap 2 of 2/ })).toBeVisible();
      await expect(shotDetails).toContainText("Harbor North · 2037-01-02");
      await expect(stats.getByText("Recorded shots from 2 of 2 games.", { exact: true })).toHaveCount(1);
      if (view === "Team stats") await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
      if (view === "My stats") await expect(stats.getByRole("region", { name: "My published per-game averages" })).toContainText("17.0");
      expect(resultRequests).not.toContain("test-scrimmage");
      if (owner) expect(await csv()).not.toContain("TEST ONLY scrimmage");

      await scope.selectOption({ label: "All Games + Scrimmages" });
      await expect(pointsFor(view)).toHaveText("24.7");
      if (view === "Team stats") await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
      await expect(chart).toContainText("2 of 3 field goals made");
      if (view === "Team stats") await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
      if (view === "Team stats") {
        await stats.getByRole("button", { name: "Shooting", exact: true }).click();
        const fg = points.locator('[data-metric="FG"]');
        await expect(fg).toHaveText(/Incomplete/);
        await expect(fg).not.toContainText("/");
        await expect(stats.locator('tfoot [data-metric="FG"]')).toHaveText(/Incomplete/);
        const sortAttempts = stats.getByRole("button", { name: "Sort FG attempts", exact: true });
        await sortAttempts.click();
        const fgHeader = stats.getByRole("columnheader").filter({
          has: page.getByRole("button", { name: "Sort FG attempts", exact: true }),
        });
        await expect(fgHeader).toHaveAttribute("aria-sort", "descending");
        await sortAttempts.click();
        await expect(fgHeader).toHaveAttribute("aria-sort", "ascending");
        await stats.getByRole("button", { name: "Box score", exact: true }).click();
      }
      await stats.getByRole("button", { name: "Totals", exact: true }).click();
      await expect(view === "My stats" ? personalPoints : stats.locator('tfoot [data-metric="PTS"]')).toHaveText("74");
      if (owner) expect(await csv()).toContain("TEST ONLY scrimmage");

      await expect(scope.locator('option[value^="season:"]')).toHaveCount(0);

      await scope.selectOption("game:test-scrimmage");
      await expect(pointsFor(view)).toHaveText("40");
      if (view === "Team stats") await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
      await expect(chart).toContainText("1 of 1 field goals made");
      if (view === "Team stats") await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
      await scope.selectOption({ label: "All Games" });
      await stats.getByRole("button", { name: "Per game", exact: true }).click();
      await expect(pointsFor(view)).toHaveText("17.0");
      if (view === "Team stats") await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
      await expect(chart).toContainText("1 of 2 field goals made");
      if (view === "Team stats") await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
      await scope.selectOption("game:test-league");
      const expectedCounts = ["22", "8", "5", "35"];
      for (const [index, value] of expectedCounts.entries()) {
        const cells = view === "My stats" ? stats.locator(".personal-totals dl").first().locator("dd") : points.getByRole("cell");
        await expect(cells.nth(index)).toHaveText(value);
      }
      if (view === "Team stats") {
        await stats.getByRole("button", { name: "Shooting", exact: true }).click();
        await expect(points.getByRole("cell", { name: "53.3%", exact: true })).toBeVisible();
        const playerChart = points.getByRole("button", { name: "View #12 TEST ONLY stats player shots", exact: true });
        await playerChart.click();
        await expect(stats.getByRole("combobox", { name: "Shooter", exact: true })).toHaveValue(player);
        await expect(stats.getByRole("heading", { name: "Shot chart" })).toBeFocused();
        await expect(stats.getByRole("region", { name: "Player game log" }).getByRole("cell", { name: "8/15", exact: true })).toBeVisible();
        await expect(stats.getByLabel("Additional recorded stats")).toContainText("CHG");
        await stats.getByRole("button", { name: "Back to shooting", exact: false }).click();
        await expect(playerChart).toBeFocused();
        await stats.getByRole("button", { name: "Box score", exact: true }).click();
        await playerChart.click();
        await expect(stats.getByRole("region", { name: "Player game log" }).getByRole("cell", { name: "8/15", exact: true })).toBeVisible();
        await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
        await scope.selectOption("all");
        await playerChart.click();
        const log = stats.getByRole("region", { name: "Player game log" });
        await expect(log.locator("time")).toHaveText(["2037-01-01", "2037-01-02"]);
        await log.getByRole("button", { name: "2037-01-01 · TEST ONLY Harbor North" }).click();
        await expect(scope).toHaveValue("game:test-league");
        await expect(stats.getByRole("heading", { name: "Shot chart" })).toBeFocused();
        await expect(stats.getByRole("combobox", { name: "Shooter", exact: true })).toHaveValue(player);
        await stats.getByRole("button", { name: "Back to box score", exact: false }).click();
      }
      if (!owner) {
        const nextView = view === "Team stats" ? "My stats" : "Team stats";
        await stats.getByRole("button", { name: nextView, exact: true }).click();
        await expect(scope).toHaveValue("game:test-league");
        if (nextView === "My stats") await expect(stats.locator(".personal-totals dd").nth(3)).toHaveText("35");
        else await expect(points.getByRole("cell", { name: "35", exact: true })).toBeVisible();
        await stats.getByRole("button", { name: view, exact: true }).click();
        await expect(scope).toHaveValue("game:test-league");
      }
      await goToTeamPage(page, "Announcements");
      await goToTeamPage(page, "Stats");
      await expect(menu).toBeFocused();
      await expect(scope).toHaveValue("game:test-league");
      await scope.selectOption("all");
      resultRequests.length = 0;
    }

    // Finish the same schedule with a signed-off five. The two Harbor games
    // share an opponent, so game history must use the date and game ID.
    const lineupRoster = [...roster, ...[1, 2, 3, 4, 5].map(i =>
      ({ id: "test-" + i, number: String(i), name: "Test " + i, version: 1 }))];
    for (const game of games) Object.assign(game, {
      finish_report: { started: true, status: "final", game_roster: lineupRoster, participation: {},
        box: { version_id: game.id + "-box", records: resultsFor(game.id).versions[0].records } },
    });
    await page.route("**/web_plus_minus", async route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
      const { p_action, p_game_id } = route.request().postDataJSON();
      expect(p_action).toBe("read");
      const plays = p_game_id === "test-league" ? [[15, 5], [7, 17]]
        : p_game_id === "test-playoff" ? [[7, 10], [5, 0]] : [[30, 20], [10, 12]];
      return route.fulfill({ headers, json: { finished: true, moves: {}, plays,
        score: plays.reduce(([a, b], [ours, theirs]) => [a + ours, b + theirs], [0, 0]),
        pending: [], flags: [], history: [], revision: 1,
        runs: [0, 1].map(at => ({ at, five: lineupRoster.slice(at, at + 5).map(p => p.id), adjust: [0, 0] })) } });
    });
    await scope.selectOption("all+scrimmages");
    await stats.getByRole("button", { name: "Plus/minus" }).click();
    const history = stats.getByRole("group", { name: "Game history" });
    const board = stats.getByRole("region", { name: "Lineup rankings" });
    const lineup = board.getByRole("button", { name: /#12 TEST/ });
    await expect(lineup).toContainText("+17");
    // The aggregate leader ranks second in the playoff game.
    if (width < 900) await lineup.click();
    await stats.locator("button.ps-line").filter({ hasText: "Jan 2" }).click();
    await expect(stats.getByText("7 scored · 10 allowed · 1 stint")).toBeVisible();
    await expect(lineup).toContainText("-3");
    await history.getByRole("button", { name: /2037-01-01/ }).click();
    await expect(lineup).toContainText("+10");
    await stats.getByRole("button", { name: /Back to all games/i }).click();
    await expect(scope).toHaveValue("all+scrimmages");
    await expect(lineup).toContainText("+17");
    await scope.selectOption("all");
    await expect(lineup).toContainText("+7");
    await expect(history.getByText(/TEST ONLY scrimmage/)).toHaveCount(0);
    await expect(stats.getByText("22 scored · 15 allowed · 2 stints")).toBeVisible();
    await stats.getByRole("button", { name: "Players", exact: true }).click();
    await expect(stats.getByRole("region", { name: "Player rankings" }).getByRole("button")
      .filter({ hasText: "TEST ONLY stats player" })).toContainText("+7");

    await goToTeamPage(page, "Games");
    const game = page.getByRole("combobox", { name: "Game", exact: true });
    await game.selectOption("test-playoff");
    await page.getByRole("button", { name: "View game stats" }).click();
    await expect(scope).toHaveValue("game:test-playoff");
    await expect(stats.locator(".stats-game-score")).toContainText("12");
    await page.getByRole("button", { name: /Back to Games/ }).click();
    await expect(game).toHaveValue("test-playoff");
    if (!owner) {
      await page.locator(".published-results").getByRole("button", {name: "My stats", exact: true}).click();
      await page.getByRole("button", {name: "View game stats"}).click();
      await expect(scope).toHaveValue("game:test-playoff");
      await expect(stats.getByRole("button", {name: "My stats", exact: true})).toHaveAttribute("aria-current", "page");
      await expect(personalPoints).toHaveText("12");
      await expect(stats.locator(".stats-game-score").getByText("Team score", { exact: true })).toBeVisible();
      await expect(stats.getByRole("heading", { name: "Shooting totals · Makes / attempts" })).toBeVisible();
      await page.getByRole("button", { name: /Back to Games/ }).click();
      await expect(game).toHaveValue("test-playoff");
      await expect(page.locator(".published-results").getByRole("heading", { name: "My stats", exact: true })).toBeVisible();
    }
  });
}
