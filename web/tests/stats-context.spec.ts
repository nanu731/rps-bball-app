import { expect, test } from "@playwright/test";
import { goToTeamPage } from "./team-navigation";

for (const [role, width] of [["player", 375], ["manager", 820], ["coach", 1440]] as const) {
  test(`${role} keeps game coverage and a chosen teammate at ${width}px`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 940 });
    const api = "http://127.0.0.1:59993", team = "test-context", staff = role !== "player";
    const account = { id: "test-" + role, email: role + "@example.invalid", email_confirmed_at: "2037-01-01", role: "authenticated" };
    const roster = ["linked", "teammate", "bench"].map((id, i) => ({ id, name: "Test " + id, number: String(i), version: 1 }));
    const games = ["empty", "recorded"].map((id, i) => ({ id, team_id: team, date: "2037-01-0" + (i + 1),
      opponent: "Test club", game_type: "regularSeason", home_away: "home", publication_generation: i }));
    const records = [
      { playerID: "linked", values: { twosMade: 0, twosAttempts: 0, threesMade: 0, threesAttempts: 0, points: 0, assists: 0 } },
      { playerID: "teammate", values: { twosMade: 1, twosAttempts: 2, threesMade: 0, threesAttempts: 0, points: 2 } },
      { playerID: "bench", values: {} },
    ];
    const chart = { id: "chart", game_id: "recorded", snapshot_id: "saved", players: roster, title: "Test chart",
      events: [{ id: "shot", kind: "shot", team: "ours", playerID: "teammate", made: true, value: 2, x: .5, y: .5 }] };
    let firstStation = "";
    let published = true;
    await page.addInitScript(({ api, account }) => {
      localStorage.setItem("teamstats-web-public-config", JSON.stringify({ url: api, key: "sb_publishable_test_stats_context" }));
      localStorage.setItem("teamstats-web-auth:" + api, JSON.stringify({ access_token: "TEST_ONLY", refresh_token: "TEST_ONLY",
        expires_at: Date.now() / 1000 + 3600, user: account }));
    }, { api, account });
    await page.route(api + "/**", async route => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
      const name = new URL(request.url()).pathname.split("/").at(-1)!;
      const ids = name === "web_results_batch" ? request.postDataJSON().p_game_ids :
        name === "web_results" ? [request.postDataJSON().p_game_id] : [];
      const id = ids.includes("recorded") ? "recorded" : null;
      const replies: Record<string, unknown> = {
        user: account, web_signup_status: { configured: true, has_access: true, request: null },
        teams: [{ id: team, name: "Test team" }], web_announcements: { can_post: staff, posts: [] },
        team_access: { team_id: team, user_id: account.id, is_owner: false, can_propose_stats: staff,
          capabilities: staff ? ["stats.record", "stats.publish"] : [], access_revision: 1 },
        games, roster_entries: roster.map(p => ({ id: p.id, display_name: p.name, jersey_number: p.number, version: 1, archived_at: null })),
        roster_entry_revisions: [], web_sessions: [], team_player_accounts: staff ? [] : [{ player_id: "linked" }],
        web_team_work: [], web_seasons: [], web_season_games: [], web_stats_export_access: { allowed: role === "coach" },
        [name === "web_results_batch" ? name : "web_results"]: { games: games.filter(g => ids.includes(g.id)).map(g => firstStation && g.id === "recorded" ? { ...g, finish_report: {
          started: true, status: "partial", game_roster: roster, participation: {},
          box: firstStation === "box" ? { version_id: "v", records } : null,
          chart: firstStation === "chart" ? chart : null,
        }} : g),
          versions: published && id === "recorded" ? [{ id: "box", game_id: id, dataset_type: "box_scores", records }] : [],
          charts: published && id === "recorded" ? [chart] : [] },
      };
      expect(replies, name).toHaveProperty(name);
      await route.fulfill({ headers, json: replies[name] });
    });
    await page.goto("/");
    await goToTeamPage(page, "Stats");
    const stats = page.locator(".team-stats");
    if (!staff) {
      const scope = stats.getByLabel("Games included");
      await scope.selectOption("game:recorded");
      await expect(stats.locator(".stats-game-score span")).toHaveText("2");
      await expect(stats.locator(".personal-totals dd").first()).toHaveText("0");
      await scope.selectOption("all");
      await stats.getByRole("button", { name: "Team stats", exact: true }).click();
    }
    const table = stats.getByRole("table", { name: "Player statistics" });
    await expect(table).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(stats.getByText(/2 games selected/i)).toBeVisible();
    await expect(table.locator("tfoot td").first()).toHaveText("1");
    await expect(table.getByRole("row", { name: /Test linked/ }).locator('[data-metric="PTS"]')).toHaveText("0.0");
    await expect(table.getByRole("row", { name: /Test bench/ }).locator('[data-metric="PTS"]')).toHaveText("–");
    const groups = stats.getByRole("combobox", { name: "Columns", exact: true });
    await expect(groups).toHaveValue(width < 960 ? "Core stats" : "All columns");
    await groups.selectOption("Defense");
    await expect(table.locator("tfoot td[data-metric=STL]")).toBeVisible();
    await expect(table.locator("tfoot td[data-metric=PTS]")).toBeHidden();
    await groups.selectOption("All columns");
    await expect(stats.getByText(/percentages use combined attempts/i)).toBeVisible();
    const ranking = stats.getByRole("status").filter({ hasText: "Sorted by" });
    const initialOrder = "PRA (points + rebounds + assists) unavailable. Sorted by name, A to Z. Players with no games appear last.";
    await expect(table).toHaveAccessibleDescription(initialOrder);
    await expect(ranking).toHaveText(initialOrder);
    await expect(table.locator("thead [aria-sort]")).toContainText("Player");
    await expect(table.locator("tbody .stats-roster-name")).toHaveText(["Test linked", "Test teammate", "Test bench"]);
    await expect(table.getByRole("button", { name: "View #0 Test linked shots", exact: true })).toBeVisible();
    if (width < 1180) {
      const more = stats.getByRole("button", { name: "Scroll Player per-game averages right" });
      await expect(more).toBeVisible();
      expect((await more.boundingBox())!.y).toBeLessThan((await table.boundingBox())!.y);
      if (width === 820) await page.evaluate(() => document.documentElement.style.fontSize = "200%");
      else await page.setViewportSize({ width: 320, height: 760 });
      await expect(ranking).toBeInViewport({ ratio: 1 });
      await table.getByRole("button", { name: "AST", exact: true }).click();
      await expect(table).toHaveAccessibleDescription("Sorted by AST, highest first");
      await expect(table.locator('tbody [data-metric="AST"]')).toHaveText(["0.0", "–", "–"]);
      await table.getByRole("button", { name: "PTS", exact: true }).click();
      await expect(table.locator('tbody [data-metric="PTS"]')).toHaveText(["2.0", "0.0", "–"]);
      await table.getByRole("button", { name: "PTS", exact: true }).click();
      await expect(ranking).toHaveText("Sorted by PTS, lowest first");
      await expect(table.locator('tbody [data-metric="PTS"]')).toHaveText(["0.0", "2.0", "–"]);
      await expect(ranking).toBeInViewport({ ratio: 1 });
      expect(await ranking.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await table.locator("tbody .stats-roster-name").evaluateAll(names => names.every(name =>
        name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight))).toBe(true);
      expect(await table.locator("tbody th").evaluateAll(cells => cells.every(cell =>
        cell.querySelector("button")!.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 1))).toBe(true);
      await page.evaluate(() => document.documentElement.style.fontSize = "");
      await page.setViewportSize({ width, height: 940 });
    }
    if (width === 1440) {
      await page.evaluate(() => document.documentElement.style.fontSize = "200%");
      await expect(table.locator("thead tr:last-child th").first()).toBeVisible();
      await expect.poll(() => table.locator("thead tr:last-child th").evaluateAll(cells =>
        cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.textContent)
      )).toEqual([]);
      await page.evaluate(() => document.documentElement.style.fontSize = "");
    }
    await stats.getByRole("button", { name: "Shooting", exact: true }).click();
    await expect(groups).toHaveValue(width < 960 ? "Field goals" : "All columns");
    await groups.selectOption("3-pointers");
    await expect(table.getByRole("button", { name: "Sort 3PT attempts" })).toBeVisible();
    await groups.selectOption("All columns");
    const attempts = table.getByRole("button", { name: "Sort FG attempts" });
    const makes = table.getByRole("button", { name: "Sort FG makes" });
    const widths = () => table.locator(".courtside-pair-sorts button").evaluateAll(
      buttons => buttons.map(button => button.getBoundingClientRect().width),
    );
    const initialWidths = await widths();
    expect(Math.min(...initialWidths)).toBeGreaterThanOrEqual(44);
    await makes.click();
    await expect(ranking).toContainText("Sorted by FG makes");
    const sortedWidths = await widths();
    const left = (await attempts.boundingBox())!.x;
    await attempts.click();
    expect(await widths()).toEqual(sortedWidths);
    expect((await attempts.boundingBox())!.x).toBeCloseTo(left, 0);
    await groups.selectOption("Free throws");
    await stats.getByRole("button", { name: /Show sort column · FGA/ }).click();
    await expect(attempts).toBeFocused();
    await expect(groups).toHaveValue("All columns");
    if (width === 820) {
      await page.evaluate(() => document.documentElement.style.fontSize = "200%");
      await page.setViewportSize({ width: 1024, height: 768 });
      await makes.focus();
      await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
      await expect(attempts).toBeFocused();
      await expect(attempts).toBeInViewport({ ratio: 1 });
      const gp = table.getByRole("button", { name: "GP", exact: true });
      const identity = table.locator("thead tr:last-child th").first();
      await table.evaluate(async t => {
        const column = t.querySelector("thead tr:last-child th:nth-child(2)")!;
        t.parentElement!.scrollLeft = column.getBoundingClientRect().width * 0.4;
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
      await expect.poll(async () => {
        const player = (await identity.boundingBox())!;
        const heading = (await gp.boundingBox())!;
        const right = await table.evaluate(t => t.parentElement!.getBoundingClientRect().right);
        return Math.round(Math.min(heading.x - player.x - player.width, right - heading.x - heading.width));
      }).toBeGreaterThanOrEqual(0);
      await page.evaluate(() => document.documentElement.style.fontSize = "");
      await page.setViewportSize({ width, height: 940 });
    }
    await expect(table).toHaveAccessibleDescription("Sorted by FG attempts, highest first");
    await table.getByRole("button", { name: "Player", exact: true }).click();
    await expect(ranking).toHaveText("Sorted by Player, A to Z");
    await expect(table.locator('tfoot [data-metric="FG"]')).toHaveText("1.0/2.0");
    await goToTeamPage(page, "Games");
    await expect(page.getByRole("button", { name: "Record stats", exact: true })).toHaveCount(staff ? 1 : 0);
    await expect(page.getByRole("button", { name: /Open assigned|Resume box score/ })).toHaveCount(0);
    const choice = page.getByRole("combobox", { name: "Player", exact: true });
    await choice.selectOption("teammate");
    await page.getByRole("button", { name: "View game stats" }).click();
    await expect(table.getByRole("row", { name: /Test teammate/ })).toHaveAttribute("aria-current", "true");
    const headingColor = await stats.locator(".stats-heading").evaluate(el => getComputedStyle(el).color);
    await expect(stats.getByText("Opponent score pending")).toHaveCSS("color", headingColor);
    await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
    await expect(stats.getByLabel("Shooter", { exact: true })).toHaveValue("teammate");
    await expect(stats.locator(".stats-game-score").getByText("Team score", { exact: true })).toBeVisible();
    const splits = stats.getByLabel("Shooting makes and attempts");
    await expect(splits).toContainText("1/2");
    await expect(stats.getByText("Box scores · All shot types, before chart filters")).toBeVisible();
    await expect(stats.locator("figcaption")).toContainText("1 of 1 field goals made");
    await stats.locator("summary").filter({ hasText: /^Chart filters/ }).click();
    await stats.getByLabel("Shot type").selectOption("3");
    await stats.getByRole("combobox", { name: "Show", exact: true }).selectOption("misses");
    await stats.locator("summary").filter({ hasText: /^Chart filters/ }).click();
    await expect(stats.locator("figcaption")).toContainText("Charted 3-pointers");
    await expect(stats.locator("figcaption")).toContainText("Misses only");
    await expect(stats.locator("figcaption")).toContainText("No recorded shots");
    const filters = stats.locator("summary").filter({ hasText: /^Chart filters/ });
    await expect(filters).toContainText("3-pointers");
    await filters.click();
    await stats.getByRole("button", { name: "Reset shot type & outcome" }).click();
    await expect(filters).toBeFocused();
    await expect(stats.locator("figcaption")).toContainText("1 of 1 field goals made");
    await expect(splits).toContainText("1/2");
    await stats.getByRole("button", { name: /Back to Games/ }).click();
    await expect(choice).toHaveValue("teammate");
    await page.getByRole("button", { name: "View game stats" }).click();
    await stats.getByRole("button", { name: "Shot chart", exact: true }).click();
    await stats.getByLabel("Shooter", { exact: true }).selectOption("linked");
    await stats.getByRole("button", { name: /Back to Games/ }).click();
    await expect(choice).toHaveValue("linked");
    await choice.selectOption("teammate");
    const refresh = page.getByRole("button", { name: "Refresh results" });
    firstStation = "chart";
    await refresh.click();
    await expect(page.getByText(/Recorded shooting from published shot charts/)).toBeVisible();
    await expect(page.getByText(/Official box score/)).toHaveCount(0);
    firstStation = "box";
    await refresh.click();
    await expect(page.getByText(/Official box score/)).toBeVisible();
    await expect(page.getByText(/Recorded shooting from published shot charts/)).toHaveCount(0);
    // A fresh response without published results must clear the old report for every role.
    firstStation = "";
    published = false;
    await refresh.click();
    await expect(page.getByText("No results published yet", { exact: true })).toBeVisible();
    await expect(page.locator("#published-box-score, #published-shot-charts")).toHaveCount(0);
    published = true;
    await refresh.click();
    await expect(page.locator("#published-box-score")).toBeVisible();
    await expect(choice).toHaveValue("teammate");
  });
}
