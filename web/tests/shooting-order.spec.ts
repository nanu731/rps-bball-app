import { expect, test } from "@playwright/test";

for (const minutes of [12, 25])
  for (const size of [2, 3]) {
    test(`${minutes} minute shooting preserves the shots and order for ${size} players`, async ({
      page,
      baseURL,
    }) => {
      test.skip(
        !baseURL?.startsWith("http://127.0.0.1"),
        "Local synthetic recorder fixture",
      );
      await page.route("**/order-fixture?**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `
      <main></main><script type="module">
      import Refresh from "/@react-refresh";
      Refresh.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
      window.__vite_plugin_react_preamble_installed__=true;
      await import("/tests/shooting-order-fixture.tsx");
      </script>`,
        }),
      );
      await page.setViewportSize({width:390,height:844});
      await page.goto(`/order-fixture?size=${size}&minutes=${minutes}`);
      const b = (name: string) =>
        page.getByRole("button", { name, exact: true });
      for (const name of ["Avery", "Jordan", "Bryce"].slice(0, size))
        await page.getByRole("checkbox", { name: new RegExp(name) }).check();
      await b("Set shooting order").click();
      await b("Jordan").click();
      if (size === 3) await b("Avery").click();
      await b("Start rotation 1").click();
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
      await b("Next shooter").click();
      if (size === 3) {
        await expect(b("Make for Avery")).toBeVisible();
        await b("Next shooter").click();
      }
      await expect(page.getByRole("heading",{name:"Waiting for next rotation"})).toBeVisible();
      await b("Back to Avery").click();
      await page.reload();
      await expect(b("Make for Avery")).toBeVisible();
      await expect(b(`Undo ${next}’s miss`)).toBeVisible();
      await b("Next shooter").click();
      await b("Next rotation").click();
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
