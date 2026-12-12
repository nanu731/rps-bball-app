import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { goToTeamPage } from "./team-navigation";

for (const role of ["player", "owner"]) {
  test(`${role} stats include scrimmages only when selected`, async ({ page }) => {
    const api = "http://127.0.0.1:59992", team = "test-stats-team", player = "test-stats-player";
    const account = { id: "test-stats-" + role, email: role + "@example.invalid",
      email_confirmed_at: "2037-01-01", role: "authenticated" };
    const owner = role === "owner";
    const roster = [{ id: player, name: "TEST ONLY stats player", number: "12", version: 1 }];
    const games = [
      { id: "test-league", date: "2037-01-01", opponent: "TEST ONLY league game", game_type: "regularSeason" },
      { id: "test-playoff", date: "2037-01-02", opponent: "TEST ONLY playoff game", game_type: "playoff" },
      { id: "test-scrimmage", date: "2037-01-03", opponent: "TEST ONLY scrimmage", game_type: "scrimmage" },
    ].map(game => ({ ...game, team_id: team, home_away: "home", publication_generation: 1 }));
    const season = { id: "test-stats-season", name: "TEST ONLY season" };
    const resultsFor = (gameId?: string | null) => {
      const selected = games.filter(game => !gameId || game.id === gameId);
      return { games: selected, versions: selected.map(game => ({
        id: game.id + "-box", game_id: game.id, dataset_type: "box_scores",
        records: [{ playerID: player, values: { points: { "test-league": 8, "test-playoff": 12, "test-scrimmage": 40 }[game.id] } }],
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
    const points = stats.getByRole("row", { name: /TEST ONLY stats player/ });
    const chart = stats.locator("figcaption");
    const csv = async () => {
      const pending = page.waitForEvent("download");
      await stats.getByRole("button", { name: "Download stats (CSV)", exact: true }).click();
      return readFile((await (await pending).path())!, "utf8");
    };
    for (const view of owner ? ["Team stats"] : ["My stats", "Team stats"]) {
      if (view === "Team stats" && !owner) await stats.getByRole("button", { name: view, exact: true }).click();
      await expect(stats.getByRole("heading", { name: view, exact: true })).toBeVisible();
      await expect(scope).toHaveValue("all");
      await expect(points).toContainText("10.0");
      await expect(chart).toContainText("1 of 2 field goals made");
      if (view === "My stats") await expect(stats.getByRole("region", { name: "My published per-game averages" })).toContainText("10.0");
      expect(resultRequests).not.toContain("test-scrimmage");
      if (owner) expect(await csv()).not.toContain("TEST ONLY scrimmage");

      await scope.selectOption({ label: "All Games + Scrimmages" });
      await expect(points).toContainText("20.0");
      await expect(chart).toContainText("2 of 3 field goals made");
      await stats.getByRole("button", { name: "Totals", exact: true }).click();
      await expect(stats.locator("tfoot td").first()).toHaveText("60");
      if (owner) expect(await csv()).toContain("TEST ONLY scrimmage");

      await expect(scope.locator('option[value^="season:"]')).toHaveCount(0);

      await scope.selectOption("game:test-scrimmage");
      await expect(stats.locator("tfoot td").first()).toHaveText("40");
      await expect(chart).toContainText("1 of 1 field goals made");
      await stats.getByRole("button", { name: "Per game", exact: true }).click();
      await scope.selectOption({ label: "All Games" });
      await expect(points).toContainText("10.0");
      await expect(chart).toContainText("1 of 2 field goals made");
      resultRequests.length = 0;
    }
  });
}
