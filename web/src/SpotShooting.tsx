import { useState } from "react";
import type { Observation, Session, Template } from "./domain.ts";
import { currentObservations, id } from "./domain.ts";
import "./spot-shooting.css";
import { SpotChart, SpotLocationCourt, rotationSpots } from "./SpotChart.tsx";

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
const hoops = ["Hoop 1", "Hoop 2", "Hoop 3"];
export function isSpotObservation(o: Observation) {
  return [member.id, phase.id, attempt.id].includes(o.template.id);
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
function readShots(records: Observation[]) {
  return records.flatMap((o) => {
    if (
      o.template.id !== attempt.id ||
      !o.playerID ||
      o.values.attempts !== "1" ||
      !["0", "1"].includes(o.values.made)
    )
      return [];
    const [hoop, rotation, spot] = o.note.split(" · ");
    const spots: readonly string[] = rotationSpots[Number(rotation) - 1] ?? [];
    if (!hoops.includes(hoop) || !spots.includes(spot)) return [];
    return [
      {
        id: o.id,
        playerID: o.playerID,
        hoop,
        rotation: Number(rotation),
        spot,
        make: o.values.made === "1",
      },
    ];
  });
}
export function SpotShooting({
  session: s,
  onChange,
  playerFilter = "all",
}: {
  session: Session;
  onChange?: (s: Session) => void;
  playerFilter?: string;
}) {
  const [hoop, setHoop] = useState(hoops[0]);
  const [selection, setSelection] = useState<string[] | null>(null);
  const [selectedSpot, setSpot] = useState("");
  const [chart, setChart] = useState("");
  const [message, setMessage] = useState("");
  const records = currentObservations(s.observations).filter(isSpotObservation);
  const members = records.filter(
    (o) => o.template.id === member.id && o.note === hoop,
  );
  const phaseRecord = records.find(
    (o) => o.template.id === phase.id && o.note === hoop,
  );
  const round = Number(phaseRecord?.values.count ?? 0);
  const group = s.players.filter((p) =>
    members.some((o) => o.playerID === p.id),
  );
  const picked = selection ?? group.map((p) => p.id);
  const spots: readonly string[] = rotationSpots[round - 1] ?? [];
  const spot = spots.includes(selectedSpot) ? selectedSpot : spots[0];
  const shots = readShots(records);
  const hoopShots = shots.filter((shot) => shot.hoop === hoop);
  const last = hoopShots.at(-1);
  const append = (fresh: Observation[]) =>
    onChange?.({ ...s, observations: [...s.observations, ...fresh] });
  const withdraw = (o: Observation): Observation => ({
    ...o,
    id: id(),
    supersedes: o.id,
    correctedAt: new Date().toISOString(),
    withdrawn: true,
  });
  function start() {
    if (!picked.length) return;
    const additions = picked
      .filter((p) => !group.some((exists) => exists.id === p))
      .map((p) => observed(member, p, hoop, {}));
    const removals = members
      .filter((o) => o.playerID && !picked.includes(o.playerID))
      .map(withdraw);
    if (!round) additions.push(observed(phase, null, hoop, { count: "1" }));
    if (additions.length + removals.length) append([...additions, ...removals]);
    setSelection(null);
    setMessage("");
  }
  function score(player: string, make: boolean) {
    append([
      observed(attempt, player, [hoop, round, spot].join(" · "), {
        made: make ? "1" : "0",
        attempts: "1",
      }),
    ]);
    setMessage("");
  }
  // The Results tab combines hoops. A finished recorder stays scoped to the hoop being tracked.
  const results = !onChange || round === 5;
  const scopeShots = onChange ? hoopShots : shots;
  const participants = new Set(
    records
      .filter(
        (o) => o.template.id === member.id && (!onChange || o.note === hoop),
      )
      .map((o) => o.playerID),
  );
  scopeShots.forEach((o) => participants.add(o.playerID));
  const resultPlayers = s.players.filter(
    (p) =>
      participants.has(p.id) &&
      (playerFilter === "all" || p.id === playerFilter),
  );
  const chartPlayer = resultPlayers.find((p) => p.id === chart);
  if (!onChange && !records.length) return null;
  if (onChange && !s.players.length)
    return (
      <p>Include players in this practice before starting spot shooting.</p>
    );
  return (
    <section className="spot-drill" aria-label="Spot shooting drill">
      <div className="section-heading">
        <h2>Spot shooting</h2>
        {onChange && (
          <label className="field">
            Hoop
            <select
              value={hoop}
              onChange={(e) => {
                setHoop(e.target.value);
                setSelection(null);
                setChart("");
                setSpot("");
                setMessage("");
              }}
            >
              {hoops.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {results ? (
        chartPlayer ? (
          <>
            <button type="button" onClick={() => setChart("")}>
              Back to totals
            </button>
            <SpotChart
              key={chartPlayer.id}
              name={chartPlayer.name}
              shots={scopeShots.filter((a) => a.playerID === chartPlayer.id)}
            />
          </>
        ) : (
          <>
            <h3>{onChange ? hoop + " results" : "Practice totals"}</h3>
            {resultPlayers.length === 0 ? (
              <p>No spot shooting recorded for this selection.</p>
            ) : (
              <div className="ledger-rows">
                {resultPlayers.map((p) => {
                  const taken = scopeShots.filter((a) => a.playerID === p.id),
                    made = taken.filter((a) => a.make).length;
                  return (
                    <div className="section-heading" key={p.id}>
                      <div>
                        <strong>
                          #{p.number} {p.name}
                        </strong>
                        <small>
                          {made} made · {taken.length - made} missed ·{" "}
                          {taken.length} attempts
                        </small>
                      </div>
                      <button
                        type="button"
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
      ) : !round || selection !== null ? (
        <div className="spot-setup">
          <div>
            <fieldset>
              <legend>Who’s shooting at this hoop?</legend>
              <div className="spot-picker">
                {s.players.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={picked.includes(p.id)}
                      onChange={(e) =>
                        setSelection(
                          e.target.checked
                            ? [...picked, p.id]
                            : picked.filter((v) => v !== p.id),
                        )
                      }
                    />{" "}
                    #{p.number} {p.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              type="button"
              className="primary"
              disabled={!picked.length}
              onClick={start}
            >
              {round ? "Resume rotation" : "Start rotation 1"}
            </button>
          </div>
          <aside>
            <h3>Four rotations</h3>
            <ol>
              {rotationSpots.map((places, i) => (
                <li key={i}>{places.join(" & ")}</li>
              ))}
            </ol>
          </aside>
        </div>
      ) : (
        <>
          <div className="drill-station">
            <div className="drill-court">
              <div className="drill-round">
                {hoop} · Rotation {round} of 4
              </div>
              <h3>
                {
                  [
                    "Right side",
                    "Elbow to elbow",
                    "Left side",
                    "Top of the key",
                  ][round - 1]
                }
              </h3>
              <SpotLocationCourt spot={spot} spots={spots} />
              <div
                className="spot-locations"
                role="group"
                aria-label="Shooting location"
              >
                {spots.length === 1 ? (
                  <strong>{spot} · 3PT</strong>
                ) : (
                  spots.map((place) => (
                    <button
                      key={place}
                      className={spot === place ? "primary" : ""}
                      aria-pressed={spot === place}
                      onClick={() => setSpot(place)}
                      type="button"
                    >
                      {place}
                    </button>
                  ))
                )}
              </div>
            </div>
            <div className="drill-shooters">
              <div className="drill-roster-title">
                <div>
                  <h3>Shooters</h3>
                  <small>Makes / attempts this rotation</small>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection(group.map((p) => p.id))}
                >
                  Edit group
                </button>
              </div>
              {group.map((p) => {
                const taken = hoopShots.filter(
                  (a) => a.playerID === p.id && a.rotation === round,
                );
                return (
                  <div className="drill-player" key={p.id}>
                    <div>
                      <strong>
                        #{p.number} {p.name}
                      </strong>
                      <small>
                        {taken.filter((a) => a.make).length} / {taken.length}
                      </small>
                    </div>
                    <button
                      type="button"
                      aria-label={"Make for " + p.name}
                      className="primary"
                      onClick={() => score(p.id, true)}
                    >
                      Make
                    </button>
                    <button
                      type="button"
                      aria-label={"Miss for " + p.name}
                      onClick={() => score(p.id, false)}
                    >
                      Miss
                    </button>
                  </div>
                );
              })}
              <div className="drill-last">
                <span role="status">
                  {message ||
                    (last
                      ? `Last: ${s.players.find((p) => p.id === last.playerID)?.name} · ${last.make ? "Make" : "Miss"} · ${last.spot}`
                      : "No attempts at this hoop yet.")}
                </span>
                <button
                  type="button"
                  disabled={!last}
                  onClick={() => {
                    const o = records.find((o) => o.id === last?.id);
                    if (o) {
                      append([withdraw(o)]);
                      setMessage("Last attempt removed.");
                    }
                  }}
                >
                  Undo
                </button>
              </div>
            </div>
          </div>
          <div className="drill-advance">
            <button
              type="button"
              onClick={() => {
                append([
                  observed(
                    phase,
                    null,
                    hoop,
                    { count: String(round + 1) },
                    phaseRecord?.id,
                  ),
                ]);
                setSpot("");
                setMessage("");
              }}
            >
              {round === 4 ? "Finish drill" : "Next rotation"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
