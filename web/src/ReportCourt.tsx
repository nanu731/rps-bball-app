import { useEffect, useRef, useState } from "react";
import { CourtDiagram } from "./Capture.tsx";
import type { Capture } from "./domain.ts";
import type { Game } from "./server.ts";

type ReportShot = Capture & {
  game?: Pick<Game, "date" | "opponent">;
  shooter?: string;
};
const shooter = (s: ReportShot) =>
  s.team === "opponent" ? "Opponent" : s.shooter || "Player not recorded";
const outcome = (s: Capture) => `${s.value}-point ${s.made ? "make" : "miss"}`;

export function ReportCourt({
  shots,
  team,
}: {
  shots: ReportShot[];
  team: Capture["team"];
}) {
  const court = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [selection, select] = useState<{ ids: string[]; index: number } | null>(
    null,
  );
  const visible = shots.filter(
    (s) =>
      s.kind === "shot" &&
      s.team === team &&
      s.made != null &&
      Number.isFinite(s.x) &&
      Number.isFinite(s.y),
  );
  const spots = new Map<string, ReportShot[]>();
  for (const shot of visible) {
    const key = `${shot.x}/${shot.y}`;
    if (!spots.has(key)) spots.set(key, []);
    spots.get(key)!.push(shot);
  }
  const shot =
    selection && visible.find((s) => s.id === selection.ids[selection.index]);
  const opened = Boolean(shot);
  useEffect(() => {
    if (!opened) return;
    panel.current?.focus({ preventScroll: true });
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !panel.current?.contains(e.target))
        select(null);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        select(null);
        trigger.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [opened]);
  function open(e: React.MouseEvent<HTMLButtonElement>, anchor: ReportShot) {
    const bounds = court.current!.getBoundingClientRect();
    // Include nearby marks covered by a fingertip, even when a neighbor's button received the tap.
    const pointer = e.detail > 0;
    const x = pointer ? e.clientX - bounds.left : anchor.x! * bounds.width;
    const y = pointer ? e.clientY - bounds.top : anchor.y! * bounds.height;
    const distance = (s: ReportShot) =>
      Math.hypot(s.x! * bounds.width - x, s.y! * bounds.height - y);
    const ids = visible
      .filter((s) => s.id === anchor.id || distance(s) <= 32)
      .sort((a, b) => distance(a) - distance(b))
      .map((s) => s.id);
    trigger.current = e.currentTarget;
    select({ ids, index: 0 });
  }
  return (
    <>
      {visible.length > 0 && (
        <p className="muted">Select a shot for details.</p>
      )}
      <div className="report-court" ref={court}>
        <CourtDiagram events={visible} team={team} />
        {Array.from(spots, ([key, group]) => {
          const s = group[0];
          return (
            <button
              key={key}
              type="button"
              className="report-mark"
              style={{
                left: `clamp(22px, ${s.x! * 100}%, 100% - 22px)`,
                top: `clamp(22px, ${s.y! * 100}%, 100% - 22px)`,
              }}
              aria-label={
                group.length > 1
                  ? `${group.length} shots at this location`
                  : `${shooter(s)}, ${outcome(s)}, ${s.period || "quarter not recorded"}`
              }
              aria-haspopup="dialog"
              onClick={(e) => open(e, s)}
            />
          );
        })}
        {shot && selection && (
          <div
            ref={panel}
            className={"shot-detail " + (shot.y! > 0.5 ? "above" : "below")}
            role="dialog"
            tabIndex={-1}
            aria-label="Shot details"
            style={{
              left: `clamp(0px, calc(${shot.x! * 100}% - 8rem), max(0px, 100% - 17rem))`,
              top: `${shot.y! * 100}%`,
            }}
          >
            <button
              type="button"
              className="close-shot"
              aria-label="Close shot details"
              onClick={() => {
                select(null);
                trigger.current?.focus({ preventScroll: true });
              }}
            >
              ×
            </button>
            <div aria-live="polite">
              <strong>{shooter(shot)}</strong>
              <p>
                {outcome(shot)} · {shot.period || "Quarter not recorded"}
              </p>
              <p>
                {shot.game
                  ? `${shot.game.opponent} · ${shot.game.date}`
                  : "Game not recorded"}
              </p>
              {selection.ids.length > 1 && (
                <small>
                  {selection.index + 1} of {selection.ids.length} at or near this spot
                </small>
              )}
            </div>
            {selection.ids.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  select({
                    ...selection,
                    index: (selection.index + 1) % selection.ids.length,
                  })
                }
              >
                Next shot
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
