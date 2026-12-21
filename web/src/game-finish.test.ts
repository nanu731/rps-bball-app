import { boxFigures } from "./box-score.ts";
import { withPra } from "./stat-ranking.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { gameFinishInput, mergeGameFinish, pendingStation, type FinishedGame, type GameFinishInput } from "./game-finish.ts";
import type { Capture } from "./domain.ts";

const attempt = (id: string, value: 1 | 2 | 3, made: boolean): Capture => ({
  id,
  value,
  made,
  kind: value === 1 ? "freeThrow" : "shot",
  team: "ours",
  playerID: "A",
  at: "",
  period: "",
  clock: 0,
  x: 0.4,
  y: 0.5,
  label: "",
  note: "",
});
function fixture(): GameFinishInput {
  return {
    players: ["a", "b", "c"].map((id) => ({
      id,
      name: id,
      number: "",
      version: 1,
    })),
    boxRecords: [
      {
        playerID: "A",
        values: {
          points: 6,
          twosMade: 3,
          twosMissed: 1,
          threesMade: 0,
          threesAttempts: 3,
          freeThrowsMade: 0,
          freeThrowsMissed: 0,
          assists: 2,
        },
      },
    ],
    events: [
      attempt("1", 3, true),
      attempt("2", 3, true),
      attempt("3", 1, false),
      { ...attempt("4", 2, true), team: "opponent", playerID: null },
    ],
    boxFinished: true,
    chartFinished: true,
    participation: { b: "dnp" },
  };
}
test("finished chart wins each shooting field even with matching points; independent evidence survives", () => {
  const input = fixture(),
    before = JSON.stringify(input);
  const report = mergeGameFinish(input);
  const [a, b, c] = report.rows;
  assert.equal(report.totals.PTS, 6);
  assert.equal(report.totals.FG, "2/2");
  assert.equal(report.opponent?.points, 2);
  assert.deepEqual(
    report.discrepancies.filter(d => d.id === "a").map((d) => [d.field, d.box, d.chart]),
    [
      ["twosMade", 3, 0],
      ["twosAttempts", 4, 0],
      ["threesMade", 0, 2],
      ["threesAttempts", 3, 2],
      ["freeThrowsAttempts", 0, 1],
    ],
  );
  assert.equal(a.lines[0].assists, 2);
  assert.equal(a.lines[0].threesAttempts, 2);
  assert.equal(b.didNotPlay, true);
  assert.equal(c.participation, "unknown");
  assert.deepEqual(c.lines, []);
  assert.equal(JSON.stringify(input), before);
  assert.ok(report.discrepancies.some(d => d.id === "opponent" && d.box === null && d.chart === 2));
  input.opponentBox = { points: 3 };
  assert.deepEqual(
    mergeGameFinish(input).discrepancies.find(
      (d) => d.id === "opponent" && d.field === "points",
    ),
    {
      id: "opponent",
      name: "Opponent",
      field: "points",
      label: "Points",
      box: 3,
      chart: 2,
    },
  );
});
test("reports expose only the finished source, and chart evidence confirms participation without inventing other stats", () => {
  const input = fixture();
  input.chartFinished = false;
  let report = mergeGameFinish(input);
  assert.equal(report.totals.FG, "3/7");
  assert.equal(report.opponent, null);
  assert.deepEqual(report.discrepancies, []);
  input.boxFinished = false;
  assert.deepEqual(mergeGameFinish(input).rows, []);
  input.chartFinished = true;
  input.opponentBox = { points: 400 };
  input.participation = { a: "dnp", b: "played" };
  report = mergeGameFinish(input);
  assert.deepEqual(report.discrepancies, []);
  assert.equal(report.totals.AST, null);
  assert.equal(report.rows[0].participation, "played");
  assert.equal(report.rows[1].lines[0].points, 0);
  assert.equal(report.rows[2].gamesPlayed, 0);
  assert.equal(report.opponent?.points, 2);
  input.events = [];
  assert.equal(mergeGameFinish(input).totals.PTS, 0);
});
test("unknown counts remain unavailable and every finished-chart shot is counted once", () => {
  const input = fixture();
  input.boxRecords = [
    { playerID: "a", values: { assists: 0 } },
    { playerID: "c", values: { points: 0 } },
  ];
  const report = mergeGameFinish(input);
  assert.equal(
    report.discrepancies.find((d) => d.field === "points")?.box,
    null,
  );
  assert.equal(report.rows[0].lines[0].assists, 0);
  assert.equal(report.rows[2].participation, "unknown");
  assert.deepEqual(report.rows[2].lines, []);
  input.events.push(input.events[0]);
  assert.throws(() => mergeGameFinish(input), /twice/);
});


test("only partial reports flag a missing station", () => {
  const { players, events, boxRecords } = fixture();
  const receipt = { actor_id: "staff", actor_name: "Staff", confirmed_at: "2037-01-01" };
  const report: FinishedGame = {
    started: true, status: "final", game_roster: players, participation: {},
    box: { ...receipt, version_id: "v", records: boxRecords },
    chart: { ...receipt, id: "chart", title: "Game chart", snapshot_id: "snap", players, events },
  };
  assert.equal(pendingStation(null), undefined);
  assert.equal(pendingStation(report), undefined);
  assert.equal(pendingStation({ ...report, started: false, status: "open", chart: null, box: null }), undefined);
  assert.equal(pendingStation({ ...report, status: "partial", chart: null }), "Waiting for the shot chart");
  assert.equal(pendingStation({ ...report, status: "partial", box: null }), "Waiting for the box score");
});

test("published coverage follows confirmed stations even when a chart creates box-score rows", async () => {
  const { finishedStatResults, publishedBoxRows } = await import("./results.ts");
  const { players, boxRecords, events } = fixture();
  const receipt = { actor_id: "staff", actor_name: "Staff", confirmed_at: "2037-01-01" };
  const box = { ...receipt, version_id: "v", records: boxRecords };
  const chart = { ...receipt, id: "chart", title: "Game chart", snapshot_id: "snap", players, events };
  for (const first of ["chart", "box", "both"]) {
    const finish_report: FinishedGame = {
      started: true, status: first === "both" ? "final" : "partial", game_roster: players, participation: {},
      box: first === "chart" ? null : box, chart: first === "box" ? null : chart,
    };
    const results = finishedStatResults({
      games: [{ id: "g", opponent: "Test", date: "2037-01-01", finish_report }],
      versions: [], charts: [{ ...chart, game_id: "g" }],
    });
    const published = publishedBoxRows(results, players);
    assert.deepEqual(published.officialGames, first === "chart" ? [] : ["g"]);
    assert.deepEqual(published.chartGames, first === "box" ? [] : ["g"]);
    assert.equal(boxFigures(published.rows[0].lines).FG, first === "box" ? "3/7" : "2/2");
    assert.equal(boxFigures(published.rows[0].lines).AST, first === "chart" ? null : 2);
  }
});

test("a finished game has the same shooting and appearances in the coach report and season read", async () => {
  const { finishedStatResults, publishedBoxRows, summarizeResults } = await import("./results.ts");
  const input = fixture();
  const receipt = {actor_id:"staff", actor_name:"Staff", confirmed_at:"2037-01-01"};
  const chart = { ...receipt, id:"chart", title:"Game chart", snapshot_id:"snap", players:input.players, events:input.events };
  const game = {
    id:"g", opponent:"TEST ONLY opponent", date:"2037-01-01", game_roster:input.players,
    finish_report: {
      started:true, status:"final" as const,
      game_roster: [...input.players, {...input.players[0], id:"d", name:"d"}].map(p => ({...p, available:p.id !== "c"})),
      zero_decisions:{b:"played" as const}, participation:{a:"played" as const,b:"played" as const,d:"dnp" as const},
      box:{...receipt,version_id:"v",records:input.boxRecords}, chart,
    },
  };
  const report = mergeGameFinish(gameFinishInput(game.finish_report));
  assert.deepEqual(report.rows.map(r => [r.id,r.didNotPlay]), [["a",false],["b",false],["d",true]]);
  const results = finishedStatResults({games:[game],versions:[],charts:[{...chart,game_id:game.id}]});
  const rows = publishedBoxRows(results, input.players).rows;
  assert.deepEqual(rows.map(r => [r.id,r.gamesPlayed,r.didNotPlay]),[["a",1,false],["b",1,false],["d",0,true]]);
  assert.equal(rows[0].lines[0].threesMade,2);
  assert.equal(rows[0].lines[0].assists,2);
  assert.equal(rows[1].lines[0].assists,0);
  assert.equal(summarizeResults(results).shooting.threes.attempts,2);
});

test("finished totals count recorded events without inventing player values or flagging unused shot types", () => {
  const input = fixture();
  input.boxRecords = [
    { playerID: "a", values: { points: 6, threesMade: 2, threesAttempts: 2, offensiveRebounds: 3, chargesDrawn: 5 } },
    { playerID: "c", values: { defensiveRebounds: 2 } },
  ];
  input.events = input.events.filter(e => e.value === 3);
  const report = mergeGameFinish(input);
  assert.deepEqual(report.discrepancies, []);
  assert.equal(report.totals.CHG, 5);
  assert.equal(report.totals.REB, 5);
  assert.equal(report.totals.AST, null);
  assert.equal(report.rows.find(row => row.id === "c")!.lines[0].chargesDrawn, undefined);
  input.boxRecords[0].values!.twosAttempts = 1;
  assert.deepEqual(mergeGameFinish(input).discrepancies.map(d => [d.field, d.box, d.chart]), [["twosAttempts", 1, 0]]);
});

test("Mendham and newer final reports fill blank counts only for players who played", async () => {
  const { finishedStatResults, publishedBoxRows } = await import("./results.ts");
  const base = fixture();
  const records = [{ playerID: "a", values: { offensiveRebounds: 2 } }];
  const receipt = { actor_name: null, actor_id: "test-only", confirmed_at: "2026-12-08" };
  const report: FinishedGame = {
    started: true, status: "final", game_roster: base.players,
    participation: { a: "played", b: "dnp" },
    box: { ...receipt, version_id: "box", records },
    chart: { ...receipt, id: "chart", title: "TEST ONLY", snapshot_id: "chart", players: base.players,
      events: [attempt("made", 3, true)] },
  };
  const figuresFor = (date: string) => {
    const result = mergeGameFinish(gameFinishInput(report, [], date));
    return result.rows.map(row => ({ row, figures: withPra(boxFigures(row.lines)) }));
  };
  for (const date of ["2026-12-08", "2026-12-09"]) {
    const [a, b, c] = figuresFor(date);
    assert.equal(a.figures.PRA, 5);
    assert.equal(a.figures.AST, 0);
    assert.equal(a.figures.REB, 2);
    assert.equal(a.figures.CHG, 0);
    assert.equal(a.figures["FT%"], null);
    assert.equal(b.row.didNotPlay, true);
    assert.equal(b.figures.PRA, null);
    assert.equal(c.figures.PRA, null);

    const results = finishedStatResults({
      games: [{ id: "g", opponent: "TEST ONLY", date, finish_report: report }],
      versions: [], charts: [],
    });
    const rows = publishedBoxRows(results, base.players).rows;
    assert.equal(withPra(boxFigures(rows.find(row => row.id === "a")!.lines)).PRA, 5);
    assert.equal(rows.find(row => row.id === "b")!.didNotPlay, true);
  }
  assert.equal(figuresFor("2026-12-07")[0].figures.PRA, null);
  report.status = "partial";
  report.chart = null;
  assert.equal(figuresFor("2026-12-09")[0].figures.PRA, null);
  assert.deepEqual(records[0].values, { offensiveRebounds: 2 });
});

test("Quick Entry omits unused shot types without creating a false opponent score difference", () => {
  const input = fixture();
  input.chartFinished = false;
  input.opponentBox = { twosMade: 1, twosAttempts: 1 };
  input.boxRecords = [
    { playerID: "a", values: { points: 4, twosMade: 2, twosMissed: 1 } },
    { playerID: "b", values: { points: 3, threesMade: 1, threesMissed: 0 } },
  ];
  const partial = mergeGameFinish(input);
  assert.equal(partial.totals.FG, "3/4");
  assert.equal(boxFigures(partial.rows.flatMap(row => row.lines)).FG, partial.totals.FG);
  assert.equal(boxFigures([partial.opponent!]).PTS, 2);
  input.chartFinished = true;
  const opponent = () => mergeGameFinish(input).discrepancies.filter(d => d.id === "opponent");
  assert.deepEqual(opponent(), []);
  input.opponentBox = { twosMade: 2, twosAttempts: 2 };
  assert.ok(opponent().some(d => d.field === "points" && d.box === 4 && d.chart === 2));
  input.chartFinished = false;
  input.boxRecords[0].values = { points: 4, twosMade: 2 };
  assert.equal(mergeGameFinish(input).totals.FG, null);
});

test("box points win across report and Stats without moving chart shots or counting them twice", async () => {
  const { gamePoints, finishedStatResults, publishedBoxRows } = await import("./results.ts");
  const input = fixture();
  const receipt = { actor_name: null, actor_id: "test", confirmed_at: "2027-01-01" };
  const report: FinishedGame = {
    started: true, status: "final", game_roster: input.players, participation: { b: "dnp" },
    box: { ...receipt, version_id: "v", records: [
      { playerID: "a", values: { points: 0, assists: 2 } },
      { playerID: "c", values: { points: 4, twosMade: 2, twosAttempts: 3 } },
    ], opponent_box: { threesMade: 1, threesAttempts: 2 } },
    chart: { ...receipt, players: input.players, events: input.events, id: "c", snapshot_id: "s", title: "Test" },
  };
  const game = { id: "g", opponent: "Test", date: "2026-12-19", finish_report: report };
  const original = JSON.stringify(report);
  const results = finishedStatResults({ games: [game], versions: [], charts: [] });
  const rows = publishedBoxRows(results, input.players).rows;
  assert.deepEqual(gamePoints(game, null, []), { ours: 4, theirs: 3 });
  assert.equal(boxFigures(rows.flatMap(r => r.lines)).PTS, 4);
  assert.equal(withPra(boxFigures(rows.find(r => r.id === "a")!.lines)).PRA, 2);
  assert.equal(JSON.stringify(report), original);
  assert.equal(mergeGameFinish(gameFinishInput(report, [], "2026-12-18")).totals.PTS, 6);
  report.chart!.events = [];
  assert.deepEqual(gamePoints(game, null, []), { ours: 4, theirs: 3 });
});
