import { OpponentShootingEntry, opponentShot, ShotRate } from "./OpponentShootingEntry.tsx";
import { recorderName } from "./player-label.ts";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { BoxShot, Manual, Player, Values } from "./domain.ts";
import {
  id as newPlayId, BOX_SHOTS as shots,
  count,
  enteredBoxMisses,
  rebound,
  scoring,
  shown,
  validCount,
} from "./domain.ts";
import { Count, Empty, Notice, Scroller, Tabs } from "./ui.tsx";
import { boxFigures } from "./box-score.ts";
import "./box-entry-rail.css";
import "./box-entry-matchup.css";

const counts = [
  ["offensiveRebounds", "OREB", "Offensive rebounds", "Off. reb"],
  ["defensiveRebounds", "DREB", "Defensive rebounds", "Def. reb"],
  ["assists", "AST", "Assists", "Assist"],
  ["steals", "STL", "Steals", "Steal"],
  ["blocks", "BLK", "Blocks", "Block"],
  ["turnovers", "TOV", "Turnovers", "Turnover"],
  ["fouls", "PF", "Fouls", "Foul"],
  ["chargesDrawn", "CHG", "Charges drawn", "Charge drawn"],
] as const;

function attempts(values: Values, shot: BoxShot) {
  if (values[shot.attempted] !== undefined) return values[shot.attempted];
  try {
    const made = count(values[shot.made] ?? "");
    const missed = count(values[shot.missed] ?? "");
    return made === null || missed === null
      ? ""
      : String(BigInt(made) + BigInt(missed));
  } catch {
    return "";
  }
}

function points(values: Values) {
  try {
    let total = 0n;
    let entered = 0;
    for (const shot of shots) {
      const made = count(values[shot.made] ?? "");
      if (made !== null) {
        entered++;
        total += BigInt(made) * BigInt(shot.points);
      }
    }
    return {
      value: entered ? String(total) : "",
      incomplete: entered !== shots.length,
    };
  } catch {
    return null;
  }
}

function editShot(
  values: Values,
  shot: BoxShot,
  field: "attempted" | "made",
  raw: string,
): Values {
  const next = { ...values };
  const total = field === "attempted" ? raw : attempts(values, shot);
  if (field === "made") next[shot.made] = raw;
  delete next[shot.attempted];
  if (total !== "") {
    try {
      const n = count(total);
      const made = count(next[shot.made] ?? "");
      if (n !== null && made !== null && n >= made) {
        next[shot.missed] = String(n - made);
      } else {
        next[shot.attempted] = total;
      }
    } catch {
      // Keep the raw input in the draft buffer until the entry is corrected.
      next[shot.attempted] = total;
    }
  } else if (field === "attempted") {
    next[shot.missed] = "";
  }
  const score = points(next);
  if (field === "made" && score) next.points = score.value;
  return next;
}

function quickShot(
  values: Values,
  shot: BoxShot,
  made: boolean,
): Values | null {
  try {
    let m = count(values[shot.made] ?? "");
    let x = count(values[shot.missed] ?? "");
    const attempted = count(values[shot.attempted] ?? "");
    if (attempted !== null) {
      const derivedMisses = enteredBoxMisses(values, shot);
      // Resolve prior makes separately so the new shot changes points only by its own value.
      if (m === null && attempted > (x ?? 0)) return null;
      m ??= 0;
      x ??= derivedMisses ?? 0;
    }
    // A first recorded shot has a known outcome. A legacy partial total does not.
    if ((m === null) !== (x === null)) return null;
    const total = BigInt(m ?? 0) + BigInt(x ?? 0) + 1n;
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    const next = editShot(
      { ...values, [shot.attempted]: String(total) },
      shot,
      "made",
      String((m ?? 0) + (made ? 1 : 0)),
    );
    const score = points(next);
    if (!score || !validCount(score.value)) return null;
    return next;
  } catch {
    return null;
  }
}

// Compare the persisted count values, ignoring key order, blank fields and equivalent attempt/miss pairs.
function boxSignature(box: Manual["box"]) {
  return JSON.stringify(
    Object.entries(box)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([id, row]) => {
        const fields = { ...row };
        for (const shot of shots) {
          try {
            const missed = enteredBoxMisses(fields, shot);
            if (missed !== null) {
              fields[shot.missed] = String(missed);
              delete fields[shot.attempted];
            }
          } catch {
            // Invalid text must still differ from the last verified row.
          }
        }
        const entered = Object.entries(fields)
          .filter(([, value]) => value !== "")
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => [
            key,
            validCount(value) ? String(Number(value)) : value,
          ]);
        return entered.length ? [[id, entered]] : [];
      }),
  );
}

function enteredPoints(values: Values) {
  const check = scoring(values).kind;
  if (check === "discrepancy" || check === "invalid") return null;

  const savedTotal = boxFigures([values]).PTS;
  if (savedTotal !== null) return savedTotal;
  // Incomplete historical makes still provide a subtotal when points were omitted.
  const subtotal = points(values)?.value;
  return subtotal && validCount(subtotal) ? Number(subtotal) : null;
}

export function teamScore(rows: Values[]) {
  let total = 0;
  for (const row of rows) {
    const value = enteredPoints(row);
    if (value === null && (row.points || shots.some((shot) => row[shot.made])))
      return null;
    total += value ?? 0;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function canAppendShot(values: Values) {
  if (!values.points) return true;
  const score = points(values);
  return (
    !!score &&
    validCount(values.points) &&
    Number(values.points) === Number(score.value || 0)
  );
}

function PlayerLine({ player, values, shooting }: { player: Player; values: Values; shooting: Values }) {
  const row = { ...values };
  for (const shot of shots) {
    const made = shooting[shot.made];
    const attempted = attempts(shooting, shot);
    const empty = !made && !attempted && !shooting[shot.missed];
    row[shot.made] = empty ? "0" : made ?? "";
    row[shot.attempted] = empty ? "0" : attempted;
    delete row[shot.missed];
  }
  const figures = boxFigures([row]);
  const metrics = ["PTS", "OREB", "DREB", "AST", "STL", "BLK", "TOV", "PF", "CHG", "FG%", "3P%", "FT%"] as const;
  return <header className="player-line">
    <h3>#{player.number} {player.name}</h3>
    <dl>{metrics.map(key => <div key={key}><dt>{key}</dt>
      <dd>{key === "PTS" ? <output aria-label="Points">{teamScore([shooting]) ?? "—"}</output> : figures[key] ?? "—"}</dd></div>)}</dl>
  </header>;
}

const matchupCounts = ["PTS", "REB", "OREB", "DREB", "AST", "STL", "BLK", "TOV", "PF", "CHG"] as const;
const matchupSplits = [["FG%", "FG"], ["2P%", "2PT"], ["3P%", "3PT"], ["FT%", "FT"]] as const;

function hasShotEntry(values: Values, shot: BoxShot) {
  return [shot.made, shot.missed, shot.attempted].some(field => !!values[field]);
}

function matchupFigures(players: Player[], manual: Manual, shooting: Record<string, Values>) {
  const rows = players.map(player => shooting[player.id] ?? {});
  const figures = boxFigures(players.map(player => manual.box[player.id] ?? {}), true);
  const fieldGoals = shots.filter(shot => shot.points !== 1);
  // FG covers the entered field-goal categories. A partially entered category
  // keeps its unknown values, so a missing denominator can't appear as a percentage.
  const combined = boxFigures(rows.filter(row => fieldGoals.some(shot => hasShotEntry(row, shot))).map(row => {
    const entered = { ...row };
    for (const shot of fieldGoals) {
      if (hasShotEntry(row, shot)) continue;
      entered[shot.made] = entered[shot.attempted] = "0";
    }
    return entered;
  }));
  figures.FG = combined.FG;
  figures["FG%"] = combined["FG%"];
  for (const [index, shot] of shots.entries()) {
    const [percent, fraction] = matchupSplits[index + 1];
    const entered = boxFigures(rows.filter(row => hasShotEntry(row, shot)));
    figures[percent] = entered[percent];
    figures[fraction] = entered[fraction];
  }
  return figures;
}

function MatchupTotals({ player, players, manual, shooting, teamPoints }: {
  player: Player;
  players: Player[];
  manual: Manual;
  shooting: Record<string, Values>;
  teamPoints: number | null;
}) {
  const playerName = `#${player.number} ${player.name}`;
  const playerFigures = matchupFigures([player], manual, shooting);
  const teamFigures = matchupFigures(players, manual, shooting);
  playerFigures.PTS = enteredPoints(shooting[player.id] ?? {});
  teamFigures.PTS = teamPoints;
  const rows = [
    { name: playerName, label: `#${player.number}`, values: playerFigures },
    { name: "Our team", label: "Our team", values: teamFigures },
  ];
  return <section className="quick-matchup" aria-label="Player and team comparison">
    <h3>{playerName}</h3>
    <table className="matchup-counts" aria-label="Entered counting totals">
      <thead><tr><th scope="col">Stats</th>{matchupCounts.map(key => <th key={key} scope="col" aria-label={key}>
        {key === "OREB" || key === "DREB" ? <><span>{key}</span><abbr title={key}>{key[0]}R</abbr></> : key}
      </th>)}</tr></thead>
      <tbody>{rows.map(({ name, label, values }) => <tr key={name}>
        <th scope="row" aria-label={name}>{label}</th>
        {matchupCounts.map(key => <td key={key}>{values[key] ?? "—"}</td>)}
      </tr>)}</tbody>
    </table>
    <table className="matchup-shooting" aria-label="Entered shooting totals">
      <thead><tr><th scope="col">Shooting</th>
        {matchupSplits.map(([percent]) => <th scope="col" key={percent}>{percent}</th>)}
      </tr></thead>
      <tbody>{rows.map(({ name, label, values }) => <tr key={name}>
        <th scope="row" aria-label={name}>{label}</th>
        {matchupSplits.map(([percent, fraction]) => <td key={percent}>{values[percent] === "100.0%" ? "100%" : values[percent] ?? "—"}
          <small>{values[fraction] ?? "—"}</small></td>)}
      </tr>)}</tbody>
    </table>
  </section>;
}

export type QuickGame = {
  opponentEntry?: boolean;
  key: string;
  title: string;
  date: string;
  venue: "home" | "away";
  saveStatus: string;
  saveControl?: React.ReactNode;
  historyScope?: number | null;
  visible?: boolean;
};

type QuickPlay = {
  playId?: string;
  order: number;
  player: string;
  before: Values | undefined;
  after: Values;
  description: string;
  detail?: string;
  from: number | null;
  to: number | null;
  awarded: number;
  startsNewTape?: boolean;
};

type QuickOutcome = {
  awarded?: number;
  detail?: string;
  correctsTotals?: boolean;
};

type QuickHistory = {
  box: string;
  roster: string;
  courtTotal: number | null | undefined;
  plays: QuickPlay[];
  latest: QuickPlay & { undone?: true; correctionLabel?: string };
  correction?: { box: Manual["box"]; plays: QuickPlay[] };
};

const opponent = "opponent";
const shotActions = shots.flatMap(shot => [true, false].map(made => ({
  shot, made, label: `${shot.short} ${made ? "make" : "miss"}`,
})));

function readHistory(key: string): QuickHistory | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as QuickHistory | null;
    const row = (candidate: Values | undefined) => candidate !== null && typeof candidate === "object" &&
      !Array.isArray(candidate) && Object.values(candidate).every(field => typeof field === "string");
    const play = (candidate: QuickPlay) => candidate && Number.isSafeInteger(candidate.order) &&
      typeof candidate.player === "string" && typeof candidate.description === "string" &&
      Number.isSafeInteger(candidate.awarded) && candidate.awarded >= 0 && candidate.awarded <= 3 &&
      row(candidate.after) && (candidate.before === undefined || row(candidate.before));
    const list = (candidate: QuickPlay[]) => Array.isArray(candidate) && candidate.every(play);
    if (!value || typeof value.box !== "string" || typeof value.roster !== "string" || !list(value.plays) || !play(value.latest)) return null;
    if (value.correction && (!list(value.correction.plays) || !value.correction.box ||
      !Object.values(value.correction.box).every(row))) return null;
    return value;
  } catch {
    return null;
  }
}

function nextQuickValues(values: Values, action: string, isOpponent: boolean) {
  const shot = shotActions.find(option => option.label === action);
  if (shot) return isOpponent ? opponentShot(values, shot.shot, shot.made)
    : canAppendShot(values) ? quickShot(values, shot.shot, shot.made) : null;
  const stat = counts.find(([, , name]) => name === action);
  return !isOpponent && stat ? quickCount(values, stat[0]) : null;
}

function withRow(box: Manual["box"], player: string, values?: Values) {
  const next = { ...box };
  if (values) next[player] = values;
  else delete next[player];
  return next;
}

function revisePlay(history: QuickHistory, box: Manual["box"], target: QuickPlay,
  replacement: { player: string; description: string } | null, score: (rows: Manual["box"]) => number | null,
) {
  let rebuilt = box;
  const initialized = new Set<string>();
  for (const play of history.plays) {
    if (initialized.has(play.player)) continue;
    initialized.add(play.player);
    rebuilt = withRow(rebuilt, play.player, play.before);
  }
  const plays: QuickPlay[] = [];
  let changed = target;
  for (const play of history.plays) {
    const editing = play.order === target.order;
    if (editing && !replacement) continue;
    const { player, description } = editing && replacement ? replacement : play;
    const before = rebuilt[player];
    const next = nextQuickValues(before ?? {}, description, player === opponent);
    const repair = !shotActions.some(option => option.label === description) && !counts.some(([, , name]) => name === description);
    const after = repair && !editing && boxSignature({ row: before ?? {} }) === boxSignature({ row: play.before ?? {} })
      ? play.after : next;
    if (!after) return null;
    const from = score(rebuilt);
    rebuilt = withRow(rebuilt, player, after);
    const to = score(rebuilt);
    const shot = shotActions.find(option => option.label === description);
    const awarded = shot?.made ? shot.shot.points : 0;
    const revised = { ...play, player, description, before, after, from, to, awarded,
      detail: shot ? `${shot.shot.label}: ${quickShotTotals(after, shot.shot)}` : editing ? undefined : play.detail };
    plays.push(revised);
    if (editing) changed = revised;
  }
  return { box: rebuilt, plays, latest: { ...changed, from: score(box), to: score(rebuilt),
    detail: replacement ? changed.detail : undefined,
    correctionLabel: replacement ? "Corrected" : "Removed" } };
}

function rememberedShooter(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function quickCount(values: Values, field: string): Values | null {
  try {
    const prior = count(values[field] ?? "") ?? 0;
    return prior === Number.MAX_SAFE_INTEGER
      ? null
      : { ...values, [field]: String(prior + 1) };
  } catch {
    return null;
  }
}

function pairMessage(values: Values, shot: BoxShot, shared: boolean) {
  const total = attempts(values, shot);
  const made = values[shot.made] ?? "";
  if (!validCount(total) || !validCount(made)) return "";
  try {
    if (total !== "")
      enteredBoxMisses({ ...values, [shot.attempted]: total }, shot);
  } catch (error) {
    return error instanceof Error
      ? error.message
      : "Check the attempted and made counts.";
  }
  if (total !== "" && made === "" && shared)
    return "Enter makes or clear attempts before saving to the team.";
  if (made === "" && values[shot.missed])
    return `Saved misses: ${values[shot.missed]}. Makes are unentered.`;
  return "";
}

function quickShotTotals(values: Values, shot: BoxShot) {
  const made = values[shot.made];
  const total = attempts(values, shot);
  if (made && total) return `${made} made · ${total} attempted`;
  if (total) return `${total} attempted`;
  if (made) return `${made} made`;
  if (values[shot.missed]) return `${values[shot.missed]} missed`;
  return "Not entered";
}

function MissingShotCount({
  values,
  shot,
  onApply,
}: {
  values: Values;
  shot: BoxShot;
  onApply: (values: Values) => void;
}) {
  const [raw, setRaw] = useState("");
  const total = attempts(values, shot);
  const missingMakes = !values[shot.made];
  const label = missingMakes
    ? "How many were made?"
    : "How many were attempted?";
  const withinRange = missingMakes
    ? !total || Number(raw) <= Number(total)
    : Number(raw) >= Number(values[shot.made]);
  const valid = raw !== "" && validCount(raw) && withinRange;
  return (
    <div className="actions">
      <label className="field">
        {label}
        <input
          inputMode="numeric"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          aria-label={shot.label + ": " + label}
          aria-invalid={raw !== "" && !valid}
        />
      </label>
      <button
        type="button"
        disabled={!valid}
        onClick={() =>
          onApply(
            editShot(values, shot, missingMakes ? "made" : "attempted", raw),
          )
        }
      >
        {missingMakes ? "Set makes" : "Set attempts"}
      </button>
      {raw !== "" && !valid && (
        <small role="status">
          {missingMakes && total
            ? `Enter a whole number from 0 to ${total}.`
            : missingMakes
              ? "Enter zero or a positive whole number."
              : `Enter a whole number of at least ${values[shot.made]}.`}
        </small>
      )}
    </div>
  );
}

function QuickShootingPad({
  recipient,
  values,
  onRecord,
  onEdit,
}: {
  recipient: string;
  values: Values;
  onRecord: (next: Values, description: string, outcome?: QuickOutcome) => void;
  onEdit: () => void;
}) {
  if (!canAppendShot(values))
    return (
      <>
        <p className="muted">
          Check the earlier points and made shots before recording another shot.
        </p>
        <button type="button" onClick={onEdit}>
          Edit shooting totals
        </button>
      </>
    );
  const pad = shots.map((shot) => {
    const make = quickShot(values, shot, true);
    const miss = quickShot(values, shot, false);
    const made = values[shot.made] ?? "";
    const attempted = attempts(values, shot);
    const missed = values[shot.missed] ?? "";
    const missing =
      validCount(made) &&
      validCount(attempted) &&
      validCount(missed) &&
      ((!made && (!!attempted || !!missed)) || (!!made && !attempted));
    return { shot, make, miss, missing };
  });
  return (
    <>
      <div className="quick-shots">
        {pad.map(({ shot }) => {
          const made = values[shot.made];
          const attempted = attempts(values, shot);
          return <div className="quick-shot-totals" key={shot.made}>
            <span className="visually-hidden">{shot.label}: {quickShotTotals(values, shot)}</span>
            <b aria-hidden="true">{shot.short}</b>{" "}
            <small aria-hidden="true">{made || attempted ? `${made || "—"}/${attempted || "—"}` : "—"}</small>
            <ShotRate made={made} attempts={attempted} />
          </div>;
        })}
        {[true, false].flatMap((made) =>
          pad.map(({ shot, make, miss }) => {
            const next = made ? make : miss;
            const description = `${shot.short} ${made ? "make" : "miss"}`;
            return (
              <button
                key={description}
                type="button"
                className={made ? "primary" : undefined}
                aria-label={`Record ${description}`}
                aria-description={recipient}
                disabled={!next}
                onClick={() =>
                  next &&
                  onRecord(next, description, {
                    awarded: made ? shot.points : 0,
                    detail: `${shot.label}: ${quickShotTotals(next, shot)}`,
                  })
                }
              >
                {description}
              </button>
            );
          }),
        )}
      </div>
      {pad
        .filter(({ make, miss }) => !make && !miss)
        .map(({ shot, missing }) => (
          <div className="quick-shot-help" key={shot.made}>
            <strong>{shot.label}</strong>
            {missing ? (
              <MissingShotCount
                key={quickShotTotals(values, shot)}
                values={values}
                shot={shot}
                onApply={(next) =>
                  onRecord(next, `${shot.label} totals updated`, {
                    correctsTotals: true,
                  })
                }
              />
            ) : (
              <button type="button" onClick={onEdit}>
                Edit {shot.label.toLowerCase()} totals
              </button>
            )}
          </div>
        ))}
    </>
  );
}

function QuickLastEntry({
  history,
  players,
  saveStatus,
  saveControl,
  showTransition,
  matchup = false,
  undo,
}: {
  history: QuickHistory | null;
  players: Player[];
  saveStatus: string;
  saveControl?: React.ReactNode;
  showTransition: boolean;
  matchup?: boolean;
  undo: () => void;
}) {
  const last = history?.latest;
  const target = history?.correction ? history.latest : history?.plays.at(-1);
  const name = (play: QuickPlay) =>
    players.find((p) => p.id === play.player)?.name ?? "Player";
  const undoName = target
    ? `Undo ${history?.correction ? "correction to " : ""}${target.description} for ${name(target)}`
    : "Undo";

  return (
    <aside className="quick-slip" aria-label="Last entry">
      <div role="status" aria-atomic="true">
        {last ? (
          <>
            <strong>
              {last.undone
                ? `Undid ${last.description.toLowerCase()} for ${name(last)}.`
                : `${last.correctionLabel ? `${last.correctionLabel} · ` : ""}${name(last)} · ${last.description}`}
            </strong>
            {!last.undone && last.detail && (
              <small className="quick-outcome">{last.detail}</small>
            )}
            {showTransition && (!matchup || last.from !== last.to) && last.from !== null && last.to !== null && (
              <div
                className="quick-change"
                role="img"
                aria-label={`Team points from ${last.from} to ${last.to}`}
              >
                <span>{last.from}</span>
                <span aria-hidden="true">→</span>
                <b>{last.to}</b>
                <small aria-hidden="true">Team points</small>
              </div>
            )}
          </>
        ) : (
          <p className="muted">Awaiting first entry</p>
        )}
      </div>
      <div className="quick-receipt-actions">
        <span className="muted" aria-live="polite" data-draft={saveStatus === "Unsaved changes" || undefined}>{saveStatus}</span>
        <button
          type="button"
          disabled={!target}
          onClick={undo}
          aria-label={undoName}
        >
          {target ? (
            <>
              Undo {matchup ? "our " : ""}{history?.correction ? "correction" : target.description}
              <small>{name(target)}</small>
            </>
          ) : (
            matchup ? "Undo our play" : "Undo"
          )}
        </button>
        {saveControl}
      </div>
    </aside>
  );
}

function QuickRunningScore({
  history,
  players,
  showTape,
}: {
  history: QuickHistory | null;
  players: Player[];
  showTape: boolean;
}) {
  const player = (play: QuickPlay) => players.find((p) => p.id === play.player);
  const name = (play: QuickPlay) => player(play)?.name ?? "Player";
  const plays = history?.plays ?? [];
  const tapeStart = plays.reduce(
    (start, play, index) => (play.startsNewTape ? index + 1 : start),
    0,
  );
  const scoringPlays = showTape
    ? plays
        .slice(tapeStart)
        .filter(
          (play) =>
            play.awarded > 0 &&
            play.from !== null &&
            play.to !== null &&
            play.to - play.from === play.awarded,
        )
        .slice(-5)
    : [];
  return (
    <>
      <section className="quick-tape" aria-label="Running score">
        <h5>Running score</h5>
        {!scoringPlays.length && (
          <p className="muted">Makes recorded here will appear in order.</p>
        )}
        <ol role="list" aria-label="Running score">
          {scoringPlays.map((play, i) => (
            <li
              key={i}
              aria-label={`${name(play)}, ${play.description}, running total ${play.to}`}
            >
              <div>
                {Array.from({ length: play.awarded }, (_, point) => (
                  <span key={point}>{play.to! - play.awarded + point + 1}</span>
                ))}
              </div>
              <small>
                {player(play) ? "#" + player(play)!.number : name(play)}
              </small>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function RailCorrection({ play, players, shootingLocked, apply, close }: {
  play: QuickPlay; players: Player[]; shootingLocked: boolean;
  apply: (replacement: { player: string; description: string } | null) => boolean;
  close: () => void;
}) {
  const title = useId();
  const isOpponent = play.player === opponent;
  const actions = shotActions.some(action => action.label === play.description)
    ? shotActions.map(action => action.label) : counts.map(([, , name]) => name);
  const [player, setPlayer] = useState(play.player);
  const [description, setDescription] = useState(play.description);
  const [error, setError] = useState(false);
  const editable = actions.some(action => action === play.description)
    && !(shootingLocked && !isOpponent && shotActions.some(action => action.label === play.description));
  const commit = (replacement: { player: string; description: string } | null) => {
    if (apply(replacement)) close();
    else setError(true);
  };
  return <section aria-labelledby={title}>
    <h3 id={title}>Correct entry</h3>
    <p>{isOpponent ? "Opponent" : players.find(option => option.id === play.player)?.name} · {play.description}</p>
    {editable ? <>
      {!isOpponent && <label className="field">Player<select value={player} onChange={event => setPlayer(event.target.value)}>
        {players.map(option => <option key={option.id} value={option.id}>#{option.number} {option.name}</option>)}
      </select></label>}
      <label className="field">Entry<select value={description} onChange={event => setDescription(event.target.value)}>
        {actions.map(action => <option key={action}>{action}</option>)}
      </select></label>
      {error && <p role="alert">This change conflicts with the entered totals. Existing entries were kept.</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={player === play.player && description === play.description}
          onClick={() => commit({ player, description })}>Apply correction</button>
        <button type="button" onClick={() => commit(null)}>Remove entry</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
      <small>Save the box score to keep this correction.</small>
    </> : <><p>Review these totals in the entry sheet.</p><button type="button" onClick={close}>Close</button></>}
  </section>;
}

function Points({
  values,
  label = "Points",
}: {
  values: Values;
  label?: string;
}) {
  const score = points(values);
  const overflow =
    score?.value && BigInt(score.value) > BigInt(Number.MAX_SAFE_INTEGER);
  const current = !score
    ? "Unavailable (invalid makes)"
    : overflow
      ? "Unavailable (overflow)"
      : shown(score.value);
  return (
    <>
      <output aria-live="off" aria-label={label}>
        <strong>{current}</strong>
      </output>
      {score?.value && score.incomplete && !overflow && (
        <small className="muted">Subtotal from entered makes</small>
      )}
      {values.points && values.points !== score?.value && (
        <small className="muted">
          Previously entered points: {values.points}. Editing makes recalculates
          points.
        </small>
      )}
    </>
  );
}

type BoxEntryProps = {
  manual: Manual;
  players: Player[];
  onChange: (m: Manual, playId?: string) => void;
  shared: boolean;
  courtShooting?: Record<string, Values>;
  onOpenChart: () => void;
  quickGame: QuickGame;
};

export function BoxEntry(props: BoxEntryProps) {
  return <BoxEntryEditor key={JSON.stringify([props.quickGame.key, props.quickGame.historyScope ?? null])} {...props} />;
}

function BoxEntryEditor({
  manual,
  players,
  onChange,
  shared,
  courtShooting,
  onOpenChart,
  quickGame,
}: BoxEntryProps) {
  const [mode, setMode] = useState(() =>
    !quickGame.opponentEntry && Object.values(manual.box).some((row) =>
      Object.values(row).some((value) => value !== ""),
    )
      ? "Single player"
      : "Quick entry",
  );
  const quickBook = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const book = quickBook.current;
    if (!book || quickGame.visible === false) return;
    const receipt = book.querySelector(".quick-slip");
    const saveDock = document.querySelector(".save-dock");
    const bottom = saveDock?.getBoundingClientRect().top ?? window.innerHeight;
    if (receipt && receipt.getBoundingClientRect().bottom > bottom)
      (book.classList.contains("with-matchup") ? book : book.previousElementSibling ?? book).scrollIntoView({ block: "start", behavior: "instant" });
  }, [mode, quickGame.key, quickGame.visible]);

  const selectionKey = "teamstats-quick-shooter:" + quickGame.key;
  const historyKey = "teamstats-quick-history:" + JSON.stringify([quickGame.key, quickGame.historyScope ?? null]);
  const opponentKey = historyKey + ":opponent";
  const [selected, setSelected] = useState(() =>
    rememberedShooter(selectionKey),
  );
  const [history, setHistory] = useState(() => readHistory(historyKey));
  const [opponentHistory, setOpponentHistory] = useState(() => readHistory(opponentKey));
  const [correction, setCorrection] = useState<QuickPlay | null>(null);
  const correctionButton = useRef<HTMLButtonElement | null>(null);
  const correctionDialog = useRef<HTMLDialogElement>(null);
  const player = players.find((p) => p.id === selected) ?? players[0];
  const values = player ? (manual.box[player.id] ?? {}) : {};
  const roster = JSON.stringify(players.map((p) => p.id).sort());
  const currentHistory =
    history &&
    history.roster === roster &&
    history.box === boxSignature(manual.box)
      ? history
      : null;
  const opponentRows = { [opponent]: manual.opponentBox ?? {} };
  const currentOpponent = opponentHistory?.box === boxSignature(opponentRows) ? opponentHistory : null;
  // A replaced draft or roster must never reactivate old Undo after another refresh.
  useEffect(() => {
    if (history && !currentHistory) saveHistory(false, null);
    if (opponentHistory && !currentOpponent) saveHistory(true, null);
  }, [history, currentHistory, opponentHistory, currentOpponent, historyKey]);
  useLayoutEffect(() => {
    if (correction) correctionDialog.current?.showModal();
  }, [correction]);
  const scoringRows = courtShooting ?? manual.box;
  const scoreFor = (box: Manual["box"]) =>
    teamScore(players.map((p) => box[p.id] ?? {}));
  const total = scoreFor(scoringRows);
  const courtTotal = courtShooting ? total : undefined;
  const showTransition = currentHistory?.courtTotal === courtTotal;
  const scoreOpponent = (box: Manual["box"]) => teamScore([box[opponent] ?? {}]);

  function saveHistory(isOpponent: boolean, next: QuickHistory | null) {
    (isOpponent ? setOpponentHistory : setHistory)(next);
    try {
      const key = isOpponent ? opponentKey : historyKey;
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch {
      // The existing save and recovery path owns the actual box-score records.
    }
  }

  function nextOrder() {
    return Math.max(Date.now(), (currentHistory?.plays.at(-1)?.order ?? 0) + 1,
      (currentOpponent?.plays.at(-1)?.order ?? 0) + 1);
  }

  function selectPlayer(playerID: string) {
    setSelected(playerID);
    try {
      sessionStorage.setItem(selectionKey, playerID);
    } catch {
      // Selection remains usable for the open editor.
    }
  }

  const visiblePlayers =
    mode === "Roster table" ? players : player ? [player] : [];
  const discrepancies = visiblePlayers.flatMap((p) => {
    const check = scoring(manual.box[p.id] ?? {});
    return check.kind === "discrepancy"
      ? [{ name: p.name, id: p.id, detail: check.detail }]
      : [];
  });

  function setValues(playerID: string, next: Values | undefined, playId?: string) {
    const box = withRow(manual.box, playerID, next);
    onChange({ ...manual, box }, playId);
    return box;
  }

  function record(
    p: Player,
    next: Values | null,
    description: string,
    { awarded = 0, detail, correctsTotals = false }: QuickOutcome = {},
  ) {
    if (!next) return;
    const playId = newPlayId();
    const box = setValues(p.id, next, playId);
    const to = courtShooting ? total : scoreFor(box);
    const play = {
      playId, order: nextOrder(),
      player: p.id,
      before: manual.box[p.id],
      after: next,
      description,
      detail,
      from: total,
      to,
      awarded,
      startsNewTape: correctsTotals && (total === null || total !== to),
    };
    saveHistory(false, {
      box: boxSignature(box),
      roster,
      courtTotal,
      plays: [...(currentHistory?.plays ?? []), play],
      latest: play,
    });
  }

  function recordOpponent(next: Values, description: string) {
    const box = { [opponent]: next };
    const shot = shotActions.find(option => option.label === description)?.shot;
    const play = { playId: newPlayId(), order: nextOrder(), player: opponent, before: manual.opponentBox, after: next,
      description, detail: shot ? quickShotTotals(next, shot) : undefined,
      from: scoreOpponent(opponentRows), to: scoreOpponent(box), awarded: 0 };
    onChange({ ...manual, opponentBox: next }, play.playId);
    saveHistory(true, { box: boxSignature(box), roster: "", courtTotal: undefined,
      plays: [...(currentOpponent?.plays ?? []), play], latest: play });
  }

  function undo(isOpponent = false) {
    const active = isOpponent ? currentOpponent : currentHistory;
    const undoTarget = active?.correction ? active.latest : active?.plays.at(-1);
    if (!active || !undoTarget) return;
    const box = active.correction?.box ?? withRow(isOpponent ? opponentRows : manual.box, undoTarget.player, undoTarget.before);
    // An omitted opponent line keeps the last published score. An empty line clears it.
    if (isOpponent) onChange({ ...manual, opponentBox: box[opponent] ?? {} }, undoTarget.playId);
    else onChange({ ...manual, box }, undoTarget.playId);
    const score = isOpponent ? scoreOpponent : courtShooting ? () => total : scoreFor;
    saveHistory(isOpponent, {
      ...active,
      box: boxSignature(box),
      courtTotal: isOpponent ? undefined : courtTotal,
      correction: undefined,
      plays: active.correction?.plays ?? active.plays.slice(0, -1),
      latest: {
        ...undoTarget,
        from: score(isOpponent ? opponentRows : manual.box),
        to: score(box),
        undone: true,
      },
    });
  }

  function applyCorrection(target: QuickPlay, replacement: { player: string; description: string } | null) {
    const isOpponent = target.player === opponent;
    const active = isOpponent ? currentOpponent : currentHistory;
    if (!active?.plays.includes(target) || (!isOpponent && courtShooting &&
      [target.description, replacement?.description].some(description => shotActions.some(option => option.label === description)))) return false;
    const box = isOpponent ? opponentRows : manual.box;
    const result = revisePlay(active, box, target, replacement, isOpponent ? scoreOpponent : courtShooting ? () => total : scoreFor);
    if (!result) return false;
    if (isOpponent) onChange({ ...manual, opponentBox: result.box[opponent] ?? {} }, target.playId);
    else onChange({ ...manual, box: result.box }, target.playId);
    saveHistory(isOpponent, { ...active, box: boxSignature(result.box), plays: result.plays,
      courtTotal: isOpponent ? undefined : courtTotal,
      latest: result.latest, correction: { box, plays: active.plays } });
    return true;
  }

  function closeCorrection() {
    correctionDialog.current?.close();
    setCorrection(null);
    if (correctionButton.current?.isConnected) correctionButton.current.focus();
    else quickBook.current?.querySelector<HTMLButtonElement>('.quick-player[aria-pressed="true"]')?.focus();
  }

  function shootingField(
    p: Player,
    shot: BoxShot,
    field: "attempted" | "made",
    compact = false,
  ) {
    const row = manual.box[p.id] ?? {};
    const label = `${compact ? p.name + " " : ""}${shot.label} ${field}`;
    if (courtShooting) {
      const captured = courtShooting[p.id] ?? {};
      return (
        <span aria-label={label}>
          {shown(
            field === "attempted"
              ? attempts(captured, shot)
              : captured[shot.made],
          )}
        </span>
      );
    }
    return (
      <Count
        compact={compact}
        label={label}
        value={
          field === "attempted" ? attempts(row, shot) : (row[shot.made] ?? "")
        }
        onChange={(raw) => setValues(p.id, editShot(row, shot, field, raw))}
      />
    );
  }

  function countField(p: Player, field: string, name: string, compact = false) {
    const row = manual.box[p.id] ?? {};
    return (
      <Count
        compact={compact}
        key={field}
        label={compact ? `${p.name} ${name}` : name}
        value={row[field] ?? ""}
        onChange={(raw) => setValues(p.id, { ...row, [field]: raw })}
      />
    );
  }

  const recent = [...(currentHistory?.plays ?? []), ...(currentOpponent?.plays ?? [])]
    .sort((a, b) => a.order - b.order).slice(-4);
  const matchup = shared && !!quickGame.opponentEntry;
  const opponentPanel = quickGame.opponentEntry && <OpponentShootingEntry
    values={manual.opponentBox ?? {}} onChange={opponentBox => onChange({ ...manual, opponentBox })}
    onRecord={recordOpponent} onUndo={() => undo(true)}
    latest={currentOpponent?.latest && [
      currentOpponent.latest.undone ? "Undid" : currentOpponent.latest.correctionLabel ?? "Last",
      currentOpponent.latest.description,
      !currentOpponent.latest.undone && currentOpponent.latest.detail,
    ].filter(Boolean).join(" · ")}
    undoLabel={currentOpponent?.correction ? "correction" : currentOpponent?.plays.at(-1)?.description}
  />;
  const scoreboard = <div className={`score-strip${mode === "Quick entry" ? " rail-score-strip" : ""}`}>
    <div className="live-score">Us <output aria-label="Entered team points">{total ?? "Unavailable"}</output>
      {quickGame.opponentEntry && <>– <output aria-label="Opponent points">{scoreOpponent(opponentRows) ?? "—"}</output> Opponent</>}
    </div>
    {(mode !== "Quick entry" || !player) && opponentPanel}
  </div>;

  return (
    <>
      {discrepancies.length > 0 && (
        <Notice>
          <strong>Check scoring</strong>
          <ul>
            {discrepancies.map(({ name, id, detail }) => (
              <li key={id}>
                {name}: {detail}
              </li>
            ))}
          </ul>
          <span>
            Earlier points stay as entered until you change a made-shot count.
          </span>
        </Notice>
      )}
      <Tabs
        items={["Quick entry", "Shot chart", "Roster table", "Single player"]}
        value={mode}
        onChange={(next) =>
          next === "Shot chart" ? onOpenChart() : setMode(next)
        }
        label="Box-score entry mode"
      />
      {(mode !== "Quick entry" || !player) && <>{scoreboard}{quickGame.saveControl}</>}
      {!player ? (
        <Empty title="No players included">
          {shared
            ? "No team players are available. Ask the team owner to check the team roster."
            : "Add players in Settings, then include them in this game."}
        </Empty>
      ) : mode === "Roster table" ? (
        <>
          <Scroller label="Box-score roster">
            <table className="entry-table">
              <thead>
                <tr>
                  <th scope="col">Player</th>
                  {shots.flatMap((shot) => [
                    <th
                      key={shot.attempted}
                      scope="col"
                      title={`${shot.label} attempted`}
                    >
                      {shot.short}A
                    </th>,
                    <th
                      key={shot.made}
                      scope="col"
                      title={`${shot.label} made`}
                    >
                      {shot.short}M
                    </th>,
                  ])}
                  <th scope="col">PTS</th>
                  {counts.map(([field, abbr, label]) => (
                    <th key={field} scope="col" title={label}>
                      {abbr}
                    </th>
                  ))}
                  <th scope="col">REB</th>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => {
                  const row = manual.box[p.id] ?? {};
                  return (
                    <tr key={p.id}>
                      <th scope="row">
                        {p.name}
                        <small>#{p.number}</small>
                      </th>
                      {shots.flatMap((shot) => [
                        <td key={shot.attempted}>
                          {shootingField(p, shot, "attempted", true)}
                          {pairMessage(row, shot, shared) && (
                            <small className="muted">
                              {pairMessage(row, shot, shared)}
                            </small>
                          )}
                        </td>,
                        <td key={shot.made}>
                          {shootingField(p, shot, "made", true)}
                        </td>,
                      ])}
                      <td>
                        <Points
                          values={courtShooting?.[p.id] ?? row}
                          label={`${p.name} points`}
                        />
                      </td>
                      {counts.map(([field, , label]) => (
                        <td key={field}>{countField(p, field, label, true)}</td>
                      ))}
                      <td>{rebound(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Scroller>
        </>
      ) : mode === "Quick entry" ? (
        <section
          ref={quickBook}
          className={`quick-scorebook box-rail${quickGame.opponentEntry ? " with-opponent" : ""}${matchup ? " with-matchup" : ""}`}
          aria-label="Quick box-score entry"
        >
          {scoreboard}
          <div className="quick-controls">
            <div
              className="quick-shooters"
              role="group"
              aria-label="Quick box-score player selection"
            >
              {players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="quick-player"
                  aria-label={`#${p.number} ${p.name}`}
                  aria-pressed={p.id === player.id}
                  onClick={() => selectPlayer(p.id)}
                >
                  <strong>#{p.number}</strong>
                  <span>{recorderName(p.name, players)}</span>
                </button>
              ))}
            </div>
            {matchup && <MatchupTotals player={player} players={players} manual={manual} shooting={scoringRows} teamPoints={total} />}
            <div
              className="quick-pad"
              role="group"
              aria-label={`Record for ${player.name}`}
            >
              {matchup && <strong className="entry-recipient">Recording for #{player.number} {player.name}</strong>}
              {!matchup && <PlayerLine player={player} values={values} shooting={scoringRows[player.id] ?? {}} />}
              {!courtShooting && (
                <QuickShootingPad
                  key={player.id}
                  recipient={`For #${player.number} ${player.name}`}
                  values={values}
                  onEdit={() => setMode("Single player")}
                  onRecord={(next, description, outcome) =>
                    record(player, next, description, outcome)
                  }
                />
              )}
              <div
                className="quick-other-controls"
                role="group"
                aria-label="Other stats"
              >
                {counts.map(([field, , label, short]) => {
                  const next = quickCount(values, field);
                  return (
                    <button
                      key={field}
                      type="button"
                      aria-label={`Record ${label}: ${shown(values[field])}`}
                      aria-description={`For #${player.number} ${player.name}`}
                      disabled={!next}
                      onClick={() =>
                        next &&
                        record(player, next, label, {
                          detail: matchup ? `${shown(values[field])} → ${next[field]}` : `${next[field]} entered`,
                        })
                      }
                    >
                      {short} · {values[field] || "—"}
                    </button>
                  );
                })}
              </div>
            </div>
            <QuickLastEntry
              history={currentHistory}
              players={players}
              saveStatus={quickGame.saveStatus}
              saveControl={quickGame.saveControl}
              showTransition={showTransition}
              matchup={matchup}
              undo={() => undo()}
            />
            {opponentPanel}
            <aside className="box-rail-plays" aria-label="Recent plays">
              <h4>Recent plays</h4>
              {recent.length ? <ul role="list" aria-label="Recent quick entries">
                {recent.map(play => {
                  const shooter = players.find(option => option.id === play.player);
                  return <li key={play.order}>
                    <button type="button" aria-label={`Correct ${shooter?.name ?? "opponent"} ${play.description}`} onClick={event => {
                      correctionButton.current = event.currentTarget;
                      setCorrection(play);
                    }}>
                      <strong>{shooter ? `#${shooter.number} ${shooter.name}` : "Opponent"}</strong>
                      <span>{play.description}</span>
                      <span className="entry-edit">Correct</span>
                    </button>
                  </li>;
                })}
              </ul> : <p className="muted">No entries yet</p>}
            </aside>
            <div className="box-rail-tape">
              <QuickRunningScore history={currentHistory} players={players} showTape={!courtShooting} />
            </div>
          </div>
          <dialog className="box-rail-dialog" aria-label="Correct entry" ref={correctionDialog} onCancel={event => {
            event.preventDefault();
            closeCorrection();
          }}>
            {correction && <RailCorrection key={correction.order} play={correction} players={players}
              shootingLocked={!!courtShooting} apply={replacement => applyCorrection(correction, replacement)} close={closeCorrection} />}
          </dialog>
        </section>
      ) : (
        <>
          <label className="field">
            Player
            <select
              aria-label="Player"
              value={player.id}
              onChange={(e) => selectPlayer(e.target.value)}
            >
              {players.map((p) => (
                <option value={p.id} key={p.id}>
                  #{p.number} {p.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            Points: <Points values={courtShooting?.[player.id] ?? values} />
          </p>
          {shots.map((shot) => (
            <section key={shot.made} aria-label={shot.label}>
              <h3>{shot.label}</h3>
              <div className="field-grid">
                {shootingField(player, shot, "attempted")}
                {shootingField(player, shot, "made")}
              </div>
              {pairMessage(values, shot, shared) && (
                <p className="muted">{pairMessage(values, shot, shared)}</p>
              )}
            </section>
          ))}
          <h3>Other stats</h3>
          <div className="field-grid">
            {counts.map(([field, , label]) => countField(player, field, label))}
          </div>
          <p>
            Total rebounds: <strong>{rebound(values)}</strong>
          </p>
        </>
      )}
    </>
  );
}
