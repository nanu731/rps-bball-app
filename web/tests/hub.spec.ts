import { expect, test } from "@playwright/test";

import { goToTeamPage, openTeamMenu, teamSections } from "./team-navigation";

for (const view of ["player", "coach", "manager", "reviewer", "owner", "delayed list", "lost reply", "lost reply after reload", "stalled first load"] as const) {
  const role = view === "delayed list" || view.startsWith("lost reply") || view === "stalled first load" ? "owner" : view;
  test(view === role ? `${role} opens the single team and sees role-appropriate actions` : `Owner approval recovers from a ${view}`, async ({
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
    const canEditRoster = role === "coach" || role === "owner";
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
    const players: {id:string; first_name:string; last_name:string; display_name:string; number:string; version:number}[] = [];
    if (role === "player" || role === "owner" || role === "coach") players.push({ id: "sample-player", first_name: "Sample", last_name: "Player", display_name: "Sample Player", number: "12", version: 1 });
    let hasRosterLink = role === "player";
    let approved = false, decisions = 0, holdList = view === "delayed list" || view === "stalled first load";
    let releaseList!: () => void;
    const delayed = new Promise<void>(resolve => { releaseList = resolve; });
    let listStarted!: () => void;
    const waiting = new Promise<void>(resolve => { listStarted = resolve; });
    if (holdList) await page.clock.install();
    if (role === "coach") {
      for (let i = 1; i <= 15; i++) players.push({
        id: "roster-player-" + i, first_name: "Fixture", last_name: "Player " + i,
        display_name: "Fixture Player " + i, number: String(i + 30), version: 1,
      });
    }
    let accountLinked = false;
    const posts = [
      {
        id: "test-post",
        title: "Test announcement",
        message: "Synthetic team message.",
        posted_at: "2037-01-01T12:00:00Z",
        revision: 1,
        author_name: "Sample Coach",
        can_edit: staff,
        pinned: false,
      },
    ];
    let practiceAssigned = false;
    let lookupFailed = false;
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
      if (name === "web_review_join_request") {
        decisions++;
        approved = true;
        if (view.startsWith("lost reply")) return route.abort("failed");
        return route.fulfill({json: {id:"request", status:"approved", confirmed_role:"manager"}, headers});
      }
      if ((approved || view === "stalled first load") && name === "web_list_join_requests" && holdList) {
        listStarted();
        await delayed;
      }
      if (name === "web_save_roster_player") {
        const args = request.postDataJSON();
        expect(role).toBe("coach");
        expect(args).toMatchObject({p_roster_id: "roster-player-15", p_expected_version: 1, p_jersey_number: "23"});
        const saved = players.find(player => player.id === args.p_roster_id)!;
        saved.number = args.p_jersey_number;
        saved.version++;
        return route.fulfill({json: saved.id, headers});
      }
      if (name === "team_link_player_account") {
        expect(role).toBe("owner");
        expect(request.postDataJSON()).toMatchObject({p_user_id:"eligible", p_player_id:"sample-player", p_expected_access_revision:2});
        accountLinked = true;
        return route.fulfill({json:{},headers});
      }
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
          revision: 1,
          author_name: "Sample Staff",
          can_edit: staff,
        pinned: false,
        });
        return route.fulfill({ json: args.p_id, headers });
      }
      if (name === "web_change_announcement") {
        const { p_post_id, p_action, p_expected_revision, p_title } = request.postDataJSON();
        expect(staff).toBe(true);
        const row = posts.find((post) => post.id === p_post_id)!;
        expect(p_expected_revision).toBe(row.revision);
        row.revision++;
        if (p_action === "edit") row.title = p_title;
        if (p_action === "pin") row.pinned = true;
        if (p_action === "withdraw") posts.splice(posts.indexOf(row), 1);
        return route.fulfill({ json: row.revision, headers });
      }
      if (name === "team_player_accounts") expect(new URL(request.url()).searchParams.get("order")).toMatch(/^user_id/);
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
          is_owner: role === "owner",
          access_revision: accountLinked ? 3 : approved ? 2 : 1,
        },
        web_roster: { can_edit: canEditRoster, players:players.map(p=>({...p,account_linked:accountLinked})) },
        web_roster_link_candidates:{revision:2,accounts:[{id:"eligible", name:"Sample Player",email:"sample@example.invalid"}]},
        web_stats_export_access: { allowed: role === "owner" || role === "coach" },
        web_announcements: { can_post: staff, posts },
        games: [],
        roster_entries: [],
        roster_entry_revisions: [],
        team_administrator_identities: [], team_memberships: ["member-a", "member-b"].map(user_id => ({user_id, status: "active", web_role: user_id === "member-a" ? "coach" : null})), web_list_join_requests: [{ id:"request", user_id:"applicant", notification:"manual_review", notification_error:"configuration", revision:approved?2:1, first_name:"Test", last_name:"Manager", requested_role:"manager", verified_email:"manager@example.invalid", current_verified_email:"manager@example.invalid", status:approved?"approved":"pending", confirmed_role:approved?"manager":null }],
        web_seasons: [],
        web_season_games: [],
        team_player_accounts: hasRosterLink ? [{player_id:"sample-player"}] : [],
        web_sessions: [], web_practice_shooting_tallies: [],
        web_team_work: practiceAssigned ? [{ kind: "practice", target: "practice", title: "Test practice",
          date: "2037-01-02", reason: "assigned", hoop: null, session: null }] : [],
      };
      if (name === "web_sessions" && new URL(request.url()).searchParams.get("kind") === "eq.practice" && role !== "reviewer") {
        replies.web_sessions = [{ id: "practice", team_id: team, kind: "practice", accepted_snapshot_id: "saved",
          saved: { id: "saved", team_id: team, session_id: "practice", practice_id: "practice", kind: "practice", date: "2037-01-02",
            observations: [{ id: "shot", playerID: "sample-player", note: "Hoop 1 · 1 · Right elbow",
              values: { made: "1", attempts: "1" }, template: { id: "92b0e320-f0e6-44c9-bd56-f9b5e27daa03" } }] } }];
      }
      if (name === "web_team_work" && lookupFailed) return route.fulfill({ headers, status: 500, json: { code: "test" } });
      expect(replies, name).toHaveProperty(name);
      return route.fulfill({ json: replies[name], headers });
    });
    if (role === "coach" || role === "owner") await page.setViewportSize({ width: 1024, height: 768 });
    if (role === "manager") await page.setViewportSize({ width: 1194, height: 834 });
    if (role === "player") await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Test announcement" })).toBeVisible();
    await page.getByRole("button", {name:"Refresh announcements"}).click();
    await expect(page.getByText("Announcements are up to date.", {exact:true})).toBeVisible();
    await goToTeamPage(page, "Stats");
    const stats = page.locator(".team-stats");
    if (role === "player") await stats.getByRole("button", { name: "Team stats", exact: true }).click();
    await stats.getByRole("button", { name: "Practice shot charts", exact: true }).click();
    if (role === "reviewer") {
      await expect(stats.getByText("No practice shooting attempts have been saved for this team yet.")).toBeVisible();
    } else {
      await expect(stats.getByRole("region", { name: "Team shot chart", exact: true })).toBeVisible();
      await expect(stats.getByText("1/1 made · 100%")).toBeVisible();
    }
    await expect(stats.getByLabel("Games included")).toHaveCount(0);
    const brand = page.getByRole("button", { name: "TeamStats home, Announcements" });
    if (role === "manager") {
      await goToTeamPage(page, "Settings");
      await page.getByLabel("Show my assignments shortcut on Announcements").check();
      lookupFailed = true;
      await goToTeamPage(page, "Announcements");
      const work = page.getByRole("region", { name: "Team work" });
      await expect(work.getByText(/Team work could not be checked/)).toBeVisible();
      lookupFailed = false;
      practiceAssigned = true;
      await work.getByRole("button", { name: "Refresh" }).click();
      const shortcut = page.getByRole("button", { name: /Open assigned practice/ });
      await expect(shortcut).toBeVisible();
      await expect(page.getByRole("button", { name: "All game assignments" })).toHaveCount(0);
      practiceAssigned = false;
      await shortcut.click();
      await expect(page.getByText(/This assignment or review is no longer available/)).toBeVisible();
      await page.emulateMedia({ colorScheme: "dark" });
      for (const [preference, scheme] of [["Light", "light"], ["Dark", "dark"], ["Use device setting", "dark"]]) {
        await goToTeamPage(page, "Settings");
        await page.getByRole("radio", { name: preference, exact: true }).check();
        await goToTeamPage(page, "Stats");
        await expect(stats).toHaveCSS("color-scheme", scheme);
        const drawer = await openTeamMenu(page);
        await expect(drawer).toHaveCSS("color-scheme", scheme);
        await page.keyboard.press("Escape");
        await expect(drawer).toBeHidden();
      }
      await page.emulateMedia({ colorScheme: "light" });
      await expect(stats).toHaveCSS("color-scheme", "light");
      await brand.focus();
      await brand.press("Enter");
    } else {
      await brand.click();
    }
    await expect(page.getByRole("heading", {name:"Test announcement"})).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    if (role === "owner") {
      await goToTeamPage(page, "Games");
      const grouping = page.getByRole("button", {name: "Game seasons"});
      await expect(grouping).toHaveCount(0);
      await goToTeamPage(page, "Settings");
      await expect(grouping).toBeVisible();
      if (view === "owner") {
        await expect(page.getByText("1 pending request", {exact:true})).toBeVisible();
        const chunks = page.getByRole("group", {name:"Settings", exact:true}).getByRole("heading", {level:2});
        await expect(chunks).toHaveText(["Team management", "Display"]);
        await page.setViewportSize({width:320,height:800});
        const zoom = await page.addStyleTag({content:":root { font-size: 200%; }"});
        const menu = page.getByRole("button", {name:"Menu", exact:true});
        const bounds = await menu.boundingBox();
        expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(320);
        await menu.click();
        await expect(page.getByRole("navigation", {name:"Team section"})).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(menu).toBeFocused();
        await zoom.evaluate(style => style.remove());
        await page.setViewportSize({width:1440,height:1000});
      }
      await page.getByRole("button", {name: "Signup requests", exact: true}).click();
      const row = page.locator("#access-requests article").filter({hasText:"Test Manager"});
      if (view === "stalled first load") {
        await waiting;
        await expect(page.locator("#access-requests .page-skeleton")).toBeVisible();
        await page.clock.fastForward(13000);
        const retry = page.getByRole("button", {name:"Retry loading signup requests"});
        await expect(retry).toBeEnabled();
        await expect(page.locator("#access-requests .page-skeleton")).toHaveCount(0);
        holdList = false;
        releaseList();
        await retry.click();
        await expect(row.getByRole("checkbox")).toBeEnabled();
        expect(decisions).toBe(0);
        return;
      }
      if (view === "owner") {
        await row.getByText("Owner notification", {exact:true}).click();
        await expect(row.getByRole("button", {name:"Allow notification retry"})).toBeEnabled();
      }
      const decline = row.getByRole("button", {name:"Decline request"});
      await decline.click();
      const declineDialog = page.getByRole("dialog", {name:"Decline Test Manager?"});
      await expect(declineDialog).toContainText("Requested manager access");
      await page.keyboard.press("Escape");
      await expect(decline).toBeFocused();
      expect(decisions).toBe(0);
      await row.getByRole("checkbox").check();
      await row.getByRole("button", {name:"Approve selected role"}).click();
      const decision = page.getByRole("dialog", {name:"Approve Test Manager?"});
      await expect(decision).toContainText("Grant manager access");
      expect(decisions).toBe(0);
      await decision.getByRole("button", {name:"Confirm approval"}).click();
      const receipt = page.getByText("Test Manager approved as manager.", {exact:true});
      if (view.startsWith("lost reply")) {
        const recovery = page.getByRole("dialog", {name:"Decision not yet confirmed"});
        await expect(recovery).toContainText("Test Manager");
        if (view === "lost reply after reload") {
          await recovery.getByRole("button", {name:"Check later"}).click();
          await expect(page.getByText(/Decision not yet confirmed for Test Manager/)).toBeVisible();
          await page.reload();
          await expect(page.getByRole("region", {name:"Owner access requests"})).toBeVisible();
          await page.getByRole("button", {name:"Check approval status",exact:true}).click();
        } else {
          await recovery.getByRole("button", {name:"Check approval status",exact:true}).click();
        }
        await expect(receipt).toBeVisible();
        await expect(row).toContainText("Confirmed role: manager");
        expect(decisions).toBe(1);
        return;
      }
      await expect(receipt).toBeVisible();
      if (view === "delayed list") {
        await waiting;
        await expect(row).toContainText("Confirmed role: manager");
        await expect(page.locator("#access-requests .page-skeleton")).toHaveCount(0);
        await page.clock.fastForward(13000);
        await expect(page.getByRole("button",{name:"Retry loading signup requests"})).toBeEnabled();
        await expect(receipt).toBeVisible();
        holdList = false;
        releaseList();
        await page.getByRole("button",{name:"Retry loading signup requests"}).click();
        await expect(page.getByRole("button",{name:"Refresh signup requests"})).toBeEnabled();
        await page.reload();
        await expect(row).toContainText("Confirmed role: manager");
        expect(decisions).toBe(1);
        return;
      }
      await expect(row).toContainText("Confirmed role: manager");
      await expect(row.getByText("Owner notification", {exact:true})).toHaveCount(0);
      await expect(row).not.toContainText("server-controlled");
      await expect(page.locator("#access-requests .page-skeleton")).toHaveCount(0);
      await page.getByRole("button", {name: "Team members", exact: true}).click();
      const member = page.getByLabel("Existing active member");
      const roleChoice = page.getByLabel("Permission preset");
      await member.selectOption("member-a");
      await expect(page.getByText("Current role: coach", {exact:true})).toBeVisible();
      await roleChoice.selectOption("manager");
      await page.getByText("Advanced permissions", {exact:true}).click();
      const capability = page.getByLabel("Access to give or remove");
      await expect(capability.locator('option[value="roster.manage"]')).toHaveCount(0);
      await capability.selectOption("stats.record");
      await page.getByRole("button", {name:"Apply role permissions"}).click();
      const permissionDialog = page.getByRole("dialog", { name: "Apply manager permissions to Account member-a?" });
      await permissionDialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await member.selectOption("member-b");
      await expect(roleChoice).toHaveValue("");
      await expect(capability).toHaveValue("");
      await expect(page.getByRole("button", {name:"Apply role permissions"})).toBeDisabled();
      await expect(page.getByRole("button", {name:"Allow selected access"})).toBeDisabled();
      await grouping.click();
      await expect(page.getByLabel("Season name")).toBeVisible();
      await goToTeamPage(page,"Roster");
      await page.getByRole("button",{name:"Open profile for Sample Player"}).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("button",{name:"Link account"}).click();
      await dialog.getByLabel("Choose an approved player account").selectOption("eligible");
      await expect(dialog.getByText("Link sample@example.invalid to #12 Sample Player?")).toBeVisible();
      await dialog.getByRole("button",{name:"Link account"}).click();
      await expect(dialog.getByText("Account linked · sample@example.invalid")).toBeVisible();
      await expect(dialog.getByRole("button",{name:"Link account"})).toHaveCount(0);
      return;
    }
    if (staff) {
      const heading = await page.getByRole("heading", { name: "Announcements", exact: true }).boundingBox();
      const post = await page.getByRole("button", { name: "Post announcement", exact: true }).boundingBox();
      expect(heading).not.toBeNull();
      expect(post).not.toBeNull();
      expect(post!.x).toBeGreaterThanOrEqual(heading!.x + heading!.width);
      expect(Math.abs(post!.y + post!.height / 2 - heading!.y - heading!.height / 2)).toBeLessThan(3);
    }
    const nav = await openTeamMenu(page);
    await expect(nav.getByRole("button")).toHaveText([...teamSections]);
    await expect(nav.getByRole("button", { name: "Announcements" })).toHaveAttribute("aria-current", "page");
    if (role === "player") {
      const menu = page.getByRole("button", { name: "Menu", exact: true });
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
    }
    if (staff) {
      await goToTeamPage(page, "Stats");
      await expect(page.getByRole("heading", { name: "Team stats", exact:true })).toBeVisible();
      await expect(page.getByRole("button", { name: "My stats", exact:true })).toHaveCount(0);
    }
    await goToTeamPage(page, "Settings");
    await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Signup requests", exact: true })).toHaveCount(0);
    await goToTeamPage(page, "My profile");
    await expect(page.getByRole("heading", { name: "My profile", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "View my stats", exact: true })).toHaveCount(role === "player" ? 1 : 0);
    await expect(page.getByText("Account verified", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out of this browser" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Team", exact: true })).toHaveCount(0);
    await goToTeamPage(page, "Games");
    const results = page.locator(".published-results");
    await expect(results.getByRole("heading", { name: "Game results", exact: true })).toBeVisible();
    await expect(
      results.getByText("No published results yet", { exact: true }),
    ).toBeVisible();
    await expect(results.getByRole("combobox")).toHaveCount(0);
    await expect(results.getByRole("navigation")).toHaveCount(0);
    const mine = results.getByRole("button", {name:"My stats",exact:true});
    if (role === "player") {
      await mine.click();
      await expect(results.getByRole("heading",{name:"My stats",exact:true})).toBeVisible();
      await expect(results.getByText("No personal stats published yet")).toBeVisible();
      await results.getByRole("button",{name:"Back to team results"}).click();
    } else {
      await expect(mine).toHaveCount(0);
    }
    if (staff || role === "reviewer") {
      await page.getByRole("button", { name: "Record stats", exact: true }).click();
      await expect(page.getByRole("searchbox")).toHaveCount(0);
      if (staff) await expect(page.getByRole("button", { name: "Add first game" })).toBeVisible();
      else await expect(page.getByText(/when team staff add them/)).toBeVisible();
      await page.getByRole("button", { name: "View results", exact: true }).click();
    }
    if (staff) {
      await page.getByRole("button",{name:"Add game",exact:true}).click();
      await expect(page.getByLabel("Opponent", {exact: true})).toBeVisible();
      await page.getByRole("button",{name:"Back to games",exact:true}).click();
    }
    await expect(page.getByRole("button", { name: /^Add (first )?game$/ })).toHaveCount(
      staff ? 1 : 0,
    );
    await goToTeamPage(page, "Practices");
    await expect(
      page.getByText("No practices yet.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Add practice", { exact: true })).toHaveCount(
      staff ? 1 : 0,
    );
    await goToTeamPage(page, "Roster");
    if (role === "player") {
      await page.getByRole("button",{name:"Open profile for Sample Player"}).click();
      await expect(page.getByRole("dialog").getByRole("button",{name:"Link account"})).toHaveCount(0);
      await page.getByRole("button",{name:"Done",exact:true}).click();
      await page.getByRole("button", { name: "My stats", exact: true }).click();
      const personal = page.locator(".team-stats");
      await expect(personal.getByRole("button", {name: "My stats", exact: true})).toHaveAttribute("aria-current", "page");
      await expect(personal.getByRole("navigation", {name: "Stats category"}).getByRole("button", {name: "Practice shot charts"})).toBeVisible();
      await goToTeamPage(page, "Roster");
    } else if (role === "coach") {
      await page.setViewportSize({width:390,height:844});
      const finder = page.getByRole("searchbox", { name: "Find by jersey or name" });
      await finder.fill("#45");
      await expect(page.getByText("Fixture Player 14", { exact: true })).toHaveCount(0);
      const row = page.getByRole("listitem").filter({hasText:"Fixture Player 15"});
      const edit = row.getByRole("button",{name:"Edit Fixture Player 15"});
      await edit.click();
      await expect(row.getByLabel("First name")).toBeFocused();
      await row.getByLabel("Jersey number").fill("23");
      await row.getByRole("button",{name:"Save player",exact:true}).click();
      await expect(finder).toHaveValue("");
      await expect(row.getByRole("status")).toHaveText("Fixture Player 15 saved.");
      await expect(row.getByRole("status")).toBeInViewport();
      await expect(edit).toBeFocused();
      await expect(row.getByText("#23",{exact:true})).toBeVisible();
      await edit.click();
      await row.getByRole("button", {name:"Cancel", exact:true}).click();
      await expect(edit).toBeFocused();
      await edit.click();
      await row.getByLabel("Jersey number").fill("24");
      await row.getByRole("button", {name:"Cancel", exact:true}).click();
      await page.getByRole("button", {name:"Discard changes", exact:true}).click();
      await expect(edit).toBeFocused();
      await expect(row.getByText("#23",{exact:true})).toBeVisible();
      await page.setViewportSize({width:320,height:800});
      const zoom = await page.addStyleTag({content:":root { font-size: 200%; }"});
      const name = await row.getByText("Fixture Player 15", {exact:true}).boundingBox();
      const control = await edit.boundingBox();
      expect(name?.width).toBeGreaterThan(100);
      expect(control!.y).toBeGreaterThan(name!.y);
      await zoom.evaluate(style => style.remove());
      await page.setViewportSize({width:1440,height:1000});
    } else {
      await expect(page.getByRole("heading", { name: "No players yet" })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Add player" })).toHaveCount(
      canEditRoster ? 1 : 0,
    );
    await expect(page.getByText("Add players from a CSV file", { exact: true })).toHaveCount(0);
    if (canEditRoster) {
      await page.getByRole("button", { name: "Add player", exact: true }).click();
      await expect(page.getByLabel("First name")).toBeVisible();
      await expect(page.getByLabel("Last name")).toBeVisible();
      await expect(page.getByLabel("Jersey number")).toBeVisible();
      const cancel = page.getByRole("button", { name: "Cancel", exact: true });
      await page.getByLabel("First name").fill("Sample");
      await cancel.click();
      const discard = page.getByRole("dialog", { name: "Discard unsaved roster edits?" });
      await expect(discard).toContainText("Sample");
      await page.keyboard.press("Escape");
      await expect(cancel).toBeFocused();
      await expect(page.getByLabel("First name")).toHaveValue("Sample");
      await cancel.click();
      await discard.getByRole("button", { name: "Discard changes" }).click();
      await expect(page.getByLabel("First name")).toHaveCount(0);
    }
    await goToTeamPage(page, "Announcements");
    const feed = page.getByRole("region", {
      name: "Announcements",
      exact: true,
    });
    await expect(
      feed.getByRole("heading", { name: "Test announcement", exact: true }),
    ).toBeVisible();
    await expect(feed.getByText("Sample Coach ·")).toBeVisible();
    const compose = feed.getByRole("button", {
      name: "Post announcement",
      exact: true,
    });
    await expect(feed.getByText("1 unread")).toBeVisible();
    await feed.getByRole("button", { name: "Mark as read" }).click();
    await expect(feed.getByText("1 unread")).toHaveCount(0);
    if (!staff) {
      await expect(compose).toHaveCount(0);
      await expect(feed.getByText("Manage announcement", { exact: true })).toHaveCount(0);
      await expect(feed.getByRole("button", { name: "Edit announcement" })).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Signup requests" }),
      ).toHaveCount(0);
      return;
    }
    await compose.click();
    await feed.getByLabel("Title", { exact: true }).fill("Discard this draft");
    await goToTeamPage(page, "Roster");
    const leave = page.getByRole("dialog", {name:"Leave without saving?"});
    await leave.getByRole("button", {name:"Keep editing"}).click();
    await expect(feed.getByLabel("Title", {exact:true})).toHaveValue("Discard this draft");
    await goToTeamPage(page, "Roster");
    await leave.getByRole("button", {name:"Leave without saving"}).click();
    await goToTeamPage(page, "Announcements");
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
    await feed.locator("article").filter({ hasText: "Synthetic post body." }).getByText("Manage announcement", { exact: true }).click();
    await feed.getByRole("button", { name: "Edit announcement" }).click();
    await feed.getByLabel("Title", { exact: true }).fill("Corrected synthetic announcement");
    await feed.getByRole("button", { name: "Save announcement" }).click();
    await expect(feed.getByRole("heading", { name: "Corrected synthetic announcement" })).toBeVisible();
    await feed.locator("article").filter({ hasText: "Synthetic post body." }).getByText("Manage announcement", { exact: true }).click();
    await feed.getByRole("button", { name: "Pin", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm pin" }).click();
    await expect(feed.getByText("Announcement pinned.")).toBeVisible();
    if (role === "manager") {
      posts.push({ id: "test-latest", title: "Newest synthetic announcement", message: "Test-only update.",
        posted_at: "2037-01-03T12:00:00Z", revision: 1, author_name: "Sample Staff", can_edit: false, pinned: false });
      await feed.getByRole("button", { name: "Refresh announcements" }).click();
      await expect(feed.getByRole("heading", { name: "Newest synthetic announcement" })).toBeVisible();
      await expect(feed.getByRole("heading", { name: "Corrected synthetic announcement" })).toBeVisible();
    }
    await feed.locator("article").filter({ hasText: "Synthetic post body." }).getByText("Manage announcement", { exact: true }).click();
    await feed.getByRole("button", { name: "Remove from team feed", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm removal" }).click();
    await expect(feed.getByRole("heading", { name: "Corrected synthetic announcement" })).toHaveCount(0);
    expect(posts).toHaveLength(role === "manager" ? 2 : 1);
    // A coach or manager may retain a roster link from a previous role.
    hasRosterLink = true;
    const lookup = page.waitForResponse(response => response.url().includes("/team_player_accounts?"));
    await goToTeamPage(page, "My profile");
    await lookup;
    await expect(page.getByRole("button", { name: "View my stats" })).toHaveCount(0);
  });
}
