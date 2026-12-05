import assert from "node:assert/strict";
import { test } from "node:test";
import { spotShootingDrill, longShootingDrill } from "./domain.ts";
import { isShootingFinished, parseShootingHoop, shootingProtocol, shootingFormats, shootingHoop, shootingOccurrence, shootingPlanName } from "./practice-shooting.ts";

test("planned shooting identity is the drill row and never replaces legacy keys", () => {
  const id = "70e67501-71e7-4499-a383-299e66f8b0cd";
  const drill = shootingOccurrence({ id, template: longShootingDrill });
  const repeated = { ...drill!, id: "c62dbb7e-d4e4-46ba-8ccd-af8a27a10c71" };
  const first = shootingHoop("Hoop 1", 1, drill);
  assert.equal(parseShootingHoop(first + " · 7 · Left corner three")?.scope, id);
  assert.equal(parseShootingHoop(shootingHoop("Hoop 2", 1, drill))?.scope, id);
  assert.notEqual(parseShootingHoop(shootingHoop("Hoop 1", 1, repeated))?.scope, id);
  assert.equal(parseShootingHoop("Hoop 1 / Run 2 · 1 · Right elbow")?.scope, "run-2");
  assert.equal(isShootingFinished("Hoop 1 / Run 2", "5"), true);
  assert.equal(isShootingFinished(first, "5"), false);
  assert.equal(isShootingFinished(first, "8"), false);
  assert.equal(isShootingFinished(first, "9"), true);
  assert.equal(isShootingFinished(first.replace("25v2", "25"), "8"), true);
  assert.deepEqual(parseShootingHoop(first)?.drill, drill);
  assert.equal(shootingPlanName({ id, template: spotShootingDrill, name: "Spot shooting" }), "12 minute shooting");
  assert.equal(shootingPlanName({ id, template: spotShootingDrill, name: "Team drill" }), "Team drill");
});

test("the long drill shares the original midrange rotations and uses five fixed three-point locations", () => {
  assert.deepEqual(shootingFormats[25].rotations.slice(0, 3), shootingFormats[12].rotations.slice(0, 3));
  assert.deepEqual(shootingFormats[12].rotations[3], ["Top of the key"]);
  assert.deepEqual(shootingFormats[25].rotations.slice(3), [
    ["Left corner three"], ["Left wing three"], ["Top of key three"], ["Right wing three"], ["Right corner three"],
  ]);
  assert.deepEqual(shootingProtocol({id: "old", format: 25}).rotations.slice(3), [
    ["Right corner three", "Right elbow three"],
    ["Right elbow three", "Top of key three"],
    ["Top of key three", "Left elbow three"],
    ["Left elbow three", "Left corner three"],
  ]);
  assert.deepEqual(shootingFormats[25].starts.slice(3), shootingFormats[25].rotations.slice(3).map((rotation) => rotation[0]));
});

test("each planned hoop retains its starting side and crosses from rotation three to the same corner", () => {
  const id = "70e67501-71e7-4499-a383-299e66f8b0cd";
  for (const template of [spotShootingDrill, longShootingDrill]) {
    const drill = shootingOccurrence({id, template})!;
    for (const side of ["left", "right"] as const) {
      const key = shootingHoop("Hoop 2", 1, drill, side);
      const parsed = parseShootingHoop(key)!;
      assert.equal(parsed.side, side);
      const protocol = shootingProtocol(parsed.drill, parsed.side);
      const near = side === "left" ? "Left" : "Right";
      const far = side === "left" ? "Right" : "Left";
      assert.equal(protocol.starts[0], near + " elbow");
      assert.ok(protocol.rotations[2].includes(far + " short corner"));
      assert.deepEqual(protocol.starts.slice(3), drill.format === 12 ? ["Top of the key"] :
        [far + " corner three", far + " wing three", "Top of key three", near + " wing three", near + " corner three"]);
      assert.ok(isShootingFinished(key, drill.format === 12 ? "5" : "9"));
    }
  }
});
