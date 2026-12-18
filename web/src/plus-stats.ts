import { add, breakdown, net, type Pair, type Tracking } from "./plus-minus.ts";

export type Game = {
  id: string;
  date: string;
  opponent: string;
  tracking: Pick<Tracking, "finished" | "runs" | "plays" | "moves"> | null;
};
type Entry = {
  game: Game;
  partial: boolean;
  score: Pair;
  stints: { number: number; score: Pair }[];
};
type Row = {
  ids: string[];
  score: Pair;
  entries: Map<string, Entry>;
  count: number;
};

export function ledger(games: Game[]) {
  const players = new Map<string, Row>(),
    lineups = new Map<string, Row>();
  const coverage = games.map((game) => {
    const t = game.tracking;
    if (!t?.runs.length) return { game, status: "Not tracked" };
    if (!t.finished) return { game, status: "Awaiting sign-off" };
    const result = breakdown(t.plays, t.runs, t.moves);
    if (!result.groups.length) return { game, status: "Not tracked" };
    result.lines.forEach(({ five, score }, i) => {
      if (!five) return;
      function record(board: Map<string, Row>, ids: string[]) {
        const key = [...ids].sort().join(",");
        const row: Row = board.get(key) ?? {
          ids,
          score: [0, 0],
          entries: new Map(),
          count: 0,
        };
        const entry: Entry = row.entries.get(game.id) ?? {
          game,
          partial: result.partial,
          score: [0, 0],
          stints: [],
        };
        entry.score = add(entry.score, score);
        entry.stints.push({ number: i + 1, score });
        row.entries.set(game.id, entry);
        row.score = add(row.score, score);
        row.count++;
        board.set(key, row);
      }
      record(lineups, five);
      for (const id of five) record(players, [id]);
    });
    return {
      game,
      status: result.partial ? "Partial" : "Complete",
      missing: result.missing,
    };
  });
  const rank = (rows: Map<string, Row>) =>
    [...rows].sort(([, a], [, b]) => net(b.score) - net(a.score));
  return { coverage, Lineups: rank(lineups), Players: rank(players) };
}
