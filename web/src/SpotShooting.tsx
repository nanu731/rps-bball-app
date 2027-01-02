import { confirmAction } from "./Dialog.tsx";
import { useRef, useState } from "react";
import type { Observation, Session, Template } from "./domain.ts";
import { currentObservations, id } from "./domain.ts";
import "./spot-shooting.css";
import { shootingSpotLabel, shootingPercent, SpotChart, SpotLocationCourt } from "./SpotChart.tsx";
import { chartTallies, shotCounts, type ShootingTally } from "./practice-tallies.ts";
import { parseShootingHoop, shootingProtocol, shootingHoop, shootingHoopLabel, type ShootingOccurrence, type StartingSide } from "./practice-shooting.ts";

// Fixed template identities keep the built-in drill distinct from coach-named drills in existing practice snapshots.
const member: Template = {
  id: "92b0e320-f0e6-44c9-bd56-f9b5e27daa01",
  name: "Spot shooting group",
  kind: "note",
  definition: "A shooter assigned to a hoop for spot shooting.",
  version: 1,
};
const phase: Template = {
  id: "92b0e320-f0e6-44c9-bd56-f9b5e27daa02",
  name: "Spot shooting rotation",
  kind: "count",
  definition: "Rotations 1 to 4; 5 means the group finished.",
  version: 1,
};
const attempt: Template = {
  id: "92b0e320-f0e6-44c9-bd56-f9b5e27daa03",
  name: "Spot shooting attempt",
  kind: "makes",
  definition: "One observed shot, identified by hoop, rotation and named spot.",
  version: 1,
};
const turn: Template = {
  ...phase,
  id: "92b0e320-f0e6-44c9-bd56-f9b5e27daa04",
  name: "Spot shooting turn",
  definition: "Position in the hoop's shooting order.",
};
export function isSpotObservation(o: Observation) {
  return [member.id, phase.id, attempt.id, turn.id].includes(o.template.id);
}
function observed(
  template: Template,
  playerID: string | null,
  note: string,
  values: Observation["values"],
  supersedes?: string,
): Observation {
  return {
    id: id(),
    at: new Date().toISOString(),
    playerID,
    template,
    values,
    note,
    ...(supersedes ? { supersedes } : {}),
  };
}
export function readShots(records: Observation[], history: Observation[]) {
  const positions = new Map<string, number>();
  history.forEach((o, i) =>
    positions.set(o.id, o.supersedes ? (positions.get(o.supersedes) ?? i) : i),
  );
  return records
    .flatMap((o) => {
      if (
        o.template.id !== attempt.id ||
        !o.playerID ||
        o.values.attempts !== "1" ||
        !["0", "1"].includes(o.values.made)
      )
        return [];
      const [hoop, rotation, spot, estimate] = o.note.split(" · ");
      const scope = parseShootingHoop(hoop);
      if (!scope || !shootingProtocol(scope.drill, scope.side).rotations[Number(rotation) - 1]?.includes(spot)) return [];
      return [
        {
          id: o.id,
          format: scope.drill?.format ?? 12,
          estimated: estimate === "estimated",
          playerID: o.playerID,
          hoop,
          rotation: Number(rotation),
          spot,
          make: o.values.made === "1",
        },
      ];
    })
    .sort((a, b) => (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0));
}
type Shot = ReturnType<typeof readShots>[number];
const withdraw = (o: Observation): Observation => ({
  ...o,
  id: id(),
  supersedes: o.id,
  correctedAt: new Date().toISOString(),
  withdrawn: true,
});
export function SpotShooting({
  session: s,
  onChange,
  playerFilter = "all",
  hoopKey,
  hoopConfirmed = false,
  phoneSaveStatus,
  saveControl,
  embeddedResults = false,
  tallies = [],
  startRun = 1,
  occurrence,
}: {
  session: Session;
  onChange?: (s: Session) => string | void;
  playerFilter?: string;
  hoopKey?: string;
  hoopConfirmed?: boolean;
  phoneSaveStatus?: string;
  saveControl?: React.ReactNode;
  embeddedResults?: boolean;
  tallies?: ShootingTally[];
  startRun?: number;
  occurrence?: ShootingOccurrence;
}) {
  const [localHoop, setHoop] = useState("Hoop 1");
  const [selectedRun, setRun] = useState(startRun);
  const explicitHoop = hoopKey ? parseShootingHoop(hoopKey) : undefined;
  const drill = explicitHoop?.drill ?? occurrence;
  const activity = drill ? s.plan.findIndex(row => row.id === drill.id) + 1 : 0;
  const run = explicitHoop?.run ?? selectedRun;
  const format = drill?.format ?? 12;
  const [chosenSide, setChosenSide] = useState<StartingSide | null>(null);
  const station = explicitHoop?.hoop ?? localHoop;
  const leftKey = shootingHoop(station, run, drill, "left");
  const baseKey = shootingHoop(station, run, drill);
  const savedPhase = drill && s.observations.find(o => o.template.id === phase.id && (o.note === baseKey || o.note === leftKey));
  const side = savedPhase ? parseShootingHoop(savedPhase.note)!.side : explicitHoop?.side === "left" ? "left" : chosenSide ?? "right";
  const hoop = shootingHoop(station, run, drill, side);
  const { title, rotations, starts } = shootingProtocol(drill, side);
  const lastRotation = rotations.length;
  const phaseTemplate = format === 25 ? {
    ...phase,
    version: drill?.version === 2 ? 3 : 2,
    definition: `Rotations 1 to ${lastRotation}; ${lastRotation + 1} means the group finished.`,
  } : phase;
  const records = currentObservations(s.observations).filter(isSpotObservation);
  const inRun = (note: string) => {
    const parsed = parseShootingHoop(note);
    return !!parsed && (drill ? parsed.drill?.id === drill.id && parsed.drill.format === format : !parsed.drill && parsed.run === run);
  };
  const occupied = records
    .filter((o) => o.template.id === phase.id && inRun(o.note))
    .flatMap((o) => {
      const parsed = parseShootingHoop(o.note);
      return parsed ? [Number(parsed.hoop.slice(5))] : [];
    });
  const lastStation = Math.max(3, ...occupied, Number(localHoop.slice(5)));
  const nextStation = occupied.includes(lastStation)
    ? Math.min(99, lastStation + 1)
    : lastStation;
  const hoops = Array.from(
    { length: nextStation },
    (_, i) => "Hoop " + (i + 1),
  );
  const knownRuns = Array.from(
    new Set([1, run, ...records.flatMap((o) => {
      const parsed = parseShootingHoop(o.note);
      return parsed && !parsed.drill ? [parsed.run] : [];
    })]),
  ).sort((a, b) => a - b);
  const focusNewTurn = useRef(false);
  const focusAfterAdvance = useRef(false);
  const focusAdvanceTarget = (control: HTMLElement | null) => {
    if (control && focusAfterAdvance.current) {
      focusAfterAdvance.current = false;
      const station = control.closest(".drill-station");
      control.focus({ preventScroll: !!station });
      station?.scrollIntoView({ block: "start" });
    }
  };
  const [review, setReview] = useState(false);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [ranked, setRanked] = useState<string[] | null>(null);
  const [editingGroup, setEditingGroup] = useState(false);
  const [override, setSpot] = useState("");
  const [chart, setChart] = useState("");
  const backToChartButton = useRef("");
  function returnToTotals() {
    backToChartButton.current = chart;
    setChart("");
  }
  function restoreChartFocus(key: string, button: HTMLButtonElement | null) {
    if (button && backToChartButton.current === key) {
      backToChartButton.current = "";
      button.focus();
    }
  }
  const [message, setMessage] = useState("");
  const scoped = records.filter((o) => o.note === hoop);
  const otherStations = new Map(
    records
      .filter(
        (o) =>
          o.template.id === member.id &&
          o.playerID &&
          o.note !== hoop &&
          inRun(o.note),
      )
      .map((o) => [o.playerID, o.note.split(" / ")[0]]),
  );
  const validSelection =
    picked.length > 0 && picked.every((player) => !otherStations.has(player));
  const members = scoped
    .filter((o) => o.template.id === member.id)
    .flatMap((o) => s.players.filter((p) => p.id === o.playerID));
  const phaseRecord = scoped.find((o) => o.template.id === phase.id);
  const turnRecord = scoped.find((o) => o.template.id === turn.id);
  const savedOrder = turnRecord?.shooterOrder;
  const group = Array.isArray(savedOrder)
    ? [...members].sort((a,b) => {
        const rank = (id: string) => savedOrder.includes(id) ? savedOrder.indexOf(id) : members.length;
        return rank(a.id) - rank(b.id);
      })
    : members;
  function turnAt(position: number, order = group.map(p => p.id)): Observation {
    return {...observed(turn, null, hoop, {count:String(position)}, turnRecord?.id), shooterOrder:order};
  }
  const remaining = picked.filter(id => !ranked?.includes(id));
  const lineup = [...(ranked ?? []), ...remaining];
  const round = Number(phaseRecord?.values.count ?? 0);
  const needsSide = !round && !!drill && (drill.format === 12 || drill.version === 2);
  const choosingSide = needsSide && (picked.length === 1 || (ranked !== null && remaining.length <= 1));
  const index = Number(turnRecord?.values.count ?? 0);
  const shooter = group[index];
  const nextShooter = group[index + 1];
  const previousShooter = group[index - 1];
  const shots = readShots(records, s.observations);
  const hoopShots = shots.filter((shot) => shot.hoop === hoop);
  const spots = rotations[round - 1] ?? [];
  const last = hoopShots.at(-1);
  const turnShots = hoopShots.filter(
    (a) => a.rotation === round && a.playerID === shooter?.id,
  );
  const lastForTurn = turnShots.filter((a) => !a.estimated).at(-1);
  const spot = spots.includes(override)
    ? override
    : lastForTurn
      ? spots[(spots.indexOf(lastForTurn.spot) + 1) % spots.length]
      : starts[round - 1];
  const alternateSpot = spots.find(place => place !== spot);
  function append(fresh: Observation[]) {
    if (fresh.length)
      return onChange?.({ ...s, observations: [...s.observations, ...fresh] });
  }
  function reset() {
    setChosenSide(null);
    setRanked(null);
    setEditingGroup(false);
    setPicked([]);
    setReview(false);
    setSpot("");
    setChart("");
    setMessage("");
  }
  function start() {
    if (!validSelection || (needsSide && !chosenSide)) return;
    if (round) {
      const kept = group.filter((p) => picked.includes(p.id));
      const added = picked.filter((id) => !kept.some((p) => p.id === id));
      const order = [...kept.map((p) => p.id), ...added];
      const next = group.slice(index).find((p) => order.includes(p.id));
      const nextIndex = next ? order.indexOf(next.id) : kept.length;
      const rows = scoped
        .filter(
          (o) => o.template.id === member.id && !picked.includes(o.playerID!),
        )
        .map(withdraw);
      rows.push(...added.map((id) => observed(member, id, hoop, {})));
      if (rows.length || nextIndex !== index) rows.push(turnAt(nextIndex, order));
      if (append(rows)) return;
      focusNewTurn.current = true;
      reset();
      return;
    }
    if (append([
      ...lineup.map((p) => observed(member, p, hoop, {})),
      observed(phaseTemplate, null, hoop, { count: "1" }),
      observed(turn, null, hoop, { count: "0" }),
    ])) return;
    focusNewTurn.current = true;
    reset();
  }
  function score(make: boolean) {
    if (!shooter || !spots.includes(spot)) return;
    const problem = append([
      observed(attempt, shooter.id, [hoop, round, spot].join(" · "), {
        made: make ? "1" : "0",
        attempts: "1",
      }),
    ]);
    if (problem) {
      setMessage(problem);
      return;
    }
    setSpot("");
    setMessage("");
  }
  async function advance() {
    if (drill && shooter && !turnShots.length && !(await confirmAction(
      `Skip ${shooter.name} in rotation ${round}?`,
      "No shots were recorded for this turn. You can go back before the next rotation starts.",
      "Skip turn", "Keep recording",
    ))) return;
    const problem = append(shooter
      ? [turnAt(index + 1)]
      : [
          observed(phaseTemplate, null, hoop, { count: String(round + 1) }, phaseRecord?.id),
          turnAt(0),
        ]);
    if (problem) { setMessage(problem); return; }
    focusAfterAdvance.current = true;
    setSpot("");
    setMessage("");
  }
  const finished = round === lastRotation + 1;
  const results = !onChange || finished || hoopConfirmed;
  const scopeShots = [...(onChange ? hoopShots : shots.filter(a => inRun(a.hoop))),
    ...chartTallies(tallies.filter(t => t.session_id === s.id && (onChange ? t.hoop === hoop : inRun(t.hoop))))];
  const participants = new Set(
    records
      .filter(
        (o) =>
          o.template.id === member.id &&
          (onChange ? o.note === hoop : inRun(o.note)),
      )
      .map((o) => o.playerID),
  );
  scopeShots.forEach((a) => participants.add(a.playerID));
  const resultPlayers = s.players.filter(
    (p) =>
      participants.has(p.id) &&
      (playerFilter === "all" || playerFilter === p.id),
  );
  const {made: scopeMade, attempts: scopeTotal} = shotCounts(scopeShots);
  const teamChart = chart === "team" && !onChange && playerFilter === "all";
  const chartPlayer = resultPlayers.find((p) => p.id === chart);
  if (!onChange && !scopeTotal && !records.some((o) => inRun(o.note))) return null;
  if (onChange && !s.players.length)
    return (
      <p>Include players in this practice before starting the shooting drill.</p>
    );
  const lastPlayer = last && s.players.find(player => player.id === last.playerID);
  const lastShooter = lastPlayer?.name ?? "Player";
  const reassigned = last && records.some(row => row.id === last.id && row.supersedes);
  const receiptLabel = reassigned ? "Reassigned shot ·" : last?.estimated ? "Totals correction ·" : "Last:";
  const lastAttemptStatus = (
    <div className="drill-last" role="status">
      {message || (last
        ? `${receiptLabel} ${lastShooter} · ${last.make ? "Make" : "Miss"} · ${shootingSpotLabel(last.spot)}${last.estimated ? " (estimated location)" : ""}`
        : "No attempts at this hoop yet.")}
    </div>
  );
  const backButton = previousShooter && (
    <button type="button" onClick={() => {
      const problem = append([turnAt(index - 1)]);
      setMessage(problem || "");
      if (problem) return;
      focusAfterAdvance.current = true;
      setSpot("");
    }}>
      Back to {previousShooter.name}
    </button>
  );
  const canUndo = last && (!drill || last.rotation === round);
  const outcome = last?.make ? "make" : "miss";
  const undoButton = (
    <button
      type="button"
      disabled={!canUndo}
      aria-description={canUndo ? lastShooter : undefined}
      onClick={async () => {
        if (drill && last && shooter && last.playerID !== shooter.id && !(await confirmAction(
          `Undo ${lastShooter}’s ${last.make ? "make" : "miss"}?`,
          `You are recording for ${shooter.name}. This removes the previous shooter’s attempt from rotation ${round}.`,
          "Undo attempt",
        ))) return;
        const o = records.find((o) => o.id === last?.id);
        if (o) {
          const problem = append([withdraw(o)]);
          if (problem) { setMessage(problem); return; }
          if (last && !last.estimated && shooter?.id === last.playerID && last.rotation === round) setSpot(last.spot);
          setMessage(`${lastShooter} · ${outcome} removed.`);
        }
      }}
    >
      {canUndo ? `Undo ${lastPlayer?.number ? "#" + lastPlayer.number : lastShooter}’s ${outcome}` : "Undo shot"}
    </button>
  );
  return (
    <section className="spot-drill" aria-label={title + " drill"}>
      {!embeddedResults && <div className="section-heading drill-title">
        <h2>{title}</h2>
        {!hoopKey && onChange && (
          <label className="field">
            Hoop
            <select
              value={localHoop}
              onChange={(e) => {
                setHoop(e.target.value);
                reset();
              }}
            >
              {hoops.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
        )}
        {!hoopKey && !drill && (knownRuns.length > 1 || (onChange && finished)) && (
          <label className="field">
            Drill run
            <select
              value={run}
              onChange={(e) => {
                setRun(Number(e.target.value));
                reset();
              }}
            >
              {knownRuns.map((n) => (
                <option key={n} value={n}>
                  Run {n}
                </option>
              ))}
              {onChange && finished && (
                <option value={Math.max(...knownRuns) + 1}>
                  Start another run
                </option>
              )}
            </select>
          </label>
        )}
      </div>}
      {results ? (
        chartPlayer || teamChart ? (
          <>
            <button type="button" autoFocus onClick={returnToTotals}>
              Back to totals
            </button>
            <SpotChart
              key={chart}
              name={chartPlayer?.name ?? "Team"}
              locations={[...new Set(rotations.flat())]}
              shots={chartPlayer ? scopeShots.filter((a) => a.playerID === chartPlayer.id) : scopeShots}
            />
          </>
        ) : (
          <>
            {!embeddedResults && <h3 tabIndex={onChange ? -1 : undefined} ref={focusAdvanceTarget}>
              {onChange ? shootingHoopLabel(hoop) + " results" : "Practice totals"}
            </h3>}
            {!onChange && playerFilter === "all" && (
              <div className="section-heading">
                <p><strong>Team</strong><small>{scopeMade}/{scopeTotal} made · {shootingPercent(scopeMade, scopeTotal)}</small></p>
                {scopeShots.length > 0 && <button type="button" ref={button => restoreChartFocus("team", button)} onClick={() => setChart("team")}>View team shot chart</button>}
              </div>
            )}
            {!resultPlayers.length ? (
              <p>No shots recorded for this selection.</p>
            ) : (
              <div className="ledger-rows">
                {resultPlayers.map((p) => {
                  const {made, attempts} = shotCounts(scopeShots.filter(a => a.playerID === p.id));
                  return (
                    <div className="section-heading" key={p.id}>
                      <div>
                        <strong>
                          #{p.number} {p.name}
                        </strong>
                        <small>
                          {made}/{attempts} made · {shootingPercent(made, attempts)}
                        </small>
                      </div>
                      <button
                        type="button"
                        ref={button => restoreChartFocus(p.id, button)}
                        aria-label={"View shot chart for " + p.name}
                        onClick={() => setChart(p.id)}
                      >
                        View shot chart
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )
      ) : !round || editingGroup ? (
        <div className="spot-setup">
          <div>
            {ranked === null && <fieldset>
              <legend>Who’s shooting at this hoop?<span className="entry-count" role="status">{picked.length} selected</span></legend>
              {!!round && <p>New players join the end of the shooting order.</p>}
              <button className="review-group" type="button" ref={reviewButton} disabled={!picked.length}
                onClick={() => setReview(!review)}>{review ? "Show full roster" : "Review selected"}</button>
              <div className="spot-picker">
                {s.players.filter(p => !review || picked.includes(p.id)).map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      ref={picked[0] === p.id ? focusAdvanceTarget : undefined}
                      disabled={
                        otherStations.has(p.id) && !picked.includes(p.id)
                      }
                      checked={picked.includes(p.id)}
                      onChange={e => {
                        const next = e.target.checked ? [...picked, p.id] : picked.filter(id => id !== p.id);
                        if (review) {
                          if (next.length) reviewButton.current?.focus();
                          else setReview(false);
                        }
                        setPicked(next);
                      }}
                    />{" "}
                    #{p.number} {p.name}
                    {otherStations.has(p.id)
                      ? " · " + otherStations.get(p.id)
                      : ""}

                  </label>
                ))}
              </div>
            </fieldset>}
            {ranked !== null && <fieldset className="shooting-order">
              <legend>{remaining.length <= 1 ? "Shooting order" : ranked.length === 0 ? "Who shoots first?" : ranked.length === 1 ? "Who shoots second?" : "Who shoots next?"}</legend>
              {ranked.length > 0 && <ol>{(remaining.length <= 1 ? lineup : ranked).map(id => <li key={id}>{s.players.find(p => p.id === id)?.name}</li>)}</ol>}
              {remaining.length > 1 && <div className="order-choices">
                {remaining.map((id, i) => <button type="button" key={id}
                  ref={i === 0 ? focusAdvanceTarget : undefined}
                  onClick={() => {
                    focusAfterAdvance.current = true;
                    setRanked([...ranked, id]);
                  }}>{s.players.find(p => p.id === id)?.name}</button>)}
              </div>}
              <button type="button" onClick={() => {
                focusAfterAdvance.current = true;
                setRanked(null);
              }}>Back to players</button>
            </fieldset>}
            {choosingSide && <fieldset className="starting-side"><legend>Starting side</legend>
              <p>Use the shooter’s left or right when facing the hoop.</p>
              <div>{(["left", "right"] as const).map(value => <label key={value}>
                <input type="radio" name={baseKey} ref={value === (chosenSide ?? "left") ? focusAdvanceTarget : undefined}
                  checked={chosenSide === value} onChange={() => setChosenSide(value)} />
                Start from {value} side
              </label>)}</div>
              <p aria-live="polite">{chosenSide ? `First two spots: ${starts[0]} → ${rotations[0][1].toLowerCase()}` : "Choose a side to start rotation 1."}</p>
            </fieldset>}
            {(ranked === null || remaining.length <= 1) && <button
              type="button"
              className="primary"
              ref={focusAdvanceTarget}
              disabled={!validSelection || (choosingSide && !chosenSide)}
              onClick={() => {
                if (!round && picked.length > 1 && ranked === null) {
                  focusAfterAdvance.current = true;
                  setRanked([]);
                } else start();
              }}
            >
              {round ? "Resume rotation" : picked.length > 1 && ranked === null ? "Set shooting order" : choosingSide && chosenSide ? `Start rotation 1 from ${chosenSide}` : "Start rotation 1"}
            </button>}
          </div>
          {(!needsSide || chosenSide) && <aside>
            <h3>Shooting rotations</h3>
            <ol>
              {rotations.map((places, i) => (
                <li key={i}>{[starts[i], ...places.filter(place => place !== starts[i])].map(shootingSpotLabel).join(" ↔ ")}</li>
              ))}
            </ol>
          </aside>}
        </div>
      ) : (
        <>
          <div className="drill-meta">
            <strong>
              {activity > 0 && <>Activity {activity} · </>}<span>{station}</span> · Rotation {round} of {lastRotation}
            </strong>
            {!hoopKey && (
              <button
                type="button"
                onClick={() => {
                  setReview(false);
                  setPicked(group.map((p) => p.id));
                  setEditingGroup(true);
                }}
              >
                Edit group
              </button>
            )}
          </div>
          <div className="rotation-progress" aria-hidden="true">
            {rotations.map((_, i) => <span key={i} className={i < round ? "reached" : ""} />)}
          </div>
          {shooter ? (
            <div className="drill-station drill-rail">
              <div className="drill-shooters">
                <div className="drill-shooter-heading">
                  <div>
                    <small>Shooter {index + 1} of {group.length} · 60-second turn</small>
                    <h3
                      tabIndex={-1}
                      aria-label={`#${shooter.number} ${shooter.name}`}
                      ref={(heading) => {
                        if (heading && focusNewTurn.current) {
                          focusNewTurn.current = false;
                          heading.focus({ preventScroll: true });
                          heading.closest(".drill-station")?.scrollIntoView({ block: "start" });
                        }
                      }}
                    ><span className="shooter-number" aria-hidden="true">#{shooter.number}</span> {shooter.name}</h3>
                    <span className="turn-count">{turnShots.filter(a => a.make).length}/{turnShots.length} this turn</span>
                  </div>
                  <div className="drill-spot-cue">
                    <SpotLocationCourt spot={spot} spots={spots} />
                    {nextShooter?.number && <small>Next #{nextShooter.number}</small>}
                  </div>
                </div>
                <div className="spot-choice" role="group" aria-label="Shooting location">
                  <p className="next-spot" aria-live="polite" aria-atomic="true"
                    data-alternate={alternateSpot && shootingSpotLabel(alternateSpot)}>
                    Next shot: <strong>{shootingSpotLabel(spot)}</strong>
                  </p>
                  {alternateSpot && <button type="button" onClick={() => setSpot(alternateSpot)}>Switch spot</button>}
                </div>
                <div className="spot-actions">
                  <button type="button" className="primary" ref={focusAdvanceTarget} aria-label={"Make for " + shooter.name} aria-description={shootingSpotLabel(spot)} onClick={() => score(true)}>Make</button>
                  <button type="button" aria-label={"Miss for " + shooter.name} aria-description={shootingSpotLabel(spot)} onClick={() => score(false)}>Miss</button>
                </div>
                <div className="turn-receipt">
                  {undoButton}
                  {nextShooter && <button type="button" className="next-shooter" onClick={advance}>Next shooter</button>}
                  {saveControl}
                  {lastAttemptStatus}
                  {phoneSaveStatus && <span role="status">{phoneSaveStatus}</span>}
                </div>
                {(!nextShooter || previousShooter) && <div className="turn-controls">
                  {backButton}
                  {!nextShooter && <button type="button" className="finish-rotation" onClick={advance}>
                    Finish rotation {round}
                  </button>}
                </div>}
                {nextShooter && (group.length > index+2
                  ? <label className="drill-up-next">Up next <select value={nextShooter.id} onChange={e => {
                      const selected = e.currentTarget.value;
                      const order = [...group.slice(0,index+1).map(p => p.id), selected, ...group.slice(index+1).filter(p => p.id !== selected).map(p => p.id)];
                      setMessage(append([turnAt(index, order)]) || "");
                    }}>{group.slice(index+1).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                  : <p className="drill-up-next">Up next: {nextShooter.name}</p>)}
              </div>
            </div>
          ) : (
            <div className="spot-wait">
              <h3>{round === lastRotation ? `Rotation ${round} complete` : "Waiting for next rotation"}</h3>
              <p>
                Everyone at this hoop has finished. Continue on the coach’s
                call.
              </p>
              <button type="button" className="primary" ref={focusAdvanceTarget} onClick={advance}>
                {round === lastRotation ? "Finish this hoop" : "Next rotation"}
              </button>
              {backButton}
              {undoButton}
              {lastAttemptStatus}
              {phoneSaveStatus && <p role="status">{phoneSaveStatus}</p>}
              {saveControl}
            </div>
          )}
        </>
      )}
      {onChange && !hoopConfirmed && !!round && !chartPlayer && (
        <Corrections
          key={JSON.stringify([hoop, round, index, group.map(p => p.id)])}
          currentPlayer={shooter?.id ?? previousShooter?.id}
          players={group}
          records={records}
          shots={hoopShots}
          hoop={hoop}
          round={round}
          drill={drill}
          append={(rows) => {
            const problem = append(rows);
            if (!problem && rows.length) setMessage("");
            return problem;
          }}
          saveStatus={hoopKey ? phoneSaveStatus : undefined}
        />
      )}
    </section>
  );
}
function Corrections({
  currentPlayer,
  players,
  records,
  shots,
  hoop,
  round,
  drill,
  append,
  saveStatus,
}: {
  currentPlayer?: string;
  players: Session["players"];
  records: Observation[];
  shots: Shot[];
  hoop: string;
  round: number;
  drill?: ShootingOccurrence;
  append: (items: Observation[]) => string | void;
  saveStatus?: string;
}) {
  const { rotations, starts } = shootingProtocol(drill, parseShootingHoop(hoop)?.side);
  const [player, setPlayer] = useState(currentPlayer ?? players[0]?.id ?? "");
  const [rotation, setRotation] = useState(Math.min(round, rotations.length));
  const [shotID, setShotID] = useState("");
  const [target, setTarget] = useState("");
  const [makes, setMakes] = useState<string | null>(null);
  const [misses, setMisses] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | { action: string }>("");
  const eligible = shots.filter(
    (a) => a.playerID === player && a.rotation === rotation,
  );
  const existingMakes = eligible.filter((a) => a.make).length;
  const existingMisses = eligible.length - existingMakes;
  const selected = eligible.find((a) => a.id === shotID) ?? eligible.at(-1);
  function resetForm() {
    setMakes(null);
    setMisses(null);
    setShotID("");
    setTarget("");
    setNotice("");
  }
  function applyTotals() {
    const wanted = [
      makes === null ? existingMakes : Number(makes),
      misses === null ? existingMisses : Number(misses),
    ];
    if (
      [makes, misses].some((value) => value !== null && !/^\d+$/.test(value)) ||
      !wanted.every((n) => Number.isSafeInteger(n) && n >= 0) ||
      wanted.some((n) => n > 1000)
    ) {
      setNotice("Enter a whole number from 0 to 1,000.");
      return;
    }
    const revised: Observation[] = [];
    const counts = new Map(
      rotations[rotation - 1].map((place) => [
        place,
        shots.filter((s) => s.playerID === player && s.spot === place).length,
      ]),
    );
    for (const [i, make] of [true, false].entries()) {
      const matched = eligible.filter((a) => a.make === make);
      for (const excess of matched.slice(wanted[i])) {
        const old = records.find((o) => o.id === excess.id)!;
        revised.push(withdraw(old));
        counts.set(excess.spot, (counts.get(excess.spot) ?? 0) - 1);
      }
    }
    for (const [i, make] of [true, false].entries()) {
      const current = make ? existingMakes : existingMisses;
      for (let n = current; n < wanted[i]; n++) {
        const place = [...counts.keys()].reduce(
          (best, next) => (counts.get(next)! < counts.get(best)! ? next : best),
          starts[rotation - 1],
        );
        revised.push(
          observed(
            attempt,
            player,
            [hoop, rotation, place, "estimated"].join(" · "),
            { made: make ? "1" : "0", attempts: "1" },
          ),
        );
        counts.set(place, counts.get(place)! + 1);
      }
    }
    const problem = append(revised);
    if (problem) {
      setNotice(problem);
      return;
    }
    resetForm();
    setNotice(revised.length ? { action: "Totals updated" } : "Totals already match.");
  }
  return (
    <details className="spot-correction">
      <summary>Correct attempts or totals</summary>
      <div className="spot-filters">
        <label className="field">
          Player
          <select
            value={player}
            onChange={(e) => {
              setPlayer(e.target.value);
              resetForm();
            }}
          >
            {players.map((p) => (
              <option value={p.id} key={p.id}>
                #{p.number} {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Rotation
          <select
            value={rotation}
            onChange={(e) => {
              setRotation(Number(e.target.value));
              resetForm();
            }}
          >
            {rotations.slice(0, round).map((_, i) => (
              <option value={i + 1} key={i}>
                Rotation {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h4>Edit totals</h4>
      <p>
        Extra attempts use the player’s least-used spot in this rotation and are
        labeled estimated. Reducing a total removes the most recent matching
        attempts.
      </p>
      <div className="spot-filters">
        <label>
          Makes
          <input
            type="number"
            min="0"
            step="1"
            value={makes ?? existingMakes}
            onChange={(e) => setMakes(e.target.value)}
          />
        </label>
        <label>
          Misses
          <input
            type="number"
            min="0"
            step="1"
            value={misses ?? existingMisses}
            onChange={(e) => setMisses(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={makes === null && misses === null}
          onClick={applyTotals}
        >
          Apply totals
        </button>
      </div>
      {!!eligible.length && players.length > 1 && (
        <>
          <h4>Move a shot to another player</h4>
          <label className="field">
            Attempt
            <select
              value={selected?.id ?? ""}
              onChange={(e) => {
                setShotID(e.target.value);
                setNotice("");
              }}
            >
              {eligible.map((a, i) => (
                <option key={a.id} value={a.id}>
                  {i + 1}. {a.estimated
                    ? `Estimated · ${a.make ? "Make" : "Miss"} · ${shootingSpotLabel(a.spot)}`
                    : `${shootingSpotLabel(a.spot)} · ${a.make ? "Make" : "Miss"}`}
                </option>
              ))}
            </select>
          </label>
          <div className="spot-filters">
            <label className="field">
              Move to
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Choose player</option>
                {players
                  .filter((p) => p.id !== player)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.number} {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!selected || !target}
              onClick={() => {
                const old = records.find((o) => o.id === selected?.id);
                if (
                  !old ||
                  !players.some((p) => p.id === target) ||
                  player === target
                )
                  return;
                const problem = append([
                  {
                    ...old,
                    id: id(),
                    playerID: target,
                    supersedes: old.id,
                    correctedAt: new Date().toISOString(),
                  },
                ]);
                if (problem) {
                  setNotice(problem);
                  return;
                }
                resetForm();
                setNotice({ action: "Shot moved" });
              }}
            >
              Move shot
            </button>
          </div>
        </>
      )}
      <p role="status">{typeof notice === "string" ? notice : saveStatus
        ? `${notice.action}. ${saveStatus}`
        : `${notice.action} in this draft.`}</p>
    </details>
  );
}
