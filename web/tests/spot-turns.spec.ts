import { test, expect } from "@playwright/test";

test.use({ actionTimeout: 6000 });

test("shooters alternate spots, wait together and keep corrected run results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1024 });
  await page.goto("/");
  const b = (name: string) => page.getByRole("button", { name, exact: true });
  await b("My drafts").click();
  await b("Try sample demo").click();
  await page
    .getByRole("button", { name: /TEST ONLY shooting practice/ })
    .click();
  await b("Shooting").click();
  if (await b("Shooting drills").isVisible()) await b("Shooting drills").click();
  await b("Record 12 minute shooting").click();
  await page.setViewportSize({ width: 820, height: 1180 });
  const drill = page.getByRole("region", { name: "12 minute shooting drill" });
  const a = "TEST ONLY Player A",
    other = "TEST ONLY Player B";
  await drill.getByRole("checkbox", { name: new RegExp(other) }).check();
  await drill.getByRole("checkbox", { name: new RegExp(a) }).check();
  await b("Set shooting order").click();
  await b(other).click();
  await page.getByRole("radio", { name: "Start from right side" }).check();
  await page.getByRole("button", { name: /^Start rotation 1/ }).click();
  await drill
    .getByRole("combobox", { name: "Hoop", exact: true })
    .selectOption("Hoop 2");
  await expect(
    drill.getByRole("checkbox", { name: new RegExp(other) }),
  ).toBeDisabled();
  await drill
    .getByRole("combobox", { name: "Hoop", exact: true })
    .selectOption("Hoop 1");
  await b("Make for " + other).click();
  await expect(drill.getByText("Next shot: Right short corner")).toBeVisible();
  await b("Miss for " + other).click();
  await expect(b("Undo #1’s miss")).toHaveAccessibleDescription(other);
  await b("Undo #1’s miss").click();
  await expect(drill.getByText("Next shot: Right short corner")).toBeVisible();
  await b("Next shooter").click();
  await expect(drill.getByText("Next shot: Right elbow")).toBeVisible();
  const correction = drill.locator("summary").filter({ hasText: "Correct attempts or totals" });
  await correction.press("Enter");
  const selectedPlayer = drill.getByRole("combobox", { name: "Player", exact: true });
  await expect(selectedPlayer.locator("option:checked")).toHaveText("#0 " + a);
  await selectedPlayer.selectOption({ label: "#1 " + other });
  await drill
    .getByRole("combobox", { name: "Move to", exact: true })
    .selectOption({ label: "#0 " + a });
  await b("Move shot").click();
  await drill
    .getByRole("combobox", { name: "Player", exact: true })
    .selectOption({ label: "#0 " + a });
  await drill.getByLabel("Misses", { exact: true }).fill("2");
  await b("Apply totals").click();
  const attempts = drill.getByRole("combobox", { name: "Attempt", exact: true });
  await expect(attempts.locator("option").first()).toHaveText("1. Right elbow · Make");
  await expect(attempts.locator("option:checked")).toHaveText("3. Estimated · Miss · Right elbow");
  await correction.press("Enter");
  await expect(drill.getByText("Next shot: Right short corner")).toBeVisible();
  await expect(b("Undo #0’s miss")).toHaveAccessibleDescription(a);
  await b("Undo #0’s miss").click();
  await expect(drill.getByText("Next shot: Right short corner")).toBeVisible();
  await b("Finish rotation 1").click();
  await expect(
    drill.getByRole("heading", { name: "Waiting for next rotation" }),
  ).toHaveCount(1);
  await expect(b("Make for " + a)).toHaveCount(0);
  for (const next of ["Right elbow", "Left elbow", "Top of the key"]) {
    await b("Next rotation").click();
    await expect(drill.getByText("Next shot: " + next)).toBeVisible();
    await b("Next shooter").click();
    await page.getByRole("button", {name: "Skip turn"}).click();
    await drill.getByRole("button", {name: /^Finish rotation/}).click();
    await page.getByRole("button", {name: "Skip turn"}).click();
  }
  await b("Finish this hoop").click();
  await b("View shot chart for " + a).click();
  await expect(
    drill.getByRole("row").filter({ hasText: "Right short corner" }),
  ).toContainText("1 estimated");
  await b("Back to totals").click();
  await expect(drill.getByLabel("Drill run")).toHaveCount(0);
  await expect(b("View shot chart for " + a)).toBeVisible();
});
