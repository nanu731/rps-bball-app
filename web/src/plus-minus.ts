import type { Manual, Player } from "./domain.ts";
export type Pair = [number, number];
export type Stint = { at: number; five: string[] | null; adjust: Pair };
type ScoreFlag = {
  id: string;
  side: number;
  pts: number;
  run: number;
  when: Pair;
};
export type Tracking = {
  flags: ScoreFlag[];
  moves: Record<string, { run: number; flag?: ScoreFlag }>;
  history: string[];
  holder: string | null;
  label: string | null;
  eligible: boolean;
  revision: number;
  finished: boolean;
  pending: number[];
  plays: Pair[];
  score: Pair;
  runs: Stint[];
};
export const newStint = (at: number, five: string[] | null): Stint => ({
  at,
  five,
  adjust: [0, 0],
});
export const net = ([a, b]: Pair) => a - b;
export const signed = (n: number) => (n > 0 ? "+" + n : String(n));
export const scoreText = (score: Pair) => score.join("–");
export const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
export function boxPoints(
  manual: Manual,
  players: Player[],
  points: (values: Manual["box"][string][]) => number | null,
): Pair | null {
  const us = points(players.map((p) => manual.box[p.id] ?? {})),
    them = points([manual.opponentBox ?? {}]);
  return us == null || them == null ? null : [us, them];
}
export function breakdown(
  plays: Pair[],
  runs: Stint[],
  moves: Tracking["moves"] = {},
) {
  const players = new Map<string, Pair>(),
    groups = new Map<
      string,
      { five: string[]; score: Pair; indexes: number[] }
    >();
  const tracked: Pair = [0, 0],
    missing: Pair = [0, 0];
  // Each play has exactly one destination, even after a scoring correction.
  const scores = runs.map((run) => run.adjust);
  let stint = 0;
  plays.forEach((play, index) => {
    if (!runs.length || index < runs[0].at) return;
    while (stint + 1 < runs.length && runs[stint + 1].at <= index) stint++;
    const target = moves[index]?.run ?? stint;
    scores[target] = add(scores[target], play);
  });
  const lines = runs.map(({ at, five }, i) => {
    const score = scores[i];
    const bucket = five ? tracked : missing;
    bucket[0] += score[0];
    bucket[1] += score[1];
    if (five) {
      const key = [...five].sort().join(",");
      const group = groups.get(key) ?? { five, score: [0, 0], indexes: [] };
      group.score = add(group.score, score);
      group.indexes.push(i);
      groups.set(key, group);
      for (const id of five)
        players.set(id, add(players.get(id) ?? [0, 0], score));
    }
    return { at, score, five };
  });
  return {
    lines,
    tracked,
    missing,
    adjusted: add(tracked, missing),
    partial: runs.some((r) => !r.five),
    players: [...players].sort((a, b) => net(b[1]) - net(a[1])),
    groups: [...groups.values()].sort((a, b) => net(b.score) - net(a.score)),
  };
}
export function changeFive(five: string[], out: string[], incoming: string[]) {
  if (
    !out.length ||
    incoming.length !== out.length ||
    !out.every((id) => five.includes(id)) ||
    incoming.some((id) => five.includes(id)) ||
    new Set(out).size !== out.length
  )
    return null;
  const next = five.map((id) => incoming[out.indexOf(id)] ?? id);
  return new Set(next).size === 5 ? next : null;
}
export function pairSwap(
  out: string[],
  incoming: string[],
  x: string,
  y: string,
) {
  const a = [...out],
    b = [...incoming],
    i = a.indexOf(x),
    j = b.indexOf(y),
    k = Math.min(a.length, b.length);
  if (i >= 0 && j >= 0 && i !== j) return null;
  if (i >= 0 && i < k) b[i] = y;
  else if (j >= 0 && j < k) a[j] = x;
  else {
    if (i >= 0) a.splice(i, 1);
    if (j >= 0) b.splice(j, 1);
    a.splice(k, 0, x);
    b.splice(k, 0, y);
  }
  return b.length > 5 ? null : { out: a, incoming: b };
}

// Retain both boundaries: scoring corrections and delayed plays refer to stint indexes.
export function openingStretch(lines: ReturnType<typeof breakdown>["lines"]) {
  const [first, second] = lines;
  if (
    !second?.five ||
    first.at !== 0 ||
    second.at === 0 ||
    !first.score.some(Boolean)
  )
    return null;
  const five = second.five;
  if (first.five && !first.five.every((id) => five.includes(id))) return null;
  return { five, score: first.score, assigned: !!first.five, end: second.at };
}

export function setOpeningFive(runs: Stint[], assign: boolean): Stint[] {
  return [{ ...runs[0], five: assign ? runs[1].five : null }, ...runs.slice(1)];
}
