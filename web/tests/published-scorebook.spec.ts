import { expect, test } from "@playwright/test";

import { goToTeamPage } from "./team-navigation";

test("the printed scorebook contains only the selected published game or season", async ({ page }) => {
  const api = "http://127.0.0.1:59995", team = "test-team", player = "test-player";
  const account = { id: "test-only-member", email: "player@example.invalid",
    email_confirmed_at: "2037-01-01", role: "authenticated" };
  const game = { id: "test-game", team_id: team, date: "2037-01-01", opponent: "TEST ONLY opponent",
    home_away: "home", game_type: "regularSeason", publication_generation: 1 };
  const season = { id: "test-season", name: "TEST ONLY season" };
  const earlier = { ...game, id: "test-earlier-game", date: "2036-12-10", opponent: "TEST ONLY earlier opponent" };
  await page.addInitScript(({ api, account }) => {
    localStorage.setItem("teamstats-web-public-config", JSON.stringify({ url: api, key: "sb_publishable_test_only_print_fixture" }));
    localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify({ access_token: "TEST_ONLY",
      refresh_token: "TEST_ONLY", expires_at: Date.now() / 1000 + 3600, user: account }));
  }, { api, account });
  let seasons = [season];
  let linkedPlayer = "test-current-athlete";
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
      web_announcements: { can_post: false, posts: [] },
      games: [game, earlier],
      roster_entries: [
        { id: player, display_name: "TEST ONLY player", jersey_number: "02", version: 1, archived_at: null },
        { id: "test-current-athlete", display_name: "TEST ONLY athlete with no published row", jersey_number: "03", version: 1, archived_at: null },
      ],
      roster_entry_revisions: [], web_sessions: [], team_player_accounts: linkedPlayer ? [{ player_id: linkedPlayer }] : [], web_team_work: [],
      web_seasons: seasons, web_season_games: [{ game_id: game.id, season_id: season.id }],
      web_results: { games: [game], charts: [{ id: "test-chart", game_id: game.id, title: "TEST ONLY chart",
        snapshot_id: "test-published-chart", players: [], events: [
          { id: "court", kind: "shot", team: "ours", playerID: player, made: false, value: 2, x: .4, y: .6 },
          { id: "line", kind: "freeThrow", team: "ours", playerID: player, made: true, value: 1 },
          { id: "visitor", kind: "shot", team: "opponent", made: true, value: 2, x: .7, y: .6 },
        ] }], versions: [{ id: "test-published", game_id: game.id,
        dataset_type: "box_scores", records: [{ playerID: player.toUpperCase(), values: { points: 0, assists: null } }] }] },
    };
    if (name === "web_results" && route.request().postDataJSON().p_game_id === earlier.id) {
      replies.web_results = { games:[earlier], charts:[], versions:[{id:"first-box",game_id:earlier.id,dataset_type:"box_scores",
        records:[{playerID:player,values:{points:8,assists:2}}]}] };
    }
    expect(replies, name).toHaveProperty(name);
    return route.fulfill({ headers, json: replies[name] });
  });
  await page.goto("/");
  await goToTeamPage(page, "Games");
  await page.evaluate(() => {
    window.print = () => {
      const scorebook = document.querySelector("#teamstats-scorebook-print");
      document.body.dataset.testPrint = scorebook?.textContent ?? "";
    };
  });
  const jump = page.getByRole("link", { name: "View shot chart", exact: true });
  await expect(page.locator(".published-court figcaption")).toContainText("0 of 1 field goals made");
  await page.getByRole("button", { name: "Opponent", exact: true }).click();
  await expect(page.locator(".published-court figcaption")).toContainText("1 of 1 field goals made");
  await page.getByRole("button", { name: "Our team", exact: true }).click();
  await jump.focus();
  await jump.press("Enter");
  await expect(page.getByRole("heading", { name: "Shot charts", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "My stats", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No personal stats published for this selection" })).toBeVisible();
  await page.getByText("More actions · Compare earlier games", { exact: true }).click();
  await expect(page.getByLabel("Compare with an earlier game")).toBeVisible();
  await page.getByRole("button", { name: "Back to team results" }).click();
  await expect(page.getByText("More actions", { exact: true }).locator("..")).toHaveAttribute("open", "");
  const print = page.getByRole("button", { name: "Print scorebook", exact: true });
  await print.click();
  await expect(page.locator("body")).toHaveAttribute("data-test-print", /^Published scorebook · 2037-01-01 · TEST ONLY opponent/);
  await page.getByRole("button", { name: "Season", exact: true }).click();
  await print.click();
  await expect(page.locator("body")).toHaveAttribute("data-test-print", /^Published scorebook · TEST ONLY season/);
  await expect(page.locator("body")).not.toHaveAttribute("data-test-print", /opponent|Account and team/);

  // The saved Season preference outlives the team's season list.
  seasons = [];
  linkedPlayer = player;
  await page.reload();
  await goToTeamPage(page, "Games");
  await expect(page.getByRole("link", { name: "View shot chart", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "My stats", exact: true }).click();
  await expect(page.locator("#published-box-score")).toContainText("TEST ONLY player");
  await expect(page.getByRole("heading", { name: "No personal stats published for this selection" })).toHaveCount(0);
  await goToTeamPage(page, "My profile");
  await page.getByRole("button", { name: "View my stats", exact: true }).click();
  const stats = page.locator(".team-stats");
  const row = stats.getByRole("row", { name: /^TEST ONLY player/ });
  await expect(row.getByRole("cell").nth(0)).toHaveText("2");
  await expect(row.getByRole("cell").nth(1)).toHaveText("4.0");
  await expect(row.getByRole("cell").nth(3)).toHaveText("2.0 (1g)");
  await expect(stats.getByRole("button",{name:"My stats",exact:true})).toHaveAttribute("aria-current","page");
  await expect(stats.getByRole("heading",{name:"#02 TEST ONLY player"})).toBeVisible();
  await expect(stats.getByRole("row",{name:/athlete with no published row/})).toHaveCount(0);
  await expect(stats.getByLabel("Shooter",{exact:true})).toHaveCount(0);
  await expect(stats.locator("figcaption")).toContainText("0 of 1");
  await stats.getByLabel("Shot type").selectOption("3");
  await expect(stats.locator("figcaption")).toContainText("No recorded shots");
  const recent = stats.getByRole("button",{name:game.date+" · "+game.opponent});
  await recent.click();
  await expect(stats.locator(".game-box:visible tfoot")).toContainText("Player total");
  await stats.getByRole("button",{name:"Back to My stats",exact:true}).click();
  await expect(recent).toBeFocused();
  await expect(stats.getByLabel("Shot type")).toHaveValue("3");
  await stats.getByRole("button",{name:"Totals",exact:true}).click();
  await expect(stats.locator("tfoot td").first()).toHaveText("8");
  await stats.getByRole("button",{name:"Team stats",exact:true}).click();
  await expect(stats.getByRole("row", { name: /athlete with no published row/ }).getByRole("cell").first()).toHaveText("0");
  await stats.getByRole("combobox", {name:"Shooter",exact:true}).selectOption("opponent");
  await expect(stats.locator("figcaption")).toContainText("1 of 1 field goals made");
  await stats.getByRole("combobox", {name:"Show",exact:true}).selectOption("misses");
  await expect(stats.locator("figcaption")).toContainText("0 shown");
  await stats.getByRole("button",{name:"Totals",exact:true}).click();
  await expect(stats.locator("tfoot td").first()).toHaveText("8");
  await stats.getByLabel("Games included").selectOption("game:"+game.id);
  await expect(stats.locator("tfoot td").first()).toHaveText("0");

  seasons = [season];
  linkedPlayer = "test-current-athlete";
  await goToTeamPage(page, "Announcements");
  await goToTeamPage(page, "Stats");
  await expect(stats.getByLabel("Games included")).toHaveValue("season:"+season.id);
  await expect(stats.getByRole("heading",{name:/#03 TEST ONLY athlete/})).toBeVisible();
  await expect(stats.getByText("No personal box score recorded for these games yet.")).toBeVisible();
  await expect(stats.getByText(/Ask the team owner to link/)).toHaveCount(0);
  await expect(stats.getByRole("heading",{name:"Recent games"})).toHaveCount(0);
  linkedPlayer = "";
  const lookup = page.waitForResponse(response => response.url().includes("/team_player_accounts?"));
  await goToTeamPage(page, "My profile");
  await lookup;
  await expect(page.getByRole("button", { name: "View my stats" })).toHaveCount(0);
  await goToTeamPage(page, "Stats");
  await expect(stats.getByText(/Ask the team owner to link/)).toBeVisible();
  await expect(stats.getByRole("table")).toHaveCount(0);
  await stats.getByRole("button",{name:"Team stats"}).click();
  await expect(row).toBeVisible();
});
