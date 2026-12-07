import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { chooseSignedTeam, goToTeamPage } from "./team-navigation";

test("signed managers create, claim, hand off, cross-check and reopen a scrimmage", async ({
  browser,
  baseURL,
}) => {
  const file = process.env.TEAMSTATS_SIGNED_GAME_FIXTURE;
  test.skip(
    !file,
    "Requires synthetic accounts in an isolated local Auth/PostgREST stack.",
  );
  const setup = JSON.parse(readFileSync(file!, "utf8"));
  if (
    !setup.syntheticOnly ||
    new URL(setup.apiRoot).hostname !== "127.0.0.1" ||
    new URL(baseURL!).hostname !== "127.0.0.1"
  )
    throw Error(
      "This rehearsal requires a loopback app and synthetic local accounts.",
    );
  test.setTimeout(100000);
  const opponent = "TEST ONLY manager game " + Date.now();
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  async function as(role: "owner" | "recorder" | "clock" | "viewer") {
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    await page.addInitScript(
      ({ api, key, session }) => {
        localStorage.setItem(
          "teamstats-web-public-config",
          JSON.stringify({ url: api, key }),
        );
        if (!localStorage.getItem("teamstats-web-auth:" + api))
          localStorage.setItem(
            "teamstats-web-auth:" + api,
            JSON.stringify(session),
          );
      },
      {
        api: setup.apiRoot,
        key: setup.publishableKey,
        session: setup.actors[role].session,
      },
    );
    await page.goto("/");
    await chooseSignedTeam(page, setup.team);
    return page;
  }
  async function recordHub(page: Page) {
    await goToTeamPage(page, "Games");
    await button(page, "Record stats").click();
  }
  async function openGame(page: Page) {
    await recordHub(page);
    await page.getByRole("button", { name: new RegExp(opponent) }).click();
  }
  const owner = await as("owner");
  await recordHub(owner);
  await owner.getByText("Add game", { exact: true }).click();
  await owner.getByLabel("Opponent", { exact: true }).fill(opponent);
  await button(owner, "Select all").click();
  await owner.getByText("Assign managers (optional)", {exact:true}).click();
  await owner
    .getByRole("combobox", { name: "Box score stats manager", exact: true })
    .selectOption(setup.actors.recorder.id);
  await expect(owner.getByRole("radio", { name: "Regular season" })).toBeChecked();
  await owner.getByRole("radio", { name: "Scrimmage" }).check();
  const created = owner.waitForResponse(response =>
    new URL(response.url()).pathname.endsWith("/rpc/web_create_assigned_game"),
  );
  await button(owner, "Create team game").click();
  const result = await created;
  expect(result.ok()).toBe(true);
  expect((await result.json()).game_type).toBe("scrimmage");
  const assignments = owner.getByRole("region", {
    name: "Game recording assignments",
  });
  await expect(assignments).toBeVisible();
  const box = await as("recorder"),
    chart = await as("clock");
  await openGame(box);
  await openGame(chart);
  await button(chart, "Take this assignment: Shot chart").click();
  await expect(button(chart, "Open assigned shot chart")).toBeVisible();
  await expect(button(chart, "Open assigned box score stats")).toHaveCount(0);
  await expect(button(box, "Open assigned box score stats")).toBeVisible();
  await expect(button(box, "Take this assignment: Shot chart")).toHaveCount(0);

  // Exercise the owner handoff and restore before either recorder captures observations.
  await button(owner, "Refresh assignments").click();
  await assignments
    .getByText("Change shot chart manager", { exact: true })
    .click();
  const change = assignments.getByRole("group", {
    name: "Shot chart",
    exact: true,
  });
  await change
    .getByRole("combobox", { name: "Shot chart manager", exact: true })
    .selectOption(setup.actors.owner.id);
  await change.getByRole("button", { name: "Save assignment" }).click();
  await expect(button(owner, "Open assigned shot chart")).toBeVisible();
  await button(chart, "Refresh assignments").click();
  await expect(button(chart, "Open assigned shot chart")).toHaveCount(0);
  await change
    .getByRole("combobox", { name: "Shot chart manager", exact: true })
    .selectOption(setup.actors.clock.id);
  await change.getByRole("button", { name: "Save assignment" }).click();
  await expect(button(owner, "Open assigned shot chart")).toHaveCount(0);
  await button(chart, "Refresh assignments").click();
  await button(chart, "Open assigned shot chart").click();
  await button(chart, "Create team shot chart").click();

  await button(box, "Open assigned box score stats").click();
  await button(box, "Quick entry").click();
  const scorer = box
    .getByRole("group", { name: "Quick box-score player selection" })
    .getByRole("button")
    .first();
  await scorer.click();
  await button(box, "Record 2P make").click();
  await box.getByText("Opponent team shooting", { exact: true }).click();
  await button(box, "Record opponent 2P make").click();
  await button(box, "Save").click();
  const endBox = box.getByRole("region", { name: "End game and report" });
  await endBox.getByRole("button", { name: "End game", exact: true }).click();
  const boxDialog = box.getByRole("dialog", { name: "Confirm end game" });
  await expect(boxDialog.getByRole("radio")).toHaveCount(2);
  await boxDialog.getByRole("radio", { name: "Did not play (DNP)" }).check();
  await boxDialog.getByRole("button", { name: "Confirm end game" }).click();
  await box.getByRole("button", { name: "View report" }).click();
  await expect(
    endBox.getByRole("heading", { name: "Partial game report" }),
  ).toBeVisible();

  const quickPlayer = chart.getByRole("group", {
    name: "Quick player selection",
  });
  await quickPlayer.getByRole("button").first().click();
  await chart
    .locator("svg.court")
    .first()
    .click({ position: { x: 32, y: 48 } });
  await button(chart, "3 points").click();
  const capture = chart.locator(".capture-layout");
  async function saveShot(result: "Make" | "Miss") {
    const reply = chart.waitForResponse(
      (r) =>
        r.url().endsWith("/rpc/web_session_command") &&
        r.request().method() === "POST",
    );
    await capture.getByRole("button", { name: result, exact: true }).click();
    expect((await reply).ok()).toBe(true);
  }
  await saveShot("Make");
  await capture.getByRole("button", { name: "Opponent", exact: true }).click();
  await capture.locator("svg.court").click({ position: { x: 32, y: 48 } });
  await capture.getByRole("button", { name: "2 points", exact: true }).click();
  await saveShot("Miss");
  const endChart = chart.getByRole("region", { name: "End game and report" });
  await endChart.getByRole("button", { name: "End game", exact: true }).click();
  const chartDialog = chart.getByRole("dialog", { name: "Confirm end game" });
  await expect(chartDialog.getByRole("radio")).toHaveCount(0);
  const finished = chart.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc/web_end_game") && r.request().method() === "POST",
  );
  await chartDialog.getByRole("button", { name: "Confirm end game" }).click();
  const scorebook = await (await finished).json();
  await expect(chart.getByRole("dialog")).toContainText(
    "Shooting differences found",
  );
  await expect(chart.getByRole("dialog")).toContainText(
    "Points · Box 2 · Chart 3",
  );
  await expect(chart.getByRole("dialog")).toContainText(
    "Opponent · Twos made · Box 1 · Chart 0",
  );
  await chart.getByRole("button", { name: "View report" }).click();
  await box.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(box.getByRole("dialog")).toContainText(
    "Shooting differences found",
  );
  await box.getByRole("button", { name: "View report" }).click();
  await expect(endBox).toContainText("Did not play (DNP)");
  await box.reload();
  await openGame(box);
  await expect(
    box.getByRole("heading", { name: "Finished game report" }),
  ).toBeVisible();
  // Link the synthetic viewer to the recorded shooter with the signed owner's real team authority.
  const shooter = scorebook.chart.events.find(
    (e: { team: string }) => e.team === "ours",
  ).playerID;
  const ownerRpc = async (name: string, args: Record<string, unknown>) => {
    const result = await owner.request.post(
      setup.apiRoot + "/rest/v1/rpc/" + name,
      {
        headers: {
          apikey: setup.publishableKey,
          Authorization: "Bearer " + setup.actors.owner.session.access_token,
        },
        data: { p_team_id: setup.team, ...args },
      },
    );
    expect(result.status()).toBe(200);
    return result.json();
  };
  const access = await ownerRpc("team_access", {});
  await ownerRpc("team_link_player_account", {
    p_user_id: setup.actors.viewer.id,
    p_player_id: shooter,
    p_expected_access_revision: access.access_revision,
  });
  const viewer = await as("viewer");
  await goToTeamPage(viewer, "Stats");
  const filter = viewer.getByLabel("Games included");
  await filter.selectOption({
    label: await filter
      .locator("option")
      .filter({ hasText: opponent })
      .innerText(),
  });
  await button(viewer, "Totals").click();
  await expect(viewer.locator(".team-stats tfoot td").first()).toHaveText("3");
  await expect(button(viewer, "End game")).toHaveCount(0);
  await expect(
    viewer.locator(".team-stats .published-court figcaption").first(),
  ).toContainText("1 of 1");
  await button(viewer, "Team stats").click();
  await filter.selectOption({
    label: await filter
      .locator("option")
      .filter({ hasText: opponent })
      .innerText(),
  });
  await button(viewer, "Totals").click();
  await expect(viewer.locator(".team-stats tfoot td").first()).toHaveText("3");

  // A corrected box version must finish again; the other manager's finished chart still stands.
  await button(box, "Open assigned box score stats").click();
  await button(box, "Quick entry").click();
  await box
    .getByRole("group", { name: "Quick box-score player selection" })
    .getByRole("button")
    .first()
    .click();
  await box.getByRole("button", { name: /^Record Assists:/ }).click();
  await button(box, "Save").click();
  await box.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(endBox).toContainText(
    "Shot chart finished. Waiting for the box score.",
    { timeout: 22000 },
  );
  await expect(endBox).toContainText("Participation unconfirmed");
  await expect(
    endBox.getByText("Did not play (DNP)", { exact: true }),
  ).toHaveCount(0);
  await endBox.getByRole("button", { name: "End game", exact: true }).click();
  await boxDialog.getByRole("radio", { name: "Did not play (DNP)" }).check();
  await boxDialog.getByRole("button", { name: "Confirm end game" }).click();
  await expect(box.getByRole("dialog")).toContainText(
    "Shooting differences found",
  );
  await box.getByRole("button", { name: "View report" }).click();
  await Promise.all(
    [owner, box, chart, viewer].map((p) => p.context().close()),
  );
});

test("game results resume only the current signed recorder’s station", async ({browser, baseURL}) => {
  const file = process.env.TEAMSTATS_SIGNED_GAME_FIXTURE;
  test.skip(!file, "Requires synthetic accounts in an isolated local Auth/PostgREST stack.");
  const setup = JSON.parse(readFileSync(file!, "utf8"));
  if (!setup.syntheticOnly || new URL(setup.apiRoot).hostname !== "127.0.0.1" ||
    new URL(baseURL!).hostname !== "127.0.0.1") throw Error("Synthetic loopback fixture required.");

  test.setTimeout(90000);
  const suffix = new Date().toISOString().slice(11, 23);
  const game = {id: crypto.randomUUID(), name: "TEST ONLY resume " + suffix};
  const dual = {id: crypto.randomUUID(), name: "TEST ONLY both seats " + suffix};
  const headers = {
    apikey: setup.publishableKey,
    Authorization: "Bearer " + setup.actors.owner.session.access_token,
  };
  const button = (p: Page, name: string) => p.getByRole("button", {name, exact:true});
  async function signed(role: "owner" | "recorder" | "clock" | "viewer") {
    const page = await browser.newPage({baseURL,viewport:{width:390,height:844},hasTouch:true});
    page.setDefaultTimeout(8500);
    await page.addInitScript(({url, key, team, session}) => {
      localStorage.setItem("teamstats-web-public-config", JSON.stringify({url,key}));
      localStorage.setItem("teamstats-web-auth:" + url, JSON.stringify(session));
      localStorage.setItem(`teamstats-team:${url}:${session.user.id}`, team);
    }, {url:setup.apiRoot,key:setup.publishableKey,team:setup.team,session:setup.actors[role].session});
    await page.goto("/");
    await chooseSignedTeam(page,setup.team);
    return page;
  }
  async function openResults(p: Page, selected: typeof game) {
    await p.evaluate(hash => { location.hash = hash; }, `#team/${setup.team}/game/${selected.id}`);
    await expect(p.getByRole("combobox", {name:"Game",exact:true})).toHaveValue(selected.id);
  }

  const owner = await signed("owner");
  const roster = await owner.request.get(setup.apiRoot + "/rest/v1/roster_entries", { headers, params: {
    team_id:"eq." + setup.team, archived_at:"is.null", select:"id", order:"id", limit:2,
  }});
  expect(roster.ok()).toBe(true);
  const players = (await roster.json()).map((row: {id: string}) => row.id);
  expect(players).toHaveLength(2);
  for (const [selected, box, chart] of [[game,"recorder","clock"],[dual,"owner","owner"]] as const) {
    const saved = await owner.request.post(setup.apiRoot + "/rest/v1/rpc/web_create_assigned_game", {
      headers, data: {p_team_id:setup.team,p_game_id:selected.id,p_opponent:selected.name,
        p_date:new Date().toISOString().slice(0,10),p_home_away:"home",p_game_type:"regularSeason",
        p_player_ids:players,p_box_user_id:setup.actors[box].id,p_chart_user_id:setup.actors[chart].id},
    });
    expect(saved.ok()).toBe(true);
  }

  const box = await signed("recorder");
  let boxWrites = 0;
  box.on("request", r => { if (r.url().endsWith("/rpc/web_save_game_stats")) boxWrites++; });
  await openResults(box, game);
  await expect(box.getByText("No results published yet", {exact:true})).toBeVisible();
  await expect(button(box,"Resume shot chart")).toHaveCount(0);
  await expect(button(box,"Resume box score")).toBeInViewport();
  await button(box,"Resume box score").click();
  await button(box,"Quick entry").click();
  await button(box,"Record Assists: Not entered").click();
  await goToTeamPage(box,"Games");
  const guard = box.getByRole("dialog");
  await expect(guard).toBeVisible();
  await box.keyboard.press("Escape");
  await expect(guard).toHaveCount(0);
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  await box.goBack();
  await expect(guard.getByRole("button",{name:"Stay here"})).toBeFocused();
  await box.keyboard.press("Escape");
  await expect(box).toHaveURL(new RegExp(game.id + "$"));
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  await box.goBack();
  await guard.getByRole("button",{name:"Leave recorder"}).click();
  await expect(box.getByRole("heading",{name:"Announcements",exact:true})).toBeVisible();
  expect(new URL(box.url()).hash).toBe("");
  expect(boxWrites).toBe(0);
  await openResults(box, game);
  await button(box,"Resume box score").click();
  await button(box,"Quick entry").click();
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  await button(box,"Record Steals: Not entered").click();
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  await expect(button(box,"Record Steals: 1")).toBeVisible();
  await box.evaluate(hash => { location.hash = hash; }, `#team/${setup.team}/game/${dual.id}`);
  await expect(guard).toBeVisible();
  await box.evaluate(() => window.dispatchEvent(new Event("focus")));
  await guard.getByRole("button",{name:/^(Keep editing|Stay here)$/}).click();
  await expect(guard).toHaveCount(0);
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  expect(new URL(box.url()).hash).toBe(`#team/${setup.team}/game/${game.id}`);
  expect(boxWrites).toBe(0);
  const staleBox = await signed("recorder");
  await openResults(staleBox, game);
  await button(staleBox, "Resume box score").click();
  await button(staleBox, "Quick entry").click();
  await button(staleBox, "Record 3P make").click();
  const boxSaved = box.waitForResponse(r=> r.url().endsWith("/rpc/web_save_game_stats"));
  await button(box,"Save").click();
  const savedBox = await boxSaved;
  expect(savedBox.ok()).toBe(true);
  const records = savedBox.request().postDataJSON().p_items[0].records;
  expect(records.some((r: {values?:{assists?:number; steals?:number}}) => r.values?.assists === 1 && r.values?.steals === 1)).toBe(true);
  const conflict = staleBox.waitForResponse(r => r.url().endsWith("/rpc/web_save_game_stats"));
  await button(staleBox, "Save").click();
  expect((await conflict).status()).toBe(409);
  await expect(button(staleBox, "Save")).toBeDisabled();
  await button(staleBox, "Reload saved stats").click();
  const reload = staleBox.getByRole("dialog", {name:"Load the team’s saved stats?"});
  await reload.getByRole("button", {name:"Cancel"}).click();
  await expect(button(staleBox, "Reload saved stats")).toBeVisible();
  // Simulate the published pointer advancing while the version-list read is in flight.
  await staleBox.route(/\/rest\/v1\/stat_versions\?/, async route => {
    const response = await route.fetch();
    const versions = await response.json();
    await route.fulfill({response, json: versions.filter((v: {status:string}) => v.status !== "published")});
  }, {times:1});
  await button(staleBox, "Reload saved stats").click();
  await reload.getByRole("button", {name:"Load saved stats"}).click();
  await expect(staleBox.getByRole("alert")).toContainText("Your unsaved entries are still here");
  await expect(button(staleBox, "Download unsaved entries")).toBeVisible();
  await button(staleBox, "Reload saved stats").click();
  await reload.getByRole("button", {name:"Load saved stats"}).click();
  await expect(button(staleBox, "Record Assists: 1")).toBeVisible();
  await expect(button(staleBox, "Record Steals: 1")).toBeVisible();
  await expect(button(staleBox, "Save")).toBeDisabled();
  await staleBox.context().close();

  await goToTeamPage(box,"Games");
  await expect(guard.getByRole("button",{name:"Stay here"})).toBeFocused();
  await guard.getByRole("button",{name:"Leave recorder"}).click();
  const gamePicker = box.getByRole("combobox", {name:"Game",exact:true});
  await gamePicker.selectOption(dual.id);
  await expect(button(box,"Resume box score")).toHaveCount(0);
  await gamePicker.selectOption(game.id);
  await button(box,"Resume box score").click();
  await button(box,"Quick entry").click();
  await expect(button(box,"Record Assists: 1")).toBeVisible();
  await expect(button(box,"Record Steals: 1")).toBeVisible();
  expect(boxWrites).toBe(1);

  const chart = await signed("clock");
  await chart.setViewportSize({width:1024,height:768});
  await openResults(chart, game);
  await expect(button(chart,"Resume box score")).toHaveCount(0);
  await button(chart,"Resume shot chart").click();
  const chartCreated = chart.waitForResponse(r => r.url().endsWith("/rpc/web_session_command") &&
    r.request().postDataJSON()?.p_action === "create_shared");
  await button(chart,"Create team shot chart").click();
  const chartReply = await chartCreated;
  expect(chartReply.ok()).toBe(true);
  const createdChart = await chartReply.json();
  const chartID = createdChart.session.id;
  const [first, second] = createdChart.document.session.players.filter((p: {id:string}) => players.includes(p.id));
  const shooterPicker = chart.getByRole("group",{name:"Quick player selection"});
  const jersey = (p: {name:string}) => shooterPicker.getByRole("button").filter({hasText:p.name});
  const make = button(chart,"Make");
  const court = chart.locator(".capture-layout svg.court");
  await button(chart,"Next quarter").tap();
  const quarterSaved = chart.waitForResponse(r => r.url().endsWith("/rpc/web_session_command") &&
    r.request().postDataJSON()?.p_document?.session?.quarter === "Quarter 2");
  await button(chart,"Confirm quarter change").tap();
  expect((await quarterSaved).ok()).toBe(true);
  await expect(chart.getByText("Quarter 2",{exact:true})).toBeVisible();
  let chartWrites = 0;
  chart.on("request", r => { if (r.url().endsWith("/rpc/web_session_command")) chartWrites++; });
  await jersey(first).tap();
  await court.tap({position:{x:32,y:48}});
  await jersey(first).tap();
  await expect(chart.getByRole("dialog")).toHaveCount(0);
  await chart.locator(".rail-head").getByText("Rutgers Prep", {exact:true}).tap();
  const chartGuard = chart.getByRole("dialog");
  await expect(chartGuard.getByRole("button",{name:"Stay here"})).toBeFocused();
  await chart.keyboard.press("Escape");
  await expect(chartGuard).toHaveCount(0);
  await expect(make).toBeEnabled();
  await jersey(second).tap();
  await expect(make).toHaveAttribute("aria-disabled","true");
  await expect(chart.getByRole("status").filter({hasText:`Choose a shot location for ${second.name}.`})).toBeVisible();
  const chartSaved = chart.waitForResponse(r => r.url().endsWith("/rpc/web_session_command"));
  await button(chart,"Free throw made").tap();
  const recorded = await chartSaved;
  expect(recorded.ok()).toBe(true);
  const original = (await recorded.json()).document.session.changes[0];
  expect(original.after).toMatchObject({playerID:second.id,kind:"freeThrow",made:true,period:"Quarter 2"});
  const receipt = `${second.name} · free throw make · Quarter 2 · Save confirmed`;
  await expect(chart.getByRole("status").filter({hasText:receipt})).toBeVisible();
  await goToTeamPage(chart,"Games");
  await chartGuard.getByRole("button",{name:"Leave recorder"}).tap();
  await expect(chart.getByRole("combobox", {name:"Game",exact:true})).toHaveValue(game.id);
  const chartReopened = chart.waitForResponse(r => r.url().endsWith("/rpc/web_session_state") &&
    r.request().postDataJSON()?.p_session_id === chartID);
  await button(chart,"Resume shot chart").click();
  expect((await chartReopened).ok()).toBe(true);
  await expect(chart.getByText(/1 entries · 1 recorded points/)).toBeVisible();
  expect(chartWrites).toBe(1);
  await expect(chart.getByRole("status").filter({hasText:receipt})).toBeVisible();
  await jersey(first).tap();
  const undo = chart.waitForResponse(r => r.url().endsWith("/rpc/web_session_command"));
  await button(chart,`Undo ${second.name}’s free throw make`).tap();
  const undoReply = await undo;
  expect(undoReply.ok()).toBe(true);
  expect((await undoReply.json()).document.session.changes.at(-1)).toMatchObject({
    undoOf:original.id,eventID:original.eventID,after:null,
  });
  await expect(chart.getByRole("status").filter({hasText:"Undid " + receipt})).toBeVisible();
  expect(chartWrites).toBe(2);

  await openResults(owner, dual);
  await expect(button(owner,"Resume box score")).toBeVisible();
  await expect(button(owner,"Resume shot chart")).toBeVisible();
  const viewer = await signed("viewer");
  await openResults(viewer, game);
  await expect(viewer.getByRole("heading",{name:"Game results"})).toBeVisible();
  await expect(viewer.getByRole("group",{name:"Resume recording"})).toHaveCount(0);

  await Promise.all([owner,box,chart,viewer].map(p => p.context().close()));
});
