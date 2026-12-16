import { devices, expect, test, type Page } from "@playwright/test";

const phone = devices["iPhone 13"];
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
  <meta name="viewport" content="width=device-width, initial-scale=1"><main></main><script type="module">
  import Refresh from "/@react-refresh";
  Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
  window.__vite_plugin_react_preamble_installed__=true;
  await import("/tests/shooting-order-fixture.tsx");
  </script>`,
    }),
  );
  await page.setViewportSize({width:390,height:844});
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
      await b("Set shooting order").click();
      await b("Jordan").click();
      if (size === 3) await b("Avery").click();
      await page.getByRole("radio", { name: "Start from right side" }).check();
      await page.getByRole("button", { name: /^Start rotation 1/ }).click();
      await b("Make for Jordan").click();
      if (size === 3)
        await page.getByLabel("Up next").selectOption({ label: "Bryce" });
      await page.reload();
      await expect(b("Make for Jordan")).toBeVisible();
      await b("Next shooter").click();
      await expect(b("Undo Jordan’s make")).toBeVisible();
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
      await b("Back to Avery").click();
      await page.reload();
      await expect(b("Make for Avery")).toBeVisible();
      await expect(b(`Undo ${next}’s miss`)).toBeVisible();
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

test("Undo preserves a manual spot when correcting a miss", async ({ page, baseURL }) => {
  await openFixture(page, baseURL, 25, 1);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.getByRole("checkbox", { name: /Avery/ }).check();
  await page.getByRole("radio", { name: "Start from right side" }).check();
  await button("Start rotation 1 from right").tap();
  await button("Switch spot").tap();
  await button("Miss for Avery").tap();
  await button("Undo Avery’s miss").tap();
  await expect(page.getByText("Next shot: Right short corner")).toBeVisible();
  await button("Make for Avery").tap();
  await page.reload();
  await expect(page.getByText("Last: Avery · Make · Right short corner")).toBeVisible();
});
