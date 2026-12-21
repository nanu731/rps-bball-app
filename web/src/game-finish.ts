import { rosterLabels } from "./domain.ts";
import { boxFigures, type StatLine } from "./box-score.ts";
import { chartShooting } from "./chart-box.ts";
import { BOX_FIELDS, BOX_SHOTS, count, type Capture, type Player } from "./domain.ts";

export type Participation = "played" | "dnp" | "unknown";
export type GameFinishInput = {
  players: (Player & { available?: boolean })[];
  preferBoxPoints?: boolean;
  boxFinished: boolean;
  chartFinished: boolean;
  zeroBlankCounts?: boolean;
  boxRecords: { playerID?: string; values?: StatLine }[];
  events: Capture[];
  participation?: Record<string, Participation>;
  zeroDecisions?: Record<string, Participation>;
  opponentBox?: StatLine | null;
};

type Receipt = { actor_name: string | null; actor_id: string; confirmed_at: string };
export type FinishedGame = {
  points_priority?: "box" | "chart";
  started: boolean;
  status: "open" | "partial" | "final";
  game_roster: (Player & { available?: boolean })[];
  participation: Record<string, Participation>;
  zero_decisions?: Record<string, Participation>;
  box: (Receipt & { version_id: string; opponent_box?: StatLine | null; records: GameFinishInput["boxRecords"] }) | null;
  chart: (Receipt & { id: string; title: string; snapshot_id: string; players: Player[]; events: Capture[] }) | null;
};

export function pendingStation(report?: FinishedGame | null) {
  if (report?.status !== "partial") return;
  if (report.box && !report.chart) return "Waiting for the shot chart";
  if (report.chart && !report.box) return "Waiting for the box score";
  return "Report incomplete";
}

export function gameFinishInput(report: FinishedGame, roster: Player[] = [], date = ""): GameFinishInput {
  // The zero-count policy starts with the December 8 Mendham scrimmage.
  return {
    players: rosterLabels(report.game_roster, roster),
    participation: report.participation,
    opponentBox: report.box?.opponent_box, zeroDecisions: report.zero_decisions,
    preferBoxPoints: report.points_priority ? report.points_priority === "box" : !date || date >= "2026-12-19",
    boxFinished: !!report.box, chartFinished: !!report.chart,
    zeroBlankCounts: report.status === "final" && !!report.box && !!report.chart && date >= "2026-12-08",
    boxRecords: report.box?.records ?? [], events: report.chart?.events ?? [],
  };
}

const shootingFields = [
  ["points", "Points"],
  ...BOX_SHOTS.flatMap((s) => [
    [s.made, s.label + " made"],
    [s.attempted, s.label + " attempted"],
  ]),
];

const zeroShooting: StatLine = { points: 0 };
for (const shot of BOX_SHOTS) {
  zeroShooting[shot.made] = 0;
  zeroShooting[shot.missed] = 0;
  zeroShooting[shot.attempted] = 0;
}

// Quick Entry omits unused shot types. Only complete paired entries support a
// subtotal. A missing denominator on an entered shot remains unknown.
function enteredShooting(line: StatLine) {
  const result = { ...line };
  let entered = false;
  for (const shot of BOX_SHOTS) {
    if ([shot.made, shot.missed, shot.attempted].every(k => line[k] == null)) {
      result[shot.made] = result[shot.missed] = 0;
    } else if (line[shot.made] != null && (line[shot.missed] != null || line[shot.attempted] != null)) {
      entered = true;
    } else return line;
  }
  if (!entered || (line.points != null && Number(line.points) !== boxFigures([result]).PTS)) return line;
  return result;
}

function shootingCounts(line: StatLine) {
  const counts: Record<string, number | null> = {};
  const read = (key: string) => count(String(line[key] ?? ""));
  for (const shot of BOX_SHOTS) {
    const made = read(shot.made);
    const missed = read(shot.missed);
    counts[shot.made] = made;
    counts[shot.attempted] =
      read(shot.attempted) ??
      (made !== null && missed !== null ? made + missed : null);
  }
  counts.points = read("points") ?? boxFigures([line]).PTS;
  return counts;
}

export function mergeGameFinish(input: GameFinishInput) {
  const players = new Map(input.players.map((p) => [p.id.toLowerCase(), p]));
  const box = new Map<string, StatLine>();
  if (input.boxFinished) {
    for (const record of input.boxRecords) {
      if (!record.playerID)
        throw Error("A finished box-score row is missing its player.");
      const id = record.playerID.toLowerCase();
      if (box.has(id))
        throw Error("A player appears twice in the finished box score.");
      box.set(id, record.values ?? {});
    }
  }
  const events = input.chartFinished ? input.events : [];
  const seenPlayers = new Set(
    events
      .filter(
        (e) =>
          e.team === "ours" &&
          e.playerID &&
          (e.kind === "event" || e.made != null),
      )
      .map((e) => e.playerID!.toLowerCase()),
  );
  // The existing shot calculator takes player-attributed attempts; give the opposing team one aggregate key.
  const shots = chartShooting(
    events.map((e) => ({
      ...e,
      team: "ours",
      playerID:
        e.team === "opponent"
          ? "opponent"
          : (e.playerID?.toLowerCase() ?? null),
    })),
  );
  // Quick Entry omits zeroes. Once the box has scoring, never add chart-only
  // baskets to its total, even if the two recorders chose different players.
  const preferBox = input.boxFinished && input.preferBoxPoints !== false;
  const boxPoints = (line: StatLine) => shootingCounts(enteredShooting(line)).points;
  const hasBoxScore = preferBox && [...box.values()].some(line => boxPoints(line) !== null);
  const teamChart = Object.keys(shots).some(id => id !== "opponent");
  const reviews = new Map(
    Object.entries(input.participation ?? {}).map(([id, value]) => [
      id.toLowerCase(),
      value,
    ]),
  );
  const discrepancies: {
    id: string;
    name: string;
    field: string;
    label: string;
    box: number | null;
    chart: number;
  }[] = [];
  let comparedFields = 0;
  function mergeLine(
    id: string,
    name: string,
    recorded: StatLine | undefined,
    court: StatLine | undefined,
  ) {
    const official = !preferBox ? null : id === "opponent"
      ? boxPoints(recorded ?? {}) : hasBoxScore ? boxPoints(recorded ?? {}) ?? 0 : null;
    const points: StatLine = official === null ? {} : { points: official, officialPoints: official };
    if (!court) return { ...recorded, ...points };
    const chart = shootingCounts(court);
    if (recorded) {
      const manual = shootingCounts(enteredShooting(recorded));
      for (const [field, label] of shootingFields) {
        if (manual[field] !== null) comparedFields++;
        if (manual[field] !== chart[field] && !(manual[field] === null && chart[field] === 0))
          discrepancies.push({
            id,
            name,
            field,
            label,
            box: manual[field],
            chart: chart[field]!,
          });
      }
    }
    const emptyChart = id === "opponent" ? !shots.opponent : !teamChart;
    const shooting = emptyChart && official !== null ? enteredShooting(recorded ?? {}) : { ...court, ...chart };
    return { ...recorded, ...shooting, ...points };
  }
  const ids =
    input.boxFinished || input.chartFinished
      ? new Set([...players.keys(), ...box.keys(), ...seenPlayers])
      : new Set<string>();
  const rows = Array.from(ids, (id) => {
    const player = players.get(id);
    const name = player?.name ?? "Former roster player";
    const raw = box.get(id);
    const played =
      seenPlayers.has(id) ||
      Object.values(raw ?? {}).some((value) => Number(value) > 0);
    const status: Participation = played ? "played" : (reviews.get(id) ?? "unknown");
    const court =
      input.chartFinished && status === "played"
        ? (shots[id] ?? zeroShooting)
        : undefined;
    const confirmedZero = input.boxFinished && input.zeroDecisions?.[id] === "played" &&
      !Object.values(raw ?? {}).some(value => Number(value) > 0);
    const evidence = confirmedZero ? Object.fromEntries(BOX_FIELDS.map(([field]) => [field, 0])) : raw ?? (input.boxFinished && court ? {} : undefined);
    const line = status === "played" ? mergeLine(id, name, evidence, court) : { ...evidence };
    if (input.chartFinished && !court)
      for (const key of Object.keys(zeroShooting)) delete line[key];
    if (input.zeroBlankCounts && status === "played")
      for (const [field] of BOX_FIELDS)
        if (line[field] == null || line[field] === "") line[field] = 0;
    return {
      id,
      name,
      number: player?.number,
      participation: status,
      gamesPlayed: Number(status === "played"),
      didNotPlay: status === "dnp",
      lines: status === "dnp" || !Object.keys(line).length ? [] : [input.chartFinished ? line : enteredShooting(line)],
    };
  }).filter(row => players.get(row.id)?.available !== false || row.participation === "played");
  const opponent =
    input.chartFinished || (input.boxFinished && input.opponentBox)
      ? mergeLine(
          "opponent",
          "Opponent",
          input.boxFinished ? (input.opponentBox ? enteredShooting(input.opponentBox) : shots.opponent ? {} : undefined) : undefined,
          input.chartFinished ? (shots.opponent ?? zeroShooting) : undefined,
        )
      : null;
  const totals = boxFigures(rows.flatMap(row => row.lines), true);
  if (input.chartFinished && !(hasBoxScore && !teamChart)) {
    const teamLines = Object.entries(shots)
      .filter(([id]) => id !== "opponent")
      .map(([, value]) => value);
    const chart = boxFigures(teamLines.length ? teamLines : [zeroShooting]);
    for (const field of [
      ...(hasBoxScore ? [] : ["PTS" as const]),
      "FG",
      "FG%",
      "2PT",
      "2P%",
      "3PT",
      "3P%",
      "FT",
      "FT%",
      "eFG%",
      ...(hasBoxScore ? [] : ["TS%" as const]),
    ] as const)
      Object.assign(totals, { [field]: chart[field] });
  }
  return { rows, totals, opponent, discrepancies, comparedFields };
}
