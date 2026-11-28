import { expect, test } from "@playwright/test";

test("planned drills and recorded activities remain separate when the practice is reopened", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "My drafts", exact: true }).click();
  await page
    .getByRole("button", { name: "Try sample demo", exact: true })
    .click();
  const openPractice = () =>
    page.getByRole("button", { name: /TEST ONLY shooting practice/ }).click();
  await openPractice();
  const timeline = page.getByRole("region", { name: "Practice timeline" });
  await expect(timeline.getByRole("listitem")).toHaveCount(0);
  await expect(page.getByText("Name the nine shooting spots")).toHaveCount(0);
  await expect(page.getByLabel("Activity or drill", { exact: true })).toHaveValue(
    "12 minute shooting",
  );
  await page
    .getByRole("button", { name: "12 minute shooting", exact: true })
    .click();
  await expect(page.getByLabel("Activity or drill", { exact: true })).toHaveCount(2);
  await expect(timeline.getByRole("listitem")).toHaveCount(0);
  await page.getByRole("button", {name: "Name an activity"}).click();
  const customName = page.getByLabel("Activity to plan");
  await expect(page.getByRole("button", {name: "Add to plan", exact: true})).toBeDisabled();
  await expect(customName).toBeFocused();
  await customName.fill("Walkthrough");
  await customName.press("Enter");
  await expect(page.getByLabel("Activity or drill").last()).toHaveValue("Walkthrough");
  await page.getByRole("button", {name: "Jump to activity log"}).click();
  await expect(timeline.getByLabel("Activity name")).toBeFocused();
  await page.clock.setFixedTime(new Date("2030-11-20T14:00:00Z"));
  await timeline.getByLabel("Activity name").fill("  Stretches  ");
  await timeline
    .getByRole("button", { name: "Log completed activity", exact: true })
    .click();
  await expect(timeline.getByRole("listitem")).toHaveText("Stretches");
  await expect(timeline.getByLabel("Activity name")).toHaveValue("");
  await page.clock.setFixedTime(new Date("2030-11-20T14:30:00Z"));
  await timeline.getByLabel("Activity name").fill("Scrimmage");
  await timeline.getByLabel("Activity name").press("Enter");
  await expect(timeline.getByRole("listitem")).toHaveText([
    "Stretches",
    "Scrimmage",
  ]);
  // The group's earlier shots arrive after the manager has logged scrimmage.
  await page.clock.setFixedTime(new Date("2030-11-20T14:10:00Z"));
  await page.getByRole("button", { name: "Shooting", exact: true }).click();
  await page.getByRole("button", { name: "Record 12 minute shooting", exact: true }).first().click();
  await page.getByRole("checkbox", { name: /TEST ONLY Player A/ }).check();
  await page.getByRole("button", { name: "Start rotation 1" }).click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page
    .getByRole("button", { name: "Save in this browser", exact: true })
    .click();
  await expect(
    page.getByText("Sample data saved in this browser only."),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "My drafts", exact: true }).click();
  await page
    .getByRole("button", { name: "Try sample demo", exact: true })
    .click();
  await openPractice();
  await expect(timeline.getByRole("listitem")).toContainText([
    "Stretches",
    "12 minute shooting · Drill 1",
    "Scrimmage",
  ]);
});
