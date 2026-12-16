import test from "node:test";
import assert from "node:assert/strict";
import {
  newStint,
  breakdown,
  changeFive,
  pairSwap,
  net,
} from "./plus-minus.ts";
const five = ["a", "b", "c", "d", "e"];
test("Repeated lineups aggregate regardless of ordering, partial points stay outside the five", () => {
  const other = changeFive(five, ["e"], ["f"])!;
  const game = breakdown(
    [
      [2, 0],
      [0, 3],
      [0, 2],
      [3, 0],
    ],
    [
      newStint(0, five),
      newStint(1, null),
      newStint(2, other),
      newStint(3, [...five].reverse()),
    ],
  );
  assert.deepEqual(game.missing, [0, 3]);
  assert.deepEqual(game.tracked, [5, 2]);
  assert.deepEqual(
    game.groups.map((g) => [net(g.score), g.indexes]),
    [
      [5, [0, 3]],
      [-2, [2]],
    ],
  );
  assert.equal(
    game.players.reduce((sum, [, score]) => sum + net(score), 0),
    15,
  );
  assert.equal(game.players.find(([k]) => k === "e")?.[1][0], 5);
});
test("Overlapping pairs do not silently change other substitutions", () => {
  assert.equal(pairSwap(["a", "b"], ["f", "g"], "a", "g"), null);
  assert.deepEqual(pairSwap(["a"], ["f"], "a", "g"), {
    out: ["a"],
    incoming: ["g"],
  });
  assert.deepEqual(pairSwap(["a"], [], "b", "f"), {
    out: ["b", "a"],
    incoming: ["f"],
  });
  assert.equal(changeFive(five, ["a", "b"], ["f", "f"]), null);
  assert.equal(changeFive(five, ["a"], ["b"]), null);
});
test("Undo removes a boundary without discarding later points; corrections stay in one stint", () => {
  const runs = [newStint(0, five), newStint(1, ["f", ...five.slice(1)])];
  const a = breakdown(
    [
      [2, 0],
      [0, 3],
    ],
    runs.slice(0, 1),
  );
  assert.deepEqual(a.tracked, [2, 3]);
  assert.equal(a.players.length, 5);
  runs[0].adjust = [1, 0];
  assert.deepEqual(
    breakdown(
      [
        [2, 0],
        [0, 3],
      ],
      runs,
    ).lines.map((r) => r.score),
    [
      [3, 0],
      [0, 3],
    ],
  );
});
