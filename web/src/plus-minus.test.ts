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

test("All partial and complete five-for-five swaps across a 12-player roster", () => {
  const bench = ["f", "g", "h", "i", "j", "k", "l"];
  const subset = (pool: string[], mask: number) =>
    pool.filter((_, i) => mask & (1 << i));
  for (let mask = 0; mask < 4096; mask++) {
    const out = subset(five, mask);
    const incoming = subset(bench, mask >> 5);
    const next = changeFive(five, out, incoming);
    if (!out.length || out.length !== incoming.length) {
      assert.equal(next, null);
    } else {
      assert.deepEqual(new Set(next), new Set([
        ...five.filter(id => !out.includes(id)), ...incoming
      ]));
    }
  }
});

test("moving a late score, correcting and undoing it preserves one box total", () => {
  const runs = [newStint(0, five), newStint(1, ["f", ...five.slice(1)])];
  for (const late of [2,3,0]) {
    const {tracked, lines, players} = breakdown([[2,0],[0,2],[late,0]],runs,{2:{run:0}});
    assert.deepEqual(tracked,[2+late,2]);
    assert.deepEqual(lines.map(l=>l.score),[[2+late,0],[0,2]]);
    assert.deepEqual(new Map(players).get("f"),[0,2]);
  }
});
