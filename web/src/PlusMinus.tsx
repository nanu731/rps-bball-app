import { useEffect, useRef, useState, type PointerEvent } from "react";
import { confirmAction } from "./Dialog.tsx";
import type { Game, CoreServer } from "./server.ts";
import type { Manual, Player } from "./domain.ts";
import type { GameSeats } from "./GameAssignments.tsx";
import { managerName } from "./GameAssignments.tsx";
import { mergeGameFinish, type GameFinishInput } from "./game-finish.ts";
import { boxFigures } from "./box-score.ts";
import { teamScore } from "./BoxEntry.tsx";
import {
  breakdown,
  boxPoints,
  changeFive,
  newStint,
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
const label = (p: Player) => "#" + p.number + " " + p.name.split(" ")[0];
const title = (roster: Player[], id: string) => {
  const p = roster.find((x) => x.id === id);
  return p ? label(p) : "Unavailable player";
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
  async function read() {
    if (saving.current || reading.current) return;
    reading.current = true;
    const n = ++request.current;
    try {
      const result = await rpc(scope);
      if (request.current === n) {
        setData(result);
        setError((old) => (old.startsWith("Could not check") ? "" : old));
      }
    } catch {
      if (n === request.current)
        setError("Could not check the live score. Refresh before continuing.");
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
    if (!data || saving.current) return false;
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
    refresh: () => {
      setError("");
      void read();
    },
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
      {error && (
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
  const result = breakdown(data.plays, data.runs);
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
  save: (action: string, input: object) => Promise<boolean>;
};
const toggle = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
function Recorder({
  onPending,
  players,
  data,
  match,
  busy,
  save,
}: RecorderProps) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    root.current?.scrollIntoView({ block: "start" });
  }, []);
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
  const previous =
    runs
      .slice()
      .reverse()
      .find((run) => run.five)?.five ?? [];
  const five = runs.at(-1)?.five ?? starters ?? previous,
    live = !!runs.at(-1)?.five;
  const lineupChanged =
    !live &&
    starters !== null &&
    (five.length !== previous.length ||
      five.some((id) => !previous.includes(id)));
  const pending = lineupChanged || !!(out.length || incoming.length);
  const missing = out.length - incoming.length;
  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);
  const result = breakdown(plays, runs),
    line = result.lines.at(-1);
  const next = changeFive(five, out, incoming);
  const current = live ? line?.score : null;
  const clear = () => {
    setOut([]);
    setIn([]);
    setNote("");
  };
  async function commit(updated: Stint[], message: string, finish = false) {
    if (await save("save", { runs: updated, finish })) {
      setUndo({ previous: runs, saved: JSON.stringify(updated) });
      clear();
      setStarters(null);
      setEditing(false);
      setNote(message);
    }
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
        "These players already have different swaps. Clear to start again.",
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
            {current ? "This stint · " + scoreText(current) : "Choose five"}
          </small>
        </div>
      </header>
      {delayed !== undefined && (
        <fieldset key={delayed}>
          <legend>
            Check delayed score · {scoreText(plays[delayed])} (Us – Opp)
          </legend>
          <label>
            Which lineup was on court?
            <select
              value=""
              onChange={(e) => {
                const stint = Number(e.target.value);
                void save("attribute", { stint }).then((ok) => {
                  if (ok) {
                    setUndo(null);
                    clear();
                    setEditing(false);
                    setNote("Scoring lineup confirmed");
                  }
                });
              }}
            >
              <option value="" disabled>
                Choose a stint to confirm
              </option>
              {runs.map(
                (run, i) =>
                  run.at <= delayed && (
                    <option key={i} value={i}>
                      Stint {i + 1} · {listing(players, run.five)}
                    </option>
                  ),
              )}
            </select>
          </label>
          <small>
            Check this play before finishing. {data.pending.length} pending.
          </small>
        </fieldset>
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
              disabled={delayed !== undefined || editing || pending}
              onClick={() => void finish()}
            >
              Finish
            </button>
          </div>
          <div className="pm-tools">
            <span>
              {busy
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
                  void commit(undo.previous, "Change undone").then(() =>
                    setUndo(null),
                  );
              }}
            >
              Undo
            </button>
          </div>
        </>
      )}
      <div role="status">{note}</div>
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
                  : plays.length
                    ? "Earlier points stay untracked until corrected."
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
              <div className="pm-columns">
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
              <small>
                {live
                  ? "Tap or drag to swap. Points stay with the current five until confirmed."
                  : "Tap a player again to remove them."}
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
  commit: (runs: Stint[], note: string) => Promise<void>;
}) {
  const [snapshot, setSnapshot] = useState(data);
  const [index, setIndex] = useState(0);
  const lines = breakdown(snapshot.plays, snapshot.runs).lines;
  const [chosen, setChosen] = useState(lines[0].five);
  const [score, setScore] = useState(lines[0].score.map(String));
  const [at, setAt] = useState(lines[0].at);
  function pick(i: number, d = snapshot) {
    const line = breakdown(d.plays, d.runs).lines[i];
    setSnapshot(d);
    setIndex(i);
    setChosen(line.five);
    setScore(line.score.map(String));
    setAt(line.at);
  }
  const run = snapshot.runs[index];
  const limit = snapshot.runs[index + 1]?.at ?? snapshot.plays.length;
  const split = at > run.at;
  const stale = data.revision !== snapshot.revision;
  const computed = breakdown(snapshot.plays, [
    newStint(at, null),
    newStint(limit, null),
  ]).lines[0].score;
  function apply() {
    const edited: Stint = {
      at,
      five: chosen,
      adjust: [Number(score[0]) - computed[0], Number(score[1]) - computed[1]],
    };
    const list = [...snapshot.runs];
    list.splice(index + (split ? 1 : 0), split ? 0 : 1, edited);
    void commit(list, "Correction saved for plus/minus only");
  }
  return (
    <fieldset>
      <legend>Correct a lineup or its points</legend>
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
              setScore(
                (start === run.at
                  ? lines[index].score
                  : breakdown(snapshot.plays, [
                      newStint(start, null),
                      newStint(limit, null),
                    ]).lines[0].score
                ).map(String),
              );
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
              {label(p)}
            </button>
          ))}
        </div>
      )}
      <div className="pm-columns">
        {["Our points", "Opponent points"].map((side, i) => (
          <label key={i}>
            {side} {split ? "after split" : "this stint"}
            <input
              type="number"
              min="0"
              max="9999"
              value={score[i]}
              onChange={(e) =>
                setScore(score.map((s, j) => (i === j ? e.target.value : s)))
              }
            />
          </label>
        ))}
      </div>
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
        disabled={
          stale ||
          !!(chosen && chosen.length !== 5) ||
          score.some((x) => !/^\d{1,4}$/.test(x))
        }
        onClick={apply}
      >
        Save correction
      </button>
    </fieldset>
  );
}
