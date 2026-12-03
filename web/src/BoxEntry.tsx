import { Fragment, useState } from "react";
import type { BoxShot, Manual, Player, Values } from "./domain.ts";
import {
  BOX_SHOTS as shots,
  count,
  enteredBoxMisses,
  rebound,
  scoring,
  shown,
  validCount,
} from "./domain.ts";
import { Count, Empty, Notice, Scroller, Tabs } from "./ui.tsx";
import { boxFigures } from "./box-score.ts";

const counts = [
  ["offensiveRebounds", "OREB", "Offensive rebounds"],
  ["defensiveRebounds", "DREB", "Defensive rebounds"],
  ["assists", "AST", "Assists"],
  ["steals", "STL", "Steals"],
  ["blocks", "BLK", "Blocks"],
  ["turnovers", "TOV", "Turnovers"],
  ["fouls", "PF", "Fouls"],
  ["chargesDrawn", "CHG", "Charges drawn"],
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

function teamScore(rows: Values[]) {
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

export type QuickGame = {
  key: string;
  title: string;
  date: string;
  venue: "home" | "away";
  saveStatus: string;
};

type QuickPlay = {
  player: string;
  before: Values | undefined;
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
  latest: QuickPlay & { undone?: true };
};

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
  values,
  onRecord,
  onEdit,
}: {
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
        {pad.map(({ shot }) => (
          <div className="quick-shot-totals" key={shot.made}>
            <strong>{shot.short}</strong>
            <small>{quickShotTotals(values, shot)}</small>
          </div>
        ))}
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
  showTransition,
  undo,
  compact = false,
}: {
  history: QuickHistory | null;
  players: Player[];
  saveStatus: string;
  showTransition: boolean;
  undo: () => void;
  compact?: boolean;
}) {
  const last = history?.latest;
  const target = history?.plays.at(-1);
  const name = (play: QuickPlay) =>
    players.find((p) => p.id === play.player)?.name ?? "Player";
  const undoName = target
    ? `Undo ${target.description} for ${name(target)}`
    : "Undo";

  return (
    <aside
      className={
        compact ? "quick-last quick-last-inline" : "quick-last quick-last-side"
      }
      aria-label="Last entry"
    >
      <h4>Last entry</h4>
      <div className="quick-slip">
        <div role="status" aria-atomic="true">
          {last ? (
            <>
              <strong>
                {last.undone
                  ? `Undid ${last.description.toLowerCase()} for ${name(last)}.`
                  : `${name(last)} · ${last.description}`}
              </strong>
              {!last.undone && last.detail && (
                <small className="quick-outcome">{last.detail}</small>
              )}
              {showTransition && last.from !== null && last.to !== null && (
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
            <p className="muted">No quick entries in this view.</p>
          )}
        </div>
        <div className="quick-receipt-actions">
          <span className="muted">{saveStatus}</span>
          <button
            type="button"
            disabled={!target}
            onClick={undo}
            aria-label={undoName}
          >
            {target ? (
              <>
                Undo {target.description}
                <small>{name(target)}</small>
              </>
            ) : (
              "Undo"
            )}
          </button>
        </div>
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
  const description = (play: QuickPlay) =>
    `${name(play)} · ${play.description}`;
  const plays = history?.plays ?? [];
  const latest = history?.latest;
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
  const earlierPlays = (latest?.undone ? plays : plays.slice(0, -1))
    .slice(-3)
    .reverse();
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
      {earlierPlays.length > 0 && (
        <ul
          className="quick-earlier"
          role="list"
          aria-label="Recent quick entries"
        >
          {earlierPlays.map((play, i) => (
            <li key={i}>{description(play)}</li>
          ))}
        </ul>
      )}
    </>
  );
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

export function BoxEntry({
  manual,
  players,
  onChange,
  shared,
  courtShooting,
  onOpenChart,
  quickGame,
}: {
  manual: Manual;
  players: Player[];
  onChange: (m: Manual) => void;
  shared: boolean;
  courtShooting?: Record<string, Values>;
  onOpenChart: () => void;
  quickGame: QuickGame;
}) {
  const [mode, setMode] = useState(() =>
    Object.values(manual.box).some((row) =>
      Object.values(row).some((value) => value !== ""),
    )
      ? "Single player"
      : "Quick entry",
  );
  const selectionKey = "teamstats-quick-shooter:" + quickGame.key;
  const [selected, setSelected] = useState(() =>
    rememberedShooter(selectionKey),
  );
  const [history, setHistory] = useState<QuickHistory | null>(null);
  const player = players.find((p) => p.id === selected) ?? players[0];
  const values = player ? (manual.box[player.id] ?? {}) : {};
  const roster = JSON.stringify(players.map((p) => p.id).sort());
  const currentHistory =
    history &&
    history.roster === roster &&
    history.box === boxSignature(manual.box)
      ? history
      : null;
  // A replaced draft or roster must not reactivate old Undo after another refresh.
  if (history && !currentHistory) setHistory(null);
  const undoTarget = currentHistory?.plays.at(-1);
  const scoringRows = courtShooting ?? manual.box;
  const scoreFor = (box: Manual["box"]) =>
    teamScore(players.map((p) => box[p.id] ?? {}));
  const total = scoreFor(scoringRows);
  const courtTotal = courtShooting ? total : undefined;
  const showTransition = currentHistory?.courtTotal === courtTotal;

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

  function setValues(playerID: string, next: Values | undefined) {
    const box = { ...manual.box };
    if (next) box[playerID] = next;
    else delete box[playerID];
    onChange({ ...manual, box });
    return box;
  }

  function record(
    p: Player,
    next: Values | null,
    description: string,
    { awarded = 0, detail, correctsTotals = false }: QuickOutcome = {},
  ) {
    if (!next) return;
    const box = setValues(p.id, next);
    const to = courtShooting ? total : scoreFor(box);
    const play = {
      player: p.id,
      before: manual.box[p.id],
      description,
      detail,
      from: total,
      to,
      awarded,
      startsNewTape: correctsTotals && (total === null || total !== to),
    };
    setHistory({
      box: boxSignature(box),
      roster,
      courtTotal,
      plays: [...(currentHistory?.plays ?? []), play],
      latest: play,
    });
  }

  function undo() {
    if (!currentHistory || !undoTarget) return;
    const box = setValues(undoTarget.player, undoTarget.before);
    setHistory({
      box: boxSignature(box),
      roster,
      courtTotal,
      plays: currentHistory.plays.slice(0, -1),
      latest: {
        ...undoTarget,
        from: total,
        to: courtShooting ? total : scoreFor(box),
        undone: true,
      },
    });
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
        <section className="quick-scorebook" aria-label="Quick box-score entry">
          <header className="quick-match">
            <div>
              <h3>{quickGame.title}</h3>
              <p>
                <time dateTime={quickGame.date}>{quickGame.date}</time> ·{" "}
                {quickGame.venue === "home" ? "Home" : "Away"}
              </p>
            </div>
            <div className="quick-team-score">
              <output aria-live="off" aria-label="Entered team points">
                {total ?? "Unavailable"}
              </output>
              <small>Entered team points</small>
              {total === null && (
                <small>Check entered shooting and points</small>
              )}
            </div>
          </header>
          <div className="quick-desk">
            <div
              className="quick-shooters"
              role="group"
              aria-label="Quick box-score player selection"
            >
              <div className="quick-rule">
                <h4>Shooters</h4>
                <small aria-hidden="true">PTS</small>
              </div>
              {players.map((p) => {
                const active = p.id === player.id;
                const row = scoringRows[p.id] ?? {};
                const score = enteredPoints(row);
                return (
                  <Fragment key={p.id}>
                    <button
                      type="button"
                      className="quick-player"
                      aria-pressed={active}
                      aria-expanded={active}
                      onClick={() => selectPlayer(p.id)}
                    >
                      <span className="quick-number">#{p.number}</span>
                      <strong>{p.name}</strong>
                      <span className="quick-pts">
                        {score ?? "—"}
                        <span className="visually-hidden">
                          {" "}
                          {score === null ? "points not available" : "points"}
                        </span>
                      </span>
                    </button>
                    {active && (
                      <div className="quick-pad">
                        <h5>Record for {player.name}</h5>
                        <div className="quick-current-points">
                          <Points values={row} />
                        </div>
                        <QuickLastEntry
                          compact
                          history={currentHistory}
                          players={players}
                          saveStatus={quickGame.saveStatus}
                          showTransition={showTransition}
                          undo={undo}
                        />
                        {!courtShooting && (
                          <QuickShootingPad
                            values={values}
                            onEdit={() => setMode("Single player")}
                            onRecord={(next, description, outcome) =>
                              record(player, next, description, outcome)
                            }
                          />
                        )}
                        <details
                          className="quick-other"
                          open={courtShooting ? true : undefined}
                        >
                          <summary>Other stats</summary>
                          <div className="quick-other-controls">
                            {counts.map(([field, abbr, label]) => {
                              const next = quickCount(values, field);
                              return (
                                <button
                                  key={field}
                                  type="button"
                                  aria-label={`Record ${label}: ${shown(values[field])}`}
                                  disabled={!next}
                                  onClick={() =>
                                    next &&
                                    record(player, next, label, {
                                      detail: `${next[field]} entered`,
                                    })
                                  }
                                >
                                  {abbr} · {values[field] || "—"}
                                </button>
                              );
                            })}
                          </div>
                        </details>
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>
            <div className="quick-log">
              <QuickLastEntry
                history={currentHistory}
                players={players}
                saveStatus={quickGame.saveStatus}
                showTransition={showTransition}
                undo={undo}
              />
              <QuickRunningScore
                history={currentHistory}
                players={players}
                showTape={!courtShooting}
              />
            </div>
          </div>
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
