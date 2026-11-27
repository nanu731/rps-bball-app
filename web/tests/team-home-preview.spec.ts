import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const preview = pathToFileURL(resolve("../docs/team-home-preview.html")).href;

test("a staff post survives retry and appears in the player bulletin", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(preview);
  await page.getByRole("button", { name: "Post announcement" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Gym change");
  await page
    .getByRole("textbox", { name: "Message", exact: true })
    .fill("Use hoop two.");
  await page.getByText("Preview options").click();
  await page.getByLabel("Simulate one failed post").check();
  await page.getByRole("button", { name: "Post to team", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Try again");
  await expect(
    page.getByRole("textbox", { name: "Message", exact: true }),
  ).toHaveValue("Use hoop two.");
  await page.getByRole("button", { name: "Post to team", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Posted");
  await page.getByLabel("View as").selectOption("Player");
  await page.getByRole("button", { name: "All announcements" }).click();
  await expect(page.getByRole("heading", { name: "Gym change" })).toHaveCount(
    1,
  );
  await expect(
    page.getByRole("button", { name: "Post announcement" }),
  ).toHaveCount(0);
  await page.reload();
  for (const [option, message] of [
    ["No announcements", "No announcements yet"],
    ["No results", "No published results yet."],
    ["No upcoming practice", "No practice scheduled"],
    [
      "Long announcement",
      "Shooting groups and practice locations for this week",
    ],
  ]) {
    await page.getByLabel("Home example").selectOption(option);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("two hoop groups keep their own players, rotations, attempts and Undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(preview);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Open practice").click();
  await button("Open spot shooting").click();
  await page.getByLabel("Avery").check();
  await button("Start rotation 1").click();
  await button("Right short corner").click();
  await button("Make for Avery").click();
  await expect(
    page.getByText("Last: Avery · Make · Right short corner"),
  ).toBeVisible();
  await button("← Hoop & players").click();
  await page
    .getByRole("combobox", { name: "Hoop", exact: true })
    .selectOption("Hoop 2");
  await page.getByLabel("Jordan").check();
  await button("Start rotation 1").click();
  await button("Miss for Jordan").click();
  await button("Undo").click();
  await expect(page.getByText("No attempts at this hoop yet")).toBeVisible();
  await button("← Hoop & players").click();
  await page
    .getByRole("combobox", { name: "Hoop", exact: true })
    .selectOption("Hoop 1");
  await button("Resume rotation").click();
  await button("Next rotation").click();
  await button("Left elbow").click();
  await button("Miss for Avery").click();
  await button("Next rotation").click();
  await button("Left short corner").click();
  await button("Next rotation").click();
  await expect(
    page.getByText("Top of the key · 3PT", { exact: true }),
  ).toBeVisible();
  await button("Make for Avery").click();
  await button("Finish drill").click();
  await expect(page.getByText("2 / 3 makes / attempts")).toBeVisible();
});

test("direct drill entry keeps all six shooters' controls usable on a tablet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(preview + "#spot-shooting");
  for (const checkbox of await page.getByRole("checkbox").all())
    await checkbox.check();
  await page.getByRole("button", { name: "Start rotation 1" }).click();
  for (const width of [1024, 820, 390]) {
    await page.setViewportSize({ width, height: 820 });
    const make = page.getByRole("button", { name: "Make for Avery" });
    const miss = page.getByRole("button", { name: "Miss for Avery" });
    for (const control of [make, miss]) {
      const bounds = await control.boundingBox();
      expect(bounds!.width).toBeGreaterThanOrEqual(48);
      expect(bounds!.height).toBeGreaterThanOrEqual(48);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await make.click();
    await miss.click();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
  }
});

test("paired buttons follow the court and player charts preserve every attempt at busy spots", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(preview + "#spot-shooting");
  for (const name of ["Avery", "Taylor"]) await page.getByLabel(name).check();
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("Start rotation 1").click();
  for (const [round, [left, right]] of [
    ["Right elbow", "Right short corner"],
    ["Left elbow", "Right elbow"],
    ["Left short corner", "Left elbow"],
  ].entries()) {
    for (const width of [390, 820]) {
      await page.setViewportSize({ width, height: 1100 });
      const l = (await b(left).boundingBox())!,
        r = (await b(right).boundingBox())!;
      expect(l.y).toBe(r.y);
      expect(l.x + l.width).toBeLessThanOrEqual(r.x);
    }
    if (round === 0) {
      for (let i = 0; i < 10; i++) await b("Make for Avery").click();
    }
    if (round === 1) {
      await b("Right elbow").click();
      await b("Miss for Avery").click();
    }
    await b("Next rotation").click();
  }
  await b("Miss for Taylor").click();
  await b("Finish drill").click();
  await b("Shot chart for Avery").click();
  const svg = page.getByRole("img", {
    name: "Avery's shot chart by shooting spot",
  });
  await expect(svg.locator('[data-shot="make"]')).toHaveCount(9);
  await b("Next marks").click();
  await expect(svg.locator('[data-shot="make"]')).toHaveCount(1);
  await expect(svg.locator('[data-shot="miss"]')).toHaveCount(1);
  const elbow = page.getByRole("row", { name: /Right elbow/ });
  await expect(elbow.getByRole("cell").allTextContents()).resolves.toEqual([
    "10",
    "1",
    "11",
  ]);
  await page
    .getByRole("combobox", { name: "Player", exact: true })
    .selectOption("Taylor");
  await expect(page.locator('[data-shot="make"]')).toHaveCount(0);
  await expect(page.locator('[data-shot="miss"]')).toHaveCount(1);
  await expect(b("Next marks")).toHaveCount(0);
  await b("← Shooting results").click();
  await expect(page.getByText("10 / 11 makes / attempts")).toBeVisible();
});
