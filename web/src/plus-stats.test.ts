import test from "node:test";
import assert from "node:assert/strict";
import { ledger, type Game } from "./plus-stats.ts";
import { net, newStint } from "./plus-minus.ts";

test("Only signed-off stints count, across reordered fives, gaps and later sign-off", () => {
  const five = ["a", "b", "c", "d", "e"];
  const old: Game = {
    id: "one",
    date: "2037-01-01",
    opponent: "TEST ONLY",
    tracking: {
      finished: true,
      moves: {},
      plays: [
        [3, 0],
        [0, 2],
        [0, 3],
        [2, 0],
      ],
      runs: [
        newStint(0, five),
        newStint(1, [...five.slice(0, 4), "f"]),
        newStint(2, null),
        newStint(3, [...five].reverse()),
      ],
    },
  };
  const next = {
    ...old,
    id: "two",
    tracking: {
      finished: false,
      moves: {},
      plays: [[0, 1] as [number, number]],
      runs: [newStint(0, five)],
    },
  };
  const first = ledger([old, next]);
  assert.deepEqual(
    first.coverage.map((c) => c.status),
    ["Partial", "Awaiting sign-off"],
  );
  assert.deepEqual(
    first.Lineups.map(([, r]) => net(r.score)),
    [5, -2],
  );
  next.tracking.finished = true;
  const after = ledger([old, next]);
  assert.deepEqual(
    after.Lineups.map(([, r]) => [net(r.score), r.entries.size, r.count]),
    [
      [4, 2, 3],
      [-2, 1, 1],
    ],
  );
  assert.deepEqual(
    Object.fromEntries(after.Players.map(([id, r]) => [id, net(r.score)])),
    { a: 2, b: 2, c: 2, d: 2, e: 4, f: -2 },
  );
});
