import { expect, test } from "@playwright/test";

test("the printed scorebook contains only the selected published game or season", async ({ page }) => {
  const api = "http://127.0.0.1:59995", team = "test-team", player = "test-player";
  const account = { id: "test-only-member", email: "player@example.invalid",
    email_confirmed_at: "2037-01-01", role: "authenticated" };
  const game = { id: "test-game", team_id: team, date: "2037-01-01", opponent: "TEST ONLY opponent",
    home_away: "home", game_type: "regularSeason", publication_generation: 1 };
  const season = { id: "test-season", name: "TEST ONLY season" };
  await page.addInitScript(({ api, account }) => {
    localStorage.setItem("teamstats-web-public-config", JSON.stringify({ url: api, key: "sb_publishable_test_only_print_fixture" }));
    localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify({ access_token: "TEST_ONLY",
      refresh_token: "TEST_ONLY", expires_at: Date.now() / 1000 + 3600, user: account }));
  }, { api, account });
  await page.route(api + "/**", async (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    const name = new URL(route.request().url()).pathname.split("/").at(-1)!;
    const replies: Record<string, unknown> = {
      user: account,
      web_signup_status: { has_access: true, configured: true, request: null },
      teams: [{ id: team, name: "TEST ONLY team" }],
      team_access: { team_id: team, user_id: account.id, can_propose_stats: false, capabilities: [],
        is_owner: false, access_revision: 1 },
      games: [game],
      roster_entries: [{ id: player, display_name: "TEST ONLY player", jersey_number: "02", version: 1, archived_at: null }],
      roster_entry_revisions: [], web_sessions: [], team_player_accounts: [], web_team_work: [],
      web_seasons: [season], web_season_games: [{ game_id: game.id, season_id: season.id }],
      web_results: { games: [game], charts: [], versions: [{ id: "test-published", game_id: game.id,
        dataset_type: "box_scores", records: [{ playerID: player, values: { points: 0, assists: null } }] }] },
    };
    expect(replies, name).toHaveProperty(name);
    return route.fulfill({ headers, json: replies[name] });
  });
  await page.goto("/");
  await page.evaluate(() => {
    window.print = () => {
      const scorebook = document.querySelector("#teamstats-scorebook-print");
      document.body.dataset.testPrint = scorebook?.textContent ?? "";
    };
  });
  const print = page.getByRole("button", { name: "Print scorebook", exact: true });
  await print.click();
  await expect(page.locator("body")).toHaveAttribute("data-test-print", /^Published scorebook · 2037-01-01 · TEST ONLY opponent/);
  await page.getByRole("button", { name: "Season", exact: true }).click();
  await print.click();
  await expect(page.locator("body")).toHaveAttribute("data-test-print", /^Published scorebook · TEST ONLY season/);
  await expect(page.locator("body")).not.toHaveAttribute("data-test-print", /opponent|Account and team/);
});
