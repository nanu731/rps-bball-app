import { devices, expect, test, type Page } from "@playwright/test";

const phone = devices["iPhone 12"];
test.use({ viewport: phone.viewport, isMobile: true, hasTouch: true, deviceScaleFactor: phone.deviceScaleFactor });

async function openFixture(page: Page, baseURL: string | undefined, minutes: number, size: number) {
  test.skip(
    !baseURL?.startsWith("http://127.0.0.1"),
    "Local synthetic recorder fixture",
  );
  await page.route("**/order-fixture?**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="/src/styles.css">
  <main class="hub-content"></main><script type="module">
  import Refresh from "/@react-refresh";
  Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
  window.__vite_plugin_react_preamble_installed__=true;
  await import("/tests/shooting-order-fixture.tsx");
  </script>`,
    }),
  );
  await page.goto(`/order-fixture?size=${size}&minutes=${minutes}`);
}

for (const minutes of [12, 25])
  for (const size of [2, 3]) {
    test(`${minutes} minute shooting preserves the shots and order for ${size} players`, async ({
      page,
      baseURL,
    }) => {
      await openFixture(page, baseURL, minutes, size);
      const b = (name: string) =>
        page.getByRole("button", { name, exact: true });
      for (const name of ["Avery", "Jordan", "Bryce"].slice(0, size))
        await page.getByRole("checkbox", { name: new RegExp(name) }).check();
      await b("Review selected").click();
      await expect(page.locator(".spot-picker input")).toHaveCount(size);
      await page.getByRole("checkbox", { name: size === 2 ? /Jordan/ : /Bryce/ }).click();
      await expect(page.getByRole("checkbox", { name: size === 2 ? /Jordan/ : /Bryce/ })).toHaveCount(0);
      await expect(b("Show full roster")).toBeFocused();
      await b("Show full roster").click();
      await page.getByRole("checkbox", { name: size === 2 ? /Jordan/ : /Bryce/ }).check();
      await expect(page.locator(".spot-picker input:checked")).toHaveCount(size);
      await b("Set shooting order").click();
      await expect(b("Avery")).toBeFocused();
      await b("Jordan").click();
      if (size === 3) await b("Avery").click();
      await page.getByRole("radio", { name: "Start from right side" }).check();
      await page.getByRole("button", { name: /^Start rotation 1/ }).click();
      const make = b("Make for Jordan");
      await expect(make).toHaveCSS("transition-duration", "0s");
      await make.scrollIntoViewIfNeeded();
      const target = await make.boundingBox();
      await make.tap();
      expect(await make.boundingBox()).toEqual(target);
      if (size === 3)
        await page.getByLabel("Up next").selectOption({ label: "Bryce" });
      await page.reload();
      await expect(b("Make for Jordan")).toBeVisible();
      await b("Next shooter").click();
      await expect(b(size === 3 ? "Make for Bryce" : "Make for Avery")).toBeFocused();
      await expect(b("Undo #1’s make")).toHaveAccessibleDescription("Jordan");
      await b("Back to Jordan").click();
      await expect(b("Make for Jordan")).toBeFocused();
      await b("Next shooter").click();
      const next = size === 3 ? "Bryce" : "Avery";
      await b("Miss for " + next).click();
      await b(size === 3 ? "Next shooter" : "Finish rotation 1").click();
      if (size === 3) {
        await expect(b("Make for Avery")).toBeVisible();
        await b("Finish rotation 1").click();
        await b("Keep recording").click();
        await b("Finish rotation 1").click();
        await b("Skip turn").click();
      }
      await expect(page.getByRole("heading",{name:"Waiting for next rotation"})).toBeVisible();
      await expect(page.getByText("Held in this test tab")).toBeVisible();
      await b("Back to Avery").click();
      await page.reload();
      await expect(b("Make for Avery")).toBeVisible();
      await expect(b(`Undo #${size === 3 ? 2 : 0}’s miss`)).toHaveAccessibleDescription(next);
      await b("Finish rotation 1").click();
      if (size === 3) await b("Skip turn").click();
      await b("Next rotation").click();
      await expect(b("Undo shot")).toBeDisabled();
      await expect(b("Make for Jordan")).toBeVisible();
      const shots = await page.evaluate(() =>
        JSON.parse(sessionStorage.getItem("fixture")!)
          .observations.filter(
            (o: { template: { kind: string } }) => o.template.kind === "makes",
          )
          .map((o: { playerID: string; values: { made: string } }) => [
            o.playerID,
            o.values.made,
          ]),
      );
      expect(shots).toEqual([
        ["1", "1"],
        [size === 3 ? "2" : "0", "0"],
      ]);
    });
  }

test.describe("iPhone starting side", () => {
  for (const minutes of [12, 25]) {
    for (const side of ["left", "right"] as const) {
      test(`${minutes} minutes from the ${side}: saved chart preserves each location`, async ({ page, baseURL }) => {
        await openFixture(page, baseURL, minutes, 1);
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        await page.getByRole("checkbox", { name: /Avery/ }).check();
        await expect(button("Start rotation 1")).toBeDisabled();
        const other = side === "left" ? "right" : "left";
        await page.getByRole("radio", { name: `Start from ${other} side` }).check();
        await page.getByRole("radio", { name: `Start from ${side} side` }).check();
        const rotations = page.locator(".spot-setup aside li");
        await expect(rotations).toHaveCount(minutes === 12 ? 4 : 8);
        await expect(rotations.nth(2)).toHaveText(side === "left"
          ? "Right elbow ↔ Right short corner"
          : "Left elbow ↔ Left short corner");
        await button(`Start rotation 1 from ${side}`).tap();
        const first = side === "left" ? "Left" : "Right";
        const opposite = side === "left" ? "Right" : "Left";
        const turns = [
          [first + " elbow", first + " short corner"],
          [first + " elbow", opposite + " elbow"],
          [opposite + " elbow", opposite + " short corner"],
          ...(minutes === 12 ? [["Top of the key"]] : [
            [opposite + " corner three"], [opposite + " wing three"], ["Top of key three"],
            [first + " wing three"], [first + " corner three"],
          ]),
        ];
        const totals = new Map<string, { made: number; attempted: number }>();
        for (const [index, locations] of turns.entries()) {
          await expect(page.getByText(`Rotation ${index + 1} of ${turns.length}`, { exact: false })).toBeVisible();
          for (const [shot, location] of locations.entries()) {
            await expect(page.getByText("Next shot: " + location, { exact: true })).toBeVisible();
            // Alternate single-location rotations so swapping two chart buckets is observable.
            const made = locations.length > 1 ? shot === 0 : index % 2 === 0;
            await button((made ? "Make" : "Miss") + " for Avery").tap();
            const tally = totals.get(location) ?? { made: 0, attempted: 0 };
            totals.set(location, { made: tally.made + Number(made), attempted: tally.attempted + 1 });
          }
          await button("Finish rotation " + (index + 1)).tap();
          await button(index === turns.length - 1 ? "Finish this hoop" : "Next rotation").tap();
          if (index === 0) await page.reload();
        }
        await page.reload();
        await button("View shot chart for Avery").tap();
        const rows = page.getByRole("table", { name: "All attempts by shooting spot" }).getByRole("row");
        await expect(rows).toHaveCount(totals.size + 1);
        for (const [spot, { made, attempted }] of totals) {
          const row = rows.filter({ has: page.getByRole("rowheader", { name: spot, exact: true }) });
          await expect(row.getByRole("cell").first()).toHaveText(`${made}/${attempted}`);
        }
      });
    }
  }
});

for (const minutes of [12, 25]) for (const viewport of [{width:375, height:667}, phone.viewport, phone.screen]) {
  for (const scale of [100, 125]) test(`${minutes} minute drill keeps long names and correction usable at ${viewport.width}×${viewport.height}, ${scale}%`, async ({ page, baseURL }) => {
    await openFixture(page, baseURL, minutes, 4);
    await page.setViewportSize(viewport);
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    const name = "Alexandria Washington-Montgomery";
    const button = (label: string) => page.getByRole("button", { name: label, exact: true });
    const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const player of [name, "Jordan", "Bryce"])
      await page.getByRole("checkbox", { name: new RegExp(player) }).check();
    await button("Set shooting order").press("Enter");
    await noOverflow();
    await button(name).press("Enter");
    await button("Jordan").press("Enter");
    await expect(page.getByRole("radio", { name: "Start from left side" })).toBeFocused();
    await page.keyboard.press("Space");
    await button("Start rotation 1 from left").tap();
    await expect(page.locator(".drill-meta")).toContainText("Activity 2");
    const make = button("Make for " + name);
    const top = () => page.locator(".spot-actions button").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    // Measure a real tap without the locator scrolling first.
    const tapVisible = async (target: typeof make) => {
      await expect(target).toBeInViewport({ ratio: 1 });
      const bounds = (await target.boundingBox())!;
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    };
    const before = await top();
    await tapVisible(button("Miss for " + name));
    expect(await top()).toEqual(before);
    await tapVisible(button("Undo #3’s miss"));
    await expect(page.getByText("Next shot: Left elbow")).toBeVisible();
    expect(await top()).toEqual(before);
    await tapVisible(make);
    await expect(page.getByText("Next shot: Left short corner")).toBeVisible();
    expect(await top()).toEqual(before);
    await noOverflow();
    const undo = button("Undo #3’s make");
    await expect(undo).toHaveText("Undo #3’s make");
    await expect(undo).toHaveAccessibleDescription(name);
    await expect(button("Next shooter")).toBeInViewport({ ratio: 1 });
    await expect(undo).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".drill-shooter-heading h3")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".drill-shooter-heading")).toContainText("Next #1");
    await undo.tap();
    await expect(page.getByText("Next shot: Left elbow")).toBeVisible();
    await make.tap();
    const visibleTurn = async (shooter: string) => {
      const heading = page.locator(".drill-shooter-heading h3");
      await expect(heading).toContainText(shooter);
      await expect(heading).toBeInViewport({ ratio: 1 });
      await expect(button("Make for " + shooter)).toBeFocused();
      for (const action of ["Make", "Miss"])
        await expect(button(action + " for " + shooter)).toBeInViewport({ ratio: 1 });
    };
    await button("Next shooter").tap();
    await visibleTurn("Jordan");
    await expect(undo).toBeInViewport({ ratio: 1 });
    await expect(undo).toHaveAccessibleDescription(name);
    await expect(button("Next shooter")).toBeInViewport({ ratio: 1 });
    await button("Back to " + name).tap();
    await visibleTurn(name);
    await expect(undo).toBeInViewport({ ratio: 1 });
    await expect(button("Next shooter")).toBeInViewport({ ratio: 1 });
    await page.getByText("Correct attempts or totals").tap();
    await noOverflow();
    const player = page.getByRole("combobox", { name: "Player", exact: true });
    await expect(player.locator("option:checked")).toHaveText("#3 " + name);
    const target = page.getByLabel("Move to");
    await target.selectOption({ label: "#1 Jordan" });
    await expect(target.locator("option:checked")).toHaveText("#1 Jordan");
    await button("Move shot").tap();
    await expect(page.getByText("Shot moved in this draft.")).toBeVisible();
    await expect(page.locator(".drill-last")).toHaveText("Reassigned shot · Jordan · Make · Left elbow");
    await player.selectOption({ label: "#1 Jordan" });
    await target.selectOption({ label: "#3 " + name });
    await expect(target.locator("option:checked")).toHaveText("#3 " + name);
    await noOverflow();
  });
}

test("a totals correction identifies its estimated location through reload and the next shot", async ({ page, baseURL }) => {
  await openFixture(page, baseURL, 25, 1);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("checkbox", { name: /Avery/ }).check();
  await page.getByRole("radio", { name: "Start from right side" }).check();
  await button("Start rotation 1 from right").tap();
  await button("Make for Avery").tap();
  await button("Undo #0’s make").tap();
  await page.getByText("Correct attempts or totals").tap();
  await page.getByLabel("Misses", { exact: true }).fill("1");
  await button("Apply totals").tap();
  const receipt = page.locator(".drill-last");
  const estimate = "Totals correction · Avery · Miss · Right elbow (estimated location)";
  await expect(receipt).toHaveText(estimate);
  await page.reload();
  await expect(receipt).toHaveText(estimate);
  await button("Make for Avery").tap();
  await expect(receipt).toHaveText("Last: Avery · Make · Right elbow");
});

test("Undo preserves a manual spot when correcting a miss", async ({ page, baseURL }) => {
  await openFixture(page, baseURL, 25, 1);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("checkbox", { name: /Avery/ }).check();
  await page.getByRole("radio", { name: "Start from right side" }).check();
  await button("Start rotation 1 from right").tap();
  await button("Switch spot").tap();
  await button("Miss for Avery").tap();
  await button("Undo #0’s miss").tap();
  await expect(page.getByText("Next shot: Right short corner")).toBeVisible();
  await button("Make for Avery").tap();
  await page.reload();
  await expect(page.getByText("Last: Avery · Make · Right short corner")).toBeVisible();
});

for (const minutes of [12, 25]) {
  test(minutes + " minute drill keeps the current shooter after a teammate rejoins", async ({ page, baseURL }) => {
    await openFixture(page, baseURL, minutes, 3);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const player = (name: string) => page.getByRole("checkbox", { name: new RegExp(name) });
    for (const name of ["Avery", "Jordan", "Bryce"]) await player(name).check();
    await button("Set shooting order").click();
    await button("Avery").click();
    await button("Jordan").click();
    await page.getByRole("radio", { name: "Start from left side" }).check();
    await page.getByRole("button", { name: /^Start rotation 1/ }).click();
    await button("Make for Avery").click();
    await button("Next shooter").click();
    for (const selected of [false, true]) {
      await button("Edit group").click();
      await player("Jordan").setChecked(selected);
      await button("Resume rotation").click();
      await expect(button("Make for Bryce")).toBeVisible();
      const correction = page.locator(".spot-correction");
      await correction.locator("summary").click();
      await expect(correction.getByRole("combobox", { name: "Player", exact: true })).toHaveValue("2");
      await correction.locator("summary").click();
    }
    await page.reload();
    await expect(button("Make for Bryce")).toBeVisible();
  });
}
