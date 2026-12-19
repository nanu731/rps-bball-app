import { BOX_SHOTS, count, validCount, type BoxShot, type Values } from "./domain.ts";
import { Count } from "./ui.tsx";

export function ShotRate({ made, attempts }: { made?: string; attempts?: string }) {
  const m = Number(made), a = Number(attempts);
  const known = made && attempts && validCount(made) && validCount(attempts) && a > 0 && m <= a;
  return <span className="shot-rate">{known ? Number((100 * m / a).toFixed(1)) + "%" : "—"}</span>;
}

export function opponentShot(values: Values, shot: BoxShot, make: boolean): Values | null {
  const made = values[shot.made] ?? "";
  const attempted = values[shot.attempted] ?? "";
  if (!validCount(made) || !validCount(attempted) || (made === "") !== (attempted === "")
    || Number(made) > Number(attempted) || Number(attempted) === Number.MAX_SAFE_INTEGER) return null;
  return { ...values, [shot.made]: String((count(made) ?? 0) + Number(make)),
    [shot.attempted]: String((count(attempted) ?? 0) + 1) };
}

export function OpponentShootingEntry({ values, onChange, onRecord, onUndo, latest, undoLabel }: {
  values: Values;
  onChange: (values: Values) => void;
  onRecord: (values: Values, description: string) => void;
  onUndo: () => void;
  latest?: string;
  undoLabel?: string;
}) {
  return <section className="opponent-shooting" aria-label="Opponent shooting">
    <h4>Opponent</h4>
    <div className="opponent-pad">
      {BOX_SHOTS.map(shot => {
        const made = values[shot.made];
        const attempted = values[shot.attempted];
        return <div className="opponent-shot-row" key={shot.made}>
          <strong>{shot.short} <small>{made || attempted ? `${made || "—"}/${attempted || "—"}` : "—"}</small><ShotRate made={made} attempts={attempted} /></strong>
          <div className="actions">
            {[true, false].map(make => {
              const next = opponentShot(values, shot, make);
              const description = `${shot.short} ${make ? "make" : "miss"}`;
              return <button key={description} type="button" className={make ? "primary" : undefined}
                aria-label={`Record opponent ${description}`} disabled={!next}
                onClick={() => next && onRecord(next, description)}>{description}</button>;
            })}
          </div>
        </div>;
      })}
    </div>
    <div className="opponent-tools">
      <small role="status">{latest ?? "No opponent entries recorded here"}</small>
      <button type="button" disabled={!undoLabel} onClick={onUndo}>Undo opponent{undoLabel ? " " + undoLabel : ""}</button>
      <details><summary>Edit opponent totals</summary>
        {BOX_SHOTS.map(shot => <div className="field-grid" key={shot.made}>
          <Count label={`Opponent ${shot.label.toLowerCase()} made`} value={values[shot.made] ?? ""}
            onChange={raw => onChange({ ...values, [shot.made]: raw })} />
          <Count label={`Opponent ${shot.label.toLowerCase()} attempted`} value={values[shot.attempted] ?? ""}
            onChange={raw => onChange({ ...values, [shot.attempted]: raw })} />
        </div>)}
      </details>
    </div>
  </section>;
}
