import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ActionDialog, DialogBack, confirmAction } from "./Dialog.tsx";
import type { Game, CoreServer } from "./server.ts";
import type { Manual, Player } from "./domain.ts";
import type { GameSeats } from "./GameAssignments.tsx";
import { managerName } from "./GameAssignments.tsx";
import { mergeGameFinish, type GameFinishInput } from "./game-finish.ts";
import { boxFigures } from "./box-score.ts";
import { teamScore } from "./BoxEntry.tsx";
import {
  add,
  breakdown,
  boxPoints,
  changeFive,
  newStint,
  openingStretch,
  setOpeningFive,
  net,
  pairSwap,
  scoreText,
  signed,
  type Stint,
  type Tracking,
  type Pair,
} from "./plus-minus.ts";
import "./plus-minus.css";

type Scope = { server: CoreServer; team: string; game: string };
const rpc = (
  { server, team, game }: Scope,
  action = "read",
  input: object = {},
) =>
  server.command<Tracking>(team, "web_plus_minus", {
    p_game_id: game,
    p_action: action,
    p_input: input,
  });
const title = (roster: Player[], id: string) => {
  const p = roster.find((x) => x.id === id);
  if (!p) return "Unavailable player";
  const first = p.name.split(" ")[0];
  const duplicate = roster.some((other) => other.id !== id && other.name.split(" ")[0] === first);
  return "#" + p.number + " " + (duplicate ? p.name : first);
};
const listing = (roster: Player[], ids: string[] | null) =>
  ids?.map((id) => title(roster, id)).join(" · ") ?? "Untracked";

// Queue the live scoreboard separately. This is never a receipt for a box-score save.
export function useLiveBox(
  scope: Scope,
  players: Player[],
  seat: number | null,
  actor: string,
) {
  const [issue, setIssue] = useState(false);
  const observed = useRef(0);
  const sample = useRef<{ serverMs: number; received: number } | null>(null);
  function observeReply(reply: { revision: number; serverMs?: number }) {
    observed.current = Math.max(observed.current, reply.revision);
    if (reply.serverMs && Number.isSafeInteger(reply.serverMs))
      sample.current = {
        serverMs: reply.serverMs,
        received: performance.now(),
      };
  }
  // Server sampled before response. Counting only time since receipt
  // deliberately underestimates tap time. Never use a device wall clock.
  function earliestTap() {
    const anchor = sample.current;
    if (!anchor || !navigator.onLine || document.hidden) return undefined;
    const elapsed = performance.now() - anchor.received;
    if (elapsed < 0 || elapsed > 3000) return undefined;
    return anchor.serverMs + Math.floor(elapsed);
  }
  type Update = {
    batch?: string;
    earliestMs?: number;
    observed?: number;
    before: Pair;
    score: Pair;
    playId?: string;
    seat: number;
  };
  const key =
    "teamstats-pm-feed:" +
    [scope.server.namespace, actor, scope.team, scope.game, seat].join(":");
  const pending = useRef<Update[]>([]);
  const paused = useRef(false);
  const sending = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    pending.current = [];
    paused.current = false;
    sending.current = false;
    setIssue(false);
    observed.current = 0;
    sample.current = null;
    if (seat === null) return;
    const current = generation.current;
    let checking = false;
    async function observe() {
      if (checking || sending.current) return;
      checking = true;
      try {
        const reply = await rpc(scope, "revision");
        if (current === generation.current) observeReply(reply);
      } catch {
        // A stale observation safely routes uncertain baskets to review.
      }
      checking = false;
    }
    void observe();
    const timer = setInterval(() => {
      if (!document.hidden) void observe();
    }, 750);
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      if (
        Array.isArray(saved) &&
        saved.length &&
        saved.every((x) => x?.seat === seat)
      ) {
        pending.current = saved;
        paused.current = true;
        setIssue(true);
      }
    } catch {
      /* The ordinary box score backup is independent. */
    }
    return () => {
      clearInterval(timer);
      generation.current++;
    };
  }, [key, seat]);
  function persist() {
    try {
      if (pending.current.length)
        sessionStorage.setItem(key, JSON.stringify(pending.current));
      else sessionStorage.removeItem(key);
    } catch {
      /* Keep the queue in memory while the recorder is open. */
    }
  }
  async function pump() {
    if (sending.current || paused.current) return;
    const current = generation.current;
    const epoch = scope.server.epoch;
    sending.current = true;
    try {
      while (pending.current.length && scope.server.epoch === epoch) {
        // Freeze membership before dispatch so retry cannot absorb later taps.
        const first = pending.current[0];
        const batch = first.batch ?? crypto.randomUUID();
        const updates = [];
        for (const play of pending.current) {
          if (updates.length === 32 || play.batch !== first.batch) break;
          updates.push(play);
        }
        for (const play of updates) play.batch = batch;
        persist();
        const reply = await scope.server.command<{
          revision: number;
          serverMs?: number;
        }>(scope.team, "web_score_batch", {
          p_game_id: scope.game,
          p_batch: batch,
          p_updates: updates,
        });
        if (current !== generation.current) return;
        observeReply(reply);
        pending.current.splice(0, updates.length);
        persist();
      }
      setIssue(pending.current.length > 0);
    } catch {
      if (current === generation.current) {
        paused.current = true;
        setIssue(true);
      }
    } finally {
      if (current === generation.current) sending.current = false;
    }
  }
  return {
    issue,
    retry: () => {
      pending.current = pending.current.map((item) =>
        item.batch
          ? item
          : {
              ...item,
              delayed: true,
            },
      );
      paused.current = false;
      void pump();
    },
    update: (prev: Manual, next: Manual, playId?: string) => {
      if (seat === null) return;
      const before = boxPoints(prev, players, teamScore),
        score = boxPoints(next, players, teamScore);
      if (
        !before ||
        !score ||
        (!playId && scoreText(before) === scoreText(score))
      )
        return;
      pending.current.push({
        observed: observed.current,
        earliestMs: earliestTap(),
        seat,
        before,
        score,
        playId,
      });
      persist();
      void pump();
    },
  };
}

function useTracking(scope: Scope, live: boolean, report = false) {
  const [data, setData] = useState<Tracking | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const request = useRef(0),
    saving = useRef(false),
    reading = useRef(false);
  async function read(manual = false) {
    if (saving.current || (reading.current && !manual)) return;
    reading.current = true;
    const n = ++request.current;
    try {
      const result = await rpc(scope);
      if (request.current === n) {
        setData(result);
        setError((old) => (manual || old.startsWith("Could not check") ? "" : old));
      }
    } catch {
      if (n === request.current)
        setError(old => old || "Could not check the live score. Refresh before continuing.");
    } finally {
      reading.current = false;
    }
  }
  useEffect(() => {
    void read();
    const timer =
      live || report
        ? setInterval(
            () => {
              if (!document.hidden) void read();
            },
            live ? 1400 : 15000,
          )
        : undefined;
    return () => {
      clearInterval(timer);
      request.current++;
      reading.current = false;
    };
  }, [scope.game, scope.team, scope.server, live, report]);
  async function save(action: string, input: object) {
    if (!data || saving.current || error) return false;
    const n = ++request.current;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await rpc(scope, action, {
        revision: data.revision,
        ...input,
      });
      if (n !== request.current) return false;
      setData(result);
      return true;
    } catch {
      // A lost response can still mean the server accepted the exact lineup change.
      if (
        action === "save" &&
        "runs" in input &&
        "finish" in input &&
        n === request.current
      ) {
        const confirmed = await rpc(scope).catch(() => null);
        if (
          n === request.current &&
          confirmed &&
          confirmed.holder === data.holder &&
          confirmed.revision === data.revision + 1 &&
          confirmed.finished === input.finish &&
          JSON.stringify(confirmed.runs) === JSON.stringify(input.runs)
        ) {
          setData(confirmed);
          return true;
        }
      }
      if (n === request.current)
        setError(
          "Change unconfirmed. Refresh and check the lineup and score before trying again.",
        );
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return {
    data,
    busy,
    error,
    save,
    refresh: () => void read(true),
  };
}

export function PlusMinusShortcut(
  props: Scope & { actor: string; open: () => void },
) {
  const { data, error, refresh } = useTracking(props, false);
  if (error)
    return <button onClick={refresh}>Check plus/minus assignment</button>;
  if (!data || data.finished || data.holder !== props.actor || !data.eligible)
    return null;
  return (
    <button onClick={props.open}>
      {data.runs.length ? "Resume" : "Open"} plus/minus
    </button>
  );
}

type Props = Scope & {
  actor: string;
  players: Player[];
  seats: GameSeats;
  match: Game;
  initiallyOpen?: boolean;
  onActive: (active: boolean) => void;
};
export function PlusMinusStation(props: Props) {
  const { actor, players, seats, match, onActive } = props;
  const [open, setOpen] = useState(props.initiallyOpen ?? false),
    [manager, setManager] = useState("");
  const { data, busy, error, refresh, save } = useTracking(props, open);
  const [pending, setPending] = useState(false);
  const mine = data?.holder === actor && data.eligible;
  useEffect(() => {
    if (data) {
      setManager(data.holder ?? "");
      if (data.holder !== actor) setOpen(false);
    }
  }, [data?.holder]);
  useEffect(() => {
    onActive(!!(open && mine && !data?.finished));
    return () => onActive(false);
  }, [open, mine, data?.finished, onActive]);
  const assign = async (user: string | null) => {
    if (await save("assign", { user })) setOpen(user === actor);
  };
  if (!data && !error) return null;
  return (
    <fieldset className="pm" disabled={busy}>
      <legend>Plus/minus · Optional</legend>
      {error && !(open && mine && !data?.finished) && (
        <p role="alert">
          {error} <button onClick={refresh}>Refresh lineup</button>
        </p>
      )}
      {data &&
        (data.finished ? (
          <>
            <p>Plus/minus finished</p>
            {mine && data.runs.length > 0 && (
              <details>
                <summary>View plus/minus report</summary>
                <Report data={data} roster={players} />
              </details>
            )}
          </>
        ) : (
          <>
            <div className="actions">
              <span>
                {managerName(data.label, data.holder, seats.candidates)}
                {mine ? " (you)" : ""}
              </span>
              {mine ? (
                <button
                  onClick={async () => {
                    if (
                      open &&
                      pending &&
                      !(await confirmAction(
                        data.runs.at(-1)?.five
                          ? "Leave with a pending substitution?"
                          : "Discard lineup picks?",
                        data.runs.at(-1)?.five
                          ? "Leaving discards your picks. The current five will keep tracking."
                          : data.runs.length
                            ? "Your changes will be lost. Tracking stays paused."
                            : "Your starting five has not been saved.",
                        "Discard picks and leave",
                      ))
                    )
                      return;
                    setOpen(!open);
                  }}
                >
                  {open
                    ? "Close plus/minus"
                    : data.runs.length
                      ? "Resume plus/minus"
                      : "Open plus/minus"}
                </button>
              ) : (
                !data.holder &&
                data.eligible && (
                  <button
                    aria-label="Take this assignment: Plus/minus"
                    onClick={() => void assign(actor)}
                  >
                    Take this assignment
                  </button>
                )
              )}
              {!open && <button onClick={refresh}>Check assignment</button>}
            </div>
            {seats.owner && !open && (
              <details>
                <summary>Change plus/minus manager</summary>
                <select
                  aria-label="Plus/minus manager"
                  value={manager}
                  onChange={(e) => setManager(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {seats.candidates
                    .filter(
                      (c) =>
                        c.box &&
                        (c.id === actor ||
                          ![seats.box.user_id, seats.chart.user_id].includes(
                            c.id,
                          )),
                    )
                    .map((c) => (
                      <option value={c.id} key={c.id}>
                        {managerName(c.label, c.id, seats.candidates)}
                      </option>
                    ))}
                </select>
                <button
                  disabled={manager === (data.holder ?? "")}
                  onClick={() => void assign(manager || null)}
                >
                  Save plus/minus assignment
                </button>
              </details>
            )}
            {mine && open && (
              <Recorder
                onPending={setPending}
                players={players}
                data={data}
                match={match.opponent}
                busy={busy}
                error={error}
                refresh={refresh}
                save={save}
              />
            )}
          </>
        ))}
    </fieldset>
  );
}
export function PlusMinusReport(props: Scope & { input: GameFinishInput }) {
  const { data, error, refresh } = useTracking(props, false, true);
  if (error)
    return (
      <p role="alert">
        Could not load plus/minus. <button onClick={refresh}>Try again</button>
      </p>
    );
  if (!data?.finished || !data.runs.length) return null;
  const { totals, opponent } = mergeGameFinish(props.input);
  const them = opponent && boxFigures([opponent]).PTS;
  return (
    <Report
      data={data}
      roster={props.input.players}
      official={
        totals.PTS != null && them != null ? [totals.PTS, them] : undefined
      }
    />
  );
}
function Report({
  data,
  roster,
  official,
}: {
  data: Tracking;
  roster: Player[];
  official?: Pair;
}) {
  const result = breakdown(data.plays, data.runs, data.moves);
  return (
    <section className="pm pm-report" aria-label="Plus/minus report">
      <h3>Plus/minus</h3>
      {"lateScore" in data && data.lateScore === true && (
        <p role="alert">
          A score arrived after signoff. Check the locked stints against the box
          score.
        </p>
      )}
      <p>
        {result.partial ? "Partial coverage · " : ""}Tracked points{" "}
        {scoreText(result.tracked)}
        {result.partial ? " · Untracked " + scoreText(result.missing) : ""}
      </p>
      {scoreText(data.score) !== scoreText(result.adjusted) && (
        <p>
          Adjusted for plus/minus · {scoreText(result.adjusted)} · Box feed{" "}
          {scoreText(data.score)}
        </p>
      )}
      {official && scoreText(official) !== scoreText(result.adjusted) && (
        <p role="status">
          Report score {scoreText(official)} differs from plus/minus. Review the
          recorded stints.
        </p>
      )}
      <div className="pm-columns">
        <section>
          <h4>Lineups · Best first</h4>
          {result.groups.map((g) => (
            <details key={g.five.join()}>
              <summary>
                {listing(roster, g.five)}{" "}
                <strong>{signed(net(g.score))}</strong> · {g.indexes.length}{" "}
                stint{g.indexes.length === 1 ? "" : "s"}
              </summary>
              {g.indexes.map((i) => (
                <p key={i}>
                  Stint {i + 1} · {scoreText(result.lines[i].score)} ·{" "}
                  {signed(net(result.lines[i].score))}
                </p>
              ))}
            </details>
          ))}
        </section>
        <section>
          <h4>Player +/−</h4>
          {result.players.map(([id, points]) => (
            <div className="pm-row" key={id}>
              <span>{title(roster, id)}</span>
              <span>{scoreText(points)}</span>
              <strong>{signed(net(points))}</strong>
            </div>
          ))}
        </section>
      </div>
    </section>
  );
}

type RecorderProps = {
  onPending: (value: boolean) => void;
  players: Player[];
  data: Tracking;
  match: string;
  busy: boolean;
  error: string;
  refresh: () => void;
  save: (action: string, input: object) => Promise<boolean>;
};
const toggle = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
function OpeningReview({
  opening,
  players,
  apply,
  disabled,
}: {
  disabled: boolean;
  opening: NonNullable<ReturnType<typeof openingStretch>>;
  players: Player[];
  apply: (assigned: boolean) => void;
}) {
  const [review, setReview] = useState<typeof opening | null>(null);
  const [kept, setKept] = useState("");
  const key = JSON.stringify(opening);
  const { assigned, score } = opening;
  // Identical stints can also come from a manual split. Only offer Undo for a known assignment.
  const [assignedHere, setAssignedHere] = useState("");
  const identity = JSON.stringify([opening.end, opening.five]);
  const label = assigned
    ? assignedHere === identity
      ? "Undo assignment"
      : "Mark opening untracked"
    : "Review first five";
  if (disabled) return null;
  const stale = review && JSON.stringify(review) !== key;
  const keep = () => {
    setKept(key);
    setReview(null);
  };
  return (
    <aside className="pm-opening pm-tools" aria-label="Opening score">
      <div>
        <b>
          Opening {scoreText(score)} ·{" "}
          {assigned
            ? "Assigned to first five"
            : kept === key
              ? "Kept untracked"
              : "Untracked"}
        </b>
        <small>
          {assigned
            ? signed(net(score)) + " each · Score unchanged"
            : kept === key
              ? "Excluded from plus/minus"
              : "Were the same five on court from tipoff until tracking began?"}
        </small>
      </div>
      <button
        className={assigned || kept === key ? "" : "primary"}
        onClick={() => setReview(opening)}
      >
        {label}
      </button>
      {!assigned && kept !== key && (
        <button onClick={keep}>Keep untracked</button>
      )}
      {review && (
        <ActionDialog
          title={
            assigned
              ? "Unassign " + scoreText(score) + "?"
              : "Assign " + scoreText(score) + " to the first five?"
          }
          onClose={() => setReview(null)}
          body={
            stale ? (
              <p role="alert">
                The opening changed. Cancel and review it again.
              </p>
            ) : (
              <>
                <p>
                  {assigned
                    ? "The opening stretch will be excluded from plus/minus."
                    : "Only assign if these five played from tipoff until tracking began. If anyone subbed before tracking began or you’re unsure, keep it untracked. Later subs don’t affect this choice."}
                </p>
                <b>{listing(players, opening.five)}</b>
                <p>
                  {signed(net(score) * (assigned ? -1 : 1))} to each player and
                  the lineup. The game score stays the same.
                </p>
              </>
            )
          }
        >
          <div className="actions">
            <DialogBack>Cancel</DialogBack>
            {!stale && !assigned && (
              <button onClick={keep}>Keep untracked</button>
            )}
            {!stale && (
              <button
                className="primary"
                onClick={() => {
                  setReview(null);
                  setKept("");
                  setAssignedHere(assigned ? "" : identity);
                  apply(!assigned);
                }}
              >
                {assigned ? label : "Assign opening score"}
              </button>
            )}
          </div>
        </ActionDialog>
      )}
    </aside>
  );
}

function Recorder({
  onPending,
  players,
  data,
  match,
  busy,
  error,
  refresh,
  save,
}: RecorderProps) {
  const root = useRef<HTMLElement>(null);
  const recovery = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (error) recovery.current?.focus();
  }, [error]);
  const [starters, setStarters] = useState<string[] | null>(null);
  const [out, setOut] = useState<string[]>([]),
    [incoming, setIn] = useState<string[]>([]);
  const [note, setNote] = useState(""),
    [editing, setEditing] = useState(false);
  const [undo, setUndo] = useState<{ previous: Stint[]; saved: string } | null>(
    null,
  );
  const { runs, plays } = data;
  const delayed = data.pending[0];
  const legacy = runs.some((r) => r.adjust.some(Boolean));
  const previous =
    runs
      .slice()
      .reverse()
      .find((run) => run.five)?.five ?? [];
  const five = runs.at(-1)?.five ?? starters ?? previous,
    live = !!runs.at(-1)?.five;
  useEffect(() => {
    // Tapping Confirm near the bottom can scroll the top lineup row under the masthead.
    // Re-anchor on a new stint, never on a score update or a pending pick.
    root.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [runs.length]);
  const lineupChanged =
    !live &&
    starters !== null &&
    (five.length !== previous.length ||
      five.some((id) => !previous.includes(id)));
  const pending = lineupChanged || !!(out.length || incoming.length);
  // A new confirmed lineup invalidates picks made against the previous five.
  // A basket alone must leave pending picks intact.
  const lineupKey = JSON.stringify(runs.at(-1)?.five ?? null);
  useEffect(() => {
    setOut([]);
    setIn([]);
    setStarters(null);
  }, [lineupKey]);
  const missing = out.length - incoming.length;
  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);
  const result = breakdown(plays, runs, data.moves),
    line = result.lines.at(-1);
  const opening = openingStretch(result.lines);
  const next = changeFive(five, out, incoming);
  const combined = opening?.assigned && runs.length === 2;
  const current =
    combined && line
      ? add(opening.score, line.score)
      : live
        ? line?.score
        : null;
  const clear = () => {
    setOut([]);
    setIn([]);
    setNote("");
  };
  async function commit(updated: Stint[], message: string, finish = false) {
    setNote("");
    if (await save("save", { runs: updated, finish })) {
      setUndo(
        legacy ? null : { previous: runs, saved: JSON.stringify(updated) },
      );
      clear();
      setStarters(null);
      setEditing(false);
      setNote(message);
      return true;
    }
    return false;
  }
  const begin = () =>
    commit(
      [
        ...(!runs.length && plays.length ? [newStint(0, null)] : runs),
        newStint(plays.length, five),
      ],
      "Five saved",
    );
  const finish = async () => {
    if (
      await confirmAction(
        "Finish plus/minus?",
        `Score ${scoreText(result.adjusted)} · ${live ? listing(players, five) : "Paused · Untracked"}. Confirm the box recorder has sent every play. This locks the stints for the report. Box score and shot chart finish separately.`,
        "Finish plus/minus",
      )
    )
      await commit(runs, "", true);
  };
  function select(id: string) {
    setNote("");
    if (!live) {
      if (five.includes(id) || five.length < 5) setStarters(toggle(five, id));
      else setNote("Choose a starter to remove first.");
      return;
    }
    if (five.includes(id)) setOut(toggle(out, id));
    else if (incoming.length < 5 || incoming.includes(id))
      setIn(toggle(incoming, id));
  }
  const drag = useRef<{
    id: string;
    x: number;
    y: number;
    moving: boolean;
  } | null>(null);
  const [over, setOver] = useState("");
  const [ghost, setGhost] = useState<{
    x: number;
    y: number;
    name: string;
  } | null>(null);
  function pointer(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (!live || !e.isPrimary || e.button !== 0) return;
    drag.current = { id, x: e.clientX, y: e.clientY, moving: false };
    if (five.length === 5) e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent<HTMLButtonElement>, drop = false) {
    const d = drag.current;
    if (!e.isPrimary || !d || five.length !== 5) return;
    if (!d.moving && Math.hypot(d.x - e.clientX, d.y - e.clientY) < 9) return;
    d.moving = true;
    const target =
      document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-pm]")?.dataset.pm ?? "";
    setOver(drop ? "" : target);
    setGhost(
      drop ? null : { x: e.clientX, y: e.clientY, name: title(players, d.id) },
    );
    if (!drop) return;
    if (!target || five.includes(d.id) === five.includes(target)) {
      setNote("Drop on a player on the other side. No changes made.");
      return;
    }
    const [from, to] = five.includes(d.id) ? [d.id, target] : [target, d.id];
    if (!live) {
      setStarters(five.map((x) => (x === from ? to : x)));
      setNote("");
      return;
    }
    const pair = pairSwap(out, incoming, from, to);
    if (!pair) {
      setNote(
        "That swap conflicts with the pending five. Clear to start again.",
      );
      return;
    }
    setOut(pair.out);
    setIn(pair.incoming);
    setNote("");
  }
  function card(id: string) {
    const court = five.includes(id),
      selected = court ? out.includes(id) : incoming.includes(id);
    const points = result.players.find(([key]) => key === id)?.[1];
    return (
      <button
        type="button"
        key={id}
        data-pm={id}
        data-over={over === id}
        aria-pressed={live ? selected : court}
        onPointerDown={(e) => pointer(e, id)}
        onPointerMove={(e) => {
          if (e.buttons) move(e);
        }}
        onPointerUp={(e) => move(e, true)}
        onPointerCancel={() => {
          drag.current = null;
          setOver("");
          setGhost(null);
        }}
        onClick={(e) => {
          if (!e.detail || !drag.current?.moving) select(id);
          drag.current = null;
        }}
      >
        <b>{title(players, id)}</b>
        <span>
          {!live && court
            ? "✓"
            : !live && !runs.length
              ? ""
              : selected
                ? court
                  ? "✓ OUT"
                  : "✓ IN"
                : points
                  ? signed(net(points))
                  : "—"}
        </span>
      </button>
    );
  }
  return (
    <section ref={root} aria-label="Plus/minus recorder">
      <header className="pm-bar">
        <div>
          <small>
            Plus/minus · {live ? "Live" : runs.length ? "Paused" : "Setup"}
          </small>
          <h3>vs. {match}</h3>
        </div>
        <div>
          <strong>
            {scoreText(runs.length ? result.adjusted : data.score)}
          </strong>
          <small>
            Us – Opp ·{" "}
            {scoreText(result.adjusted) !== scoreText(data.score) && runs.length
              ? "Adjusted"
              : "Auto from box"}
          </small>
        </div>
        <div>
          <strong>{current ? signed(net(current)) : "—"}</strong>
          <small>
            {current
              ? (combined ? "Current five · " : "This stint · ") +
                scoreText(current)
              : "Choose five"}
          </small>
        </div>
      </header>
      {error && <div className="pm-recovery" role="alert">
        <span>{error}</span>
        <button ref={recovery} type="button" onClick={refresh}>Refresh lineup</button>
      </div>}
      <fieldset className="pm-controls" disabled={!!error}>
      {opening && (
        <OpeningReview
          disabled={
            editing ||
            legacy ||
            pending ||
            !!data.flags.length ||
            delayed !== undefined
          }
          opening={opening}
          players={players}
          apply={async (assigned) => {
            if (
              await save("save", {
                runs: setOpeningFive(runs, assigned),
                finish: false,
              })
            ) {
              setUndo(null);
              setNote(
                assigned
                  ? "Opening stretch assigned. Score unchanged."
                  : "Opening stretch untracked.",
              );
            }
          }}
        />
      )}
      {runs.length > 0 && !editing && (
        <ScorePanel
          data={data}
          players={players}
          save={async (action, input) => {
            const ok = await save(action, input);
            if (ok) {
              setUndo(null);
              setNote("");
            }
            return ok;
          }}
        />
      )}
      {legacy && (
        <p role="alert">
          Earlier manual adjustments need review.{" "}
          <button
            onClick={async () => {
              if (
                await confirmAction(
                  "Use box score points?",
                  "Remove earlier manual point adjustments for this game. Keep your lineups and check the scoring record.",
                  "Use box score",
                )
              )
                await commit(
                  runs.map((run) => ({ ...run, adjust: [0, 0] })),
                  "Box score restored",
                );
            }}
          >
            Review manual points
          </button>
        </p>
      )}
      {runs.length > 0 && (
        <>
          <div className="pm-tools">
            <b>
              Stint {runs.length} · {live ? "Now" : "Untracked"}
            </b>
            <button disabled={pending} onClick={() => setEditing(!editing)}>
              {editing ? "Close review" : "Review & correct"}
            </button>
            {live && (
              <button
                disabled={editing || !!(out.length || incoming.length)}
                onClick={async () => {
                  if (
                    await confirmAction(
                      "Pause tracking?",
                      "New points will be untracked until you resume. You can leave the recorder without pausing.",
                      "Pause tracking",
                    )
                  )
                    await commit(
                      [...runs, newStint(plays.length, null)],
                      "Paused. Check the five before resuming.",
                    );
                }}
              >
                Pause
              </button>
            )}
            <button
              disabled={
                legacy ||
                data.flags.length > 0 ||
                delayed !== undefined ||
                editing ||
                pending
              }
              onClick={() => void finish()}
            >
              Finish
            </button>
          </div>
          <div className="pm-tools">
            <span>
              {error
                ? "Check lineup before continuing"
                : busy
                ? "Saving…"
                : lineupChanged
                  ? "Unsaved lineup · Resume to start tracking"
                  : pending
                    ? "Pending substitution · Current five still tracking"
                    : "Saved to team"}{" "}
              · Box {scoreText(data.score)} · Player +/− for game
            </span>
            <button
              disabled={
                !undo?.previous.length ||
                undo.saved !== JSON.stringify(runs) ||
                editing ||
                pending
              }
              onClick={() => {
                if (undo)
                  void commit(undo.previous, "Change undone").then(saved => {
                    if (saved) setUndo(null);
                  });
              }}
            >
              Undo
            </button>
          </div>
        </>
      )}
      <div role="status">{error ? "" : note}</div>
      {editing ? (
        <Correct data={data} players={players} commit={commit} />
      ) : (
        <>
          {!live ? (
            <>
              <p role="status">
                {runs.length
                  ? "Confirm who’s on court"
                  : "Choose five starters"}{" "}
                · {five.length}/5.{" "}
                {runs.length
                  ? "New points are untracked until you resume."
                  : data.score.some(Boolean)
                    ? "Start now. Review the opening " +
                      scoreText(data.score) +
                      " next."
                    : ""}
              </p>
              <div className="pm-starters">
                {[...players]
                  .sort((a, b) => Number(a.number) - Number(b.number))
                  .map((p) => card(p.id))}
              </div>
            </>
          ) : (
            <>
              <div className="pm-columns pm-roster">
                <div>
                  <h3>On court</h3>
                  {five.map(card)}
                </div>
                <div>
                  <h3>Bench</h3>
                  <div className="pm-bench">
                    {players
                      .filter((p) => !five.includes(p.id))
                      .map((p) => card(p.id))}
                  </div>
                </div>
              </div>
            </>
          )}
          {ghost && (
            <span className="pm-ghost" style={{ left: ghost.x, top: ghost.y }}>
              {ghost.name}
            </span>
          )}
          <div className="pm-tools pm-confirm">
            <div>
              {!live && <span className="entry-five">{listing(players, five)}</span>}
              {out.length || incoming.length ? (
                <b>
                  Out {listing(players, out) || "—"} / In{" "}
                  {listing(players, incoming) || "—"}
                  <span role="status">
                    {missing
                      ? ` · Choose ${Math.abs(missing)} more from the ${missing > 0 ? "bench" : "court"}`
                      : next
                        ? " · Next five " + listing(players, next)
                        : ""}
                  </span>
                </b>
              ) : null}
              <small role="status" aria-atomic="true">
                {!live
                  ? "Tap a player again to remove them."
                  : !next
                    ? "Tap or drag to swap. Points stay with the current five until confirmed."
                    : error
                      ? "Refresh lineup to verify the current five and score."
                      : `If confirmed now: ${plays.length ? "after play " + plays.length : "before play 1"} · ${scoreText(data.score)}. Earlier switch? Review & correct after saving.`}
              </small>
            </div>
            <button
              onClick={() => {
                clear();
                setStarters(runs.length ? null : []);
              }}
            >
              {live
                ? "Clear picks"
                : runs.length
                  ? "Restore previous five"
                  : "Clear five"}
            </button>
            {live ? (
              <button
                className="primary"
                disabled={!next}
                onClick={() =>
                  next &&
                  void commit(
                    [...runs, newStint(plays.length, next)],
                    "Substitution saved",
                  )
                }
              >
                Confirm {out.length > 1 ? out.length + " subs" : "sub"}
              </button>
            ) : (
              <button
                className="primary"
                disabled={five.length !== 5}
                onClick={() => void begin()}
              >
                {runs.length ? "Resume tracking" : "Start tracking"}
              </button>
            )}
          </div>
        </>
      )}
      </fieldset>
    </section>
  );
}

// Edit a snapshot so a score arriving during review cannot be silently overwritten.
function Correct({
  data,
  players,
  commit,
}: {
  data: Tracking;
  players: Player[];
  commit: (runs: Stint[], note: string) => Promise<boolean>;
}) {
  const [snapshot, setSnapshot] = useState(data);
  const [index, setIndex] = useState(0);
  const lines = breakdown(snapshot.plays, snapshot.runs, snapshot.moves).lines;
  const [chosen, setChosen] = useState(lines[0].five);
  const [at, setAt] = useState(lines[0].at);
  function pick(i: number, d = snapshot) {
    const line = breakdown(d.plays, d.runs, d.moves).lines[i];
    setSnapshot(d);
    setIndex(i);
    setChosen(line.five);

    setAt(line.at);
  }
  const run = snapshot.runs[index];
  const limit = snapshot.runs[index + 1]?.at ?? snapshot.plays.length;
  const split = at > run.at;
  const stale = data.revision !== snapshot.revision;
  function apply() {
    const edited: Stint = {
      at,
      five: chosen,
      adjust: [0, 0],
    };
    const list = [...snapshot.runs];
    list.splice(index + (split ? 1 : 0), split ? 0 : 1, edited);
    void commit(list, "Correction saved for plus/minus only");
  }
  return (
    <fieldset>
      <legend>Correct a lineup</legend>
      <label>
        Stint
        <select value={index} onChange={(e) => pick(Number(e.target.value))}>
          {lines.map((l, i) => (
            <option key={i} value={i}>
              {i + 1} · {scoreText(l.score)} · {listing(players, l.five)}
            </option>
          ))}
        </select>
      </label>
      {limit > run.at && (
        <label>
          Apply change from
          <select
            value={at}
            onChange={(e) => {
              const start = Number(e.target.value);
              setAt(start);
            }}
          >
            <option value={run.at}>Start of stint</option>
            {snapshot.plays.slice(run.at, limit).map((s, i) => (
              <option key={i} value={run.at + i + 1}>
                After play {run.at + i + 1} · Play points (us – opponent){" "}
                {scoreText(s)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={!chosen}
          onChange={(e) => setChosen(e.target.checked ? null : [])}
        />{" "}
        Untracked gap
      </label>
      {chosen && (
        <p role="status">
          {chosen.length}/5 selected
          {chosen.length < 5
            ? " · Choose " + (5 - chosen.length) + " more"
            : chosen.length > 5
              ? " · Remove " + (chosen.length - 5)
              : ""}
        </p>
      )}
      {chosen && (
        <div className="pm-bench">
          {players.map((p) => (
            <button
              key={p.id}
              aria-pressed={chosen.includes(p.id)}
              onClick={() => setChosen(toggle(chosen, p.id))}
            >
              {title(players, p.id)}
            </button>
          ))}
        </div>
      )}
      {stale && (
        <p role="alert">
          Score or lineup changed.{" "}
          <button
            onClick={() => pick(Math.min(index, data.runs.length - 1), data)}
          >
            Reload review
          </button>
        </p>
      )}
      <button
        disabled={stale || !!(chosen && chosen.length !== 5)}
        onClick={apply}
      >
        Save correction
      </button>
    </fieldset>
  );
}

function ScorePanel({
  data,
  players,
  save,
}: Pick<RecorderProps, "data" | "players" | "save">) {
  const { plays, runs, moves, flags, history, pending, revision } = data;
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<{
    revision: number;
    run: number;
    play?: number;
    flag?: string;
    side: number;
    pts: number;
  } | null>(null);
  const [review, setReview] = useState<string | null>(null);
  const issue = flags.find((f) => f.id === review);
  const latest = useRef(revision);
  useEffect(() => {
    latest.current = revision;
  }, [revision]);
  const { lines } = breakdown(plays, runs, moves);
  const team = (side: number) => (side ? "Opponent" : "Us");
  const people = (run: number) => listing(players, runs[run].five);
  let total: Pair = [0, 0];
  const rows = plays.map(([a, b], play) => {
    const before = scoreText(total);
    total = [total[0] + a, total[1] + b];
    const run =
      moves[play]?.run ??
      runs.reduce((index, r, i) => (r.at <= play ? i : index), 0);
    const name =
      "Play " +
      (play + 1) +
      " · " +
      ([a ? "Us " + signed(a) : "", b ? "Opponent " + signed(b) : ""]
        .filter(Boolean)
        .join(" · ") || "Undone") +
      " · Stint " +
      (run + 1);
    return {
      play,
      run,
      name,
      context: before + " → " + scoreText(total),
      matched: !!moves[play]?.flag,
      active: !!(a || b),
    };
  });
  const matches = issue
    ? rows.filter(
        (r) =>
          !r.matched &&
          plays[r.play][issue.side] === issue.pts &&
          !plays[r.play][1 - issue.side],
      )
    : [];
  const choose = (play: number, flag?: typeof issue) => {
    setNote("");
    setDraft({
      revision,
      play,
      run: flag?.run ?? rows[play].run,
      flag: flag?.id,
      side: 0,
      pts: 2,
    });
  };
  async function commit(input: object, message: string) {
    if (latest.current !== revision) {
      setNote("Score or lineup changed. Check the play again.");
      return;
    }
    if (await save("review", input)) {
      setDraft(null);
      setReview(null);
      setNote(message);
    }
  }
  const selected = draft?.play === undefined ? undefined : rows[draft.play];
  function impact(from: number, to: number, play: number) {
    if (from === to) return "Same stint · No change";
    const line = (i: number, diff: number) =>
      "Stint " +
      (i + 1) +
      " " +
      signed(net(lines[i].score)) +
      " → " +
      signed(net(lines[i].score) + diff);
    return line(from, -net(plays[play])) + " · " + line(to, net(plays[play]));
  }
  const unchanged = "Score stays " + scoreText(data.score) + ".";
  return (
    <section className="pm-review">
      <div role="status">{note}</div>
      {!draft && (
        <>
          <button
            onClick={() => {
              setNote("");
              setDraft({ run: runs.length - 1, revision, side: 0, pts: 2 });
            }}
          >
            Flag missing basket
          </button>
          {flags.map((f) => (
            <div key={f.id} className="pm-tools">
              <b>
                Check {team(f.side)} +{f.pts} · Stint {f.run + 1}
                <small>No extra points added. Keep tracking.</small>
              </b>
              <button onClick={() => setReview(f.id)}>Review flag</button>
            </div>
          ))}
          {issue && (
            <fieldset>
              <legend>Check the scoring play</legend>
              <p>
                Flagged at {scoreText(issue.when)} · {team(issue.side)} +
                {issue.pts} · Stint {issue.run + 1}
              </p>
              <small>{people(issue.run)}</small>
              <p>
                {matches.length
                  ? "Confirm the exact play with the scorer."
                  : "No matching play yet. Ask the box score manager to check."}
              </p>
              {matches.map((r) => (
                <button key={r.play} onClick={() => choose(r.play, issue)}>
                  {r.name}
                  <small>
                    {pending.includes(r.play) ? "Delayed entry · " : ""}
                    {r.context}
                  </small>
                </button>
              ))}
              <button
                onClick={async () => {
                  if (
                    await confirmAction(
                      "Dismiss this flag?",
                      "Use this only if no basket is missing. " + unchanged,
                      "Dismiss flag",
                    )
                  )
                    void commit(
                      { op: "dismiss", flag: issue.id },
                      "Flag dismissed",
                    );
                }}
              >
                Dismiss mistaken flag
              </button>
              <button onClick={() => setReview(null)}>Keep tracking</button>
            </fieldset>
          )}
          {pending.map(
            (i) =>
              rows[i] && (
                <div className="pm-tools" key={i}>
                  <b>
                    Check lineup · {rows[i].name}
                    <small>{rows[i].context}</small>
                  </b>
                  <button onClick={() => choose(i)}>Choose lineup</button>
                </div>
              ),
          )}
        </>
      )}
      {draft &&
        (draft.revision !== revision ? (
          <div role="alert">
            Score or lineup changed. Check again.{" "}
            <button onClick={() => setDraft(null)}>Review again</button>
          </div>
        ) : (
          <fieldset>
            <legend>{selected?.name ?? "Flag a missing basket"}</legend>
            {selected ? (
              <p>
                {selected.context} · {unchanged}
              </p>
            ) : (
              <>
                <p>
                  Check with the box score manager. Only their entry adds
                  points.
                </p>
                <label>
                  Team
                  <select
                    value={draft.side}
                    onChange={(e) =>
                      setDraft({ ...draft, side: Number(e.target.value) })
                    }
                  >
                    <option value={0}>Us</option>
                    <option value={1}>Opponent</option>
                  </select>
                </label>
                <label>
                  Points
                  <select
                    value={draft.pts}
                    onChange={(e) =>
                      setDraft({ ...draft, pts: Number(e.target.value) })
                    }
                  >
                    {[2, 3, 1].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label>
              Who was on court?
              <select
                value={draft.run}
                onChange={(e) =>
                  setDraft({ ...draft, run: Number(e.target.value) })
                }
              >
                {runs.map((_, i) => (
                  <option key={i} value={i}>
                    Stint {i + 1}
                    {i === runs.length - 1 ? " · Now" : ""}
                  </option>
                ))}
              </select>
            </label>
            <small>{people(draft.run)}</small>
            {selected && (
              <p aria-live="polite">
                {impact(selected.run, draft.run, selected.play)}
              </p>
            )}
            <button
              onClick={() =>
                selected
                  ? void commit(
                      {
                        op: "move",
                        play: selected.play,
                        run: draft.run,
                        flag: draft.flag,
                      },
                      "Lineup confirmed. Score unchanged.",
                    )
                  : void commit(
                      {
                        op: "flag",
                        side: draft.side,
                        pts: draft.pts,
                        run: draft.run,
                      },
                      "Flag recorded. Keep making substitutions.",
                    )
              }
            >
              {selected ? "Confirm lineup" : "Flag for review"}
            </button>
            <button onClick={() => setDraft(null)}>Cancel</button>
          </fieldset>
        ))}
      <details>
        <summary>Scoring record · Box {scoreText(data.score)}</summary>
        {rows
          .filter((r) => r.active || r.matched)
          .reverse()
          .map((r) => (
            <div key={r.play} className="pm-tools">
              <span>
                {r.name}
                {r.matched ? " · Matched" : ""}
                <small>{r.context}</small>
              </span>
              {r.matched ? (
                <button
                  onClick={async () => {
                    if (
                      await confirmAction(
                        "Reverse match?",
                        r.name +
                          ". Reopen the flag and check which five should get credit. " +
                          unchanged,
                        "Reopen flag",
                      )
                    )
                      void commit(
                        { op: "reopen", play: r.play },
                        "Match reopened. Verify the correct play.",
                      );
                  }}
                >
                  Reverse match
                </button>
              ) : (
                r.active && (
                  <button onClick={() => choose(r.play)}>Move play</button>
                )
              )}
            </div>
          ))}
        {history.length > 0 && (
          <>
            <h3>Review history</h3>
            {history.map((h, i) => (
              <p key={i}>{h}</p>
            ))}
          </>
        )}
      </details>
    </section>
  );
}
