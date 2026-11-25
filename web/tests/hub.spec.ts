import { expect, test } from "@playwright/test";

for (const role of ["player", "coach", "manager", "reviewer"] as const) {
  test(`${role} opens the single team and sees role-appropriate actions`, async ({
    page,
  }) => {
    const api = "http://127.0.0.1:59999";
    const team = "test-team";
    const user = {
      id: "test-" + role,
      email: role + "@example.invalid",
      email_confirmed_at: "2037-01-01",
      aud: "authenticated",
      role: "authenticated",
    };
    const staff = role === "coach" || role === "manager";
    await page.addInitScript(
      ({ api, user }) => {
        localStorage.setItem(
          "teamstats-web-public-config",
          JSON.stringify({
            url: api,
            key: "sb_publishable_test_only_browser_fixture",
          }),
        );
        localStorage.setItem(
          "teamstats-web-auth:" + api,
          JSON.stringify({
            access_token: "TEST_ONLY",
            refresh_token: "TEST_ONLY",
            expires_at: Date.now() / 1000 + 3600,
            user,
          }),
        );
      },
      { api, user },
    );
    const posts = [
      {
        id: "test-post",
        title: "Test announcement",
        message: "Synthetic team message.",
        posted_at: "2037-01-01T12:00:00Z",
      },
    ];
    await page.route(api + "/**", async (route) => {
      const request = route.request();
      const name = new URL(request.url()).pathname.split("/").at(-1)!;
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      };
      if (request.method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const capabilities = staff
        ? ["stats.record", "sessions.manage", "sessions.record", "plans.manage"]
        : role === "reviewer"
          ? ["stats.review"]
          : [];
      if (name === "web_post_announcement") {
        expect(staff).toBe(true);
        const args = request.postDataJSON();
        expect(args).toMatchObject({
          p_team_id: team,
          p_title: "New test announcement",
          p_message: "Synthetic post body.",
        });
        expect(args.p_id).toBeTruthy();
        posts.unshift({
          id: args.p_id,
          title: args.p_title,
          message: args.p_message,
          posted_at: "2037-01-02T12:00:00Z",
        });
        return route.fulfill({ json: args.p_id, headers });
      }
      const replies: Record<string, unknown> = {
        user,
        teams: [{ id: team, name: "TEST ONLY team" }],
        web_signup_status: {
          has_access: true,
          configured: true,
          request: null,
        },
        team_access: {
          team_id: team,
          user_id: user.id,
          capabilities,
          can_propose_stats: staff,
          is_owner: false,
          access_revision: 1,
        },
        web_roster: { can_edit: role === "coach", players: [] },
        web_announcements: { can_post: staff, posts },
        games: [],
        roster_entries: [],
        roster_entry_revisions: [],
        web_seasons: [],
        web_season_games: [],
        team_player_accounts: role === "player" || role === "coach" ? [{player_id:"sample-player"}] : [],
        team_memberships: [{web_role:role}],
        web_sessions: [],
      };
      expect(replies, name).toHaveProperty(name);
      return route.fulfill({ json: replies[name], headers });
    });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Team section" });
    await expect(nav.getByRole("button")).toHaveText([
      "Games",
      "Practices",
      "Announcements",
      "Roster",
    ]);
    const results = page.locator(".published-results");
    await expect(
      results.getByText("No published results yet", { exact: true }),
    ).toBeVisible();
    await expect(results.getByRole("combobox")).toHaveCount(0);
    await expect(results.getByRole("navigation")).toHaveCount(0);
    const mine = results.getByRole("button", {name:"My stats",exact:true});
    if (role === "player") {
      await mine.click();
      await expect(results.getByRole("heading",{name:"My stats",exact:true})).toBeVisible();
      await results.getByRole("button",{name:"Back to team results"}).click();
    } else {
      await expect(mine).toHaveCount(0);
    }
    await page.locator(".account-details summary").click();
    await expect(
      page.getByRole("combobox", { name: "Team", exact: true }),
    ).toHaveCount(0);
    await page.locator(".account-details summary").click();

    await nav.getByRole("button", { name: "Games", exact: true }).click();
    if (staff) await page.getByRole("button",{name:"Record & review",exact:true}).click();
    await expect(page.getByText("Add game", { exact: true })).toHaveCount(
      staff ? 1 : 0,
    );
    await nav.getByRole("button", { name: "Practices", exact: true }).click();
    await expect(
      page.getByText("No practices yet.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Add practice", { exact: true })).toHaveCount(
      staff ? 1 : 0,
    );
    await nav.getByRole("button", { name: "Roster", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "No players yet" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Add player" })).toHaveCount(
      role === "coach" ? 1 : 0,
    );
    await nav
      .getByRole("button", { name: "Announcements", exact: true })
      .click();
    const feed = page.getByRole("region", {
      name: "Announcements",
      exact: true,
    });
    await expect(
      feed.getByRole("heading", { name: "Test announcement", exact: true }),
    ).toBeVisible();
    const compose = feed.getByRole("button", {
      name: "Post announcement",
      exact: true,
    });
    if (!staff) {
      await expect(compose).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Manage team" }),
      ).toHaveCount(0);
      return;
    }
    await compose.click();
    await feed.getByLabel("Title", { exact: true }).fill("Discard this draft");
    await feed.getByRole("button", { name: "Cancel", exact: true }).click();
    await nav.getByRole("button", { name: "Roster", exact: true }).click();
    await nav
      .getByRole("button", { name: "Announcements", exact: true })
      .click();
    await compose.click();
    await feed
      .getByLabel("Title", { exact: true })
      .fill("New test announcement");
    await feed
      .getByLabel("Message", { exact: true })
      .fill("Synthetic post body.");
    await feed.getByRole("button", { name: "Post to team" }).click();
    await expect(
      feed.getByRole("heading", { name: "New test announcement" }),
    ).toBeVisible();
    await expect(
      feed.getByText("Synthetic post body.", { exact: true }),
    ).toBeVisible();
    expect(posts).toHaveLength(2);
  });
}
