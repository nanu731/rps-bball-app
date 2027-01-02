import { recorderName } from "./player-label.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Capture, Change, Session, Template, Values } from "./domain.ts";
import {
  entryError,
  id,
  formatClock,
  gamePeriods,
  recordingPeriod,
  currentEvents,
  recordChange,
  lastUndoableChange,
  undoChange,
  count,
  validatePair,
  SHOT_COURT,
  shotValueAt,
} from "./domain.ts";
import { Count, Icon, Notice, Scroller } from "./ui.tsx";
import { confirmAction } from "./Dialog.tsx";
export function CaptureEntry({
  session: s,
  save,
  blocked,
  templates,
  shared = false,
  boxFeedback,
  scratchKey,
  saveStatus,
  saveControl,
  saveAttention,
  confirmedChanges,
  eligiblePlayers,
  quarterEnd,
}: {
  session: Session;
  save: (s: Session) => Promise<boolean | "held">;
  blocked: boolean;
  templates: Template[];
  shared?: boolean;
  boxFeedback?: "linked" | "separate";
  scratchKey?: string;
  saveStatus?: React.ReactNode;
  saveControl?: React.ReactNode;
  saveAttention?: boolean;
  confirmedChanges?: Session["changes"];
  quarterEnd?: React.ReactNode;
  eligiblePlayers?: Session["players"];
}) {
  const shooters = eligiblePlayers ?? s.players;
  const [quickJersey, setQuickJersey] = useState("");
  const [scratch, setScratch] = useState("");
  const [scratchNotes, setScratchNotes] = useState<{ at: string; note: string }[]>(() => {
    if (!scratchKey) return [];
    try {
      const entries = JSON.parse(sessionStorage.getItem(scratchKey) ?? "[]");
      return Array.isArray(entries) ? entries.slice(0, 30).filter((entry) =>
        typeof entry?.at === "string" && typeof entry?.note === "string") : [];
    } catch { return []; }
  });
  function addScratch() {
    if (!scratchKey || !scratch.trim()) return;
    if (scratchNotes.length >= 30) { setIssue("This tab holds 30 scratch notes. Use the recorded event notes for additional observations."); return; }
    const notes = [...scratchNotes, { at: new Date().toISOString(), note: scratch.trim() }];
    try {
      sessionStorage.setItem(scratchKey, JSON.stringify(notes));
      setScratchNotes(notes);
      setScratch("");
    } catch { setIssue("Scratch note could not be held on this tab. Your text is still here."); }
  }
  const [team, setTeam] = useState<"ours" | "opponent">("ours"),
    [player, setPlayer] = useState(shooters[0]?.id ?? ""),
    [value, setValue] = useState<2 | 3>(2),
    [point, setPoint] = useState<{ x: number; y: number } | null>(null),
    [label, setLabel] = useState(""),
    [note, setNote] = useState(""),
    [correct, setCorrect] = useState<string | null>(null),
    [issue, setIssue] = useState(""),
    [selectionNotice, setSelectionNotice] = useState(""),
    [captureReceipt, setCaptureReceipt] = useState<{ change: Change; status: string } | null>(null),
    [eventValues, setEventValues] = useState<Values>({});
  const correctionAttempt = useRef<{ event: string; change: string } | null>(null);
  useEffect(() => {
    const attempt = correctionAttempt.current;
    if (blocked || !attempt || attempt.event !== correct ||
        !confirmedChanges?.some((change) => change.id === attempt.change)) return;
    correctionAttempt.current = null;
    setCorrect(null);
    setPoint(null);
    setIssue("");
  }, [blocked, confirmedChanges, correct]);
  const period = recordingPeriod(s);
  const nextPeriod = gamePeriods[gamePeriods.indexOf(period) + 1];
  const events = useMemo(() => currentEvents(s.changes), [s.changes]);
  const correction = events.find((e) => e.id === correct);
  const eventTemplate =
      correction?.template ?? templates.find((t) => t.id === label),
    correctedKind = correction?.kind;
  const selected = shooters.find((p) => p.id === player);
  const recipient = team === "opponent" ? "Opponent" : selected ? `#${selected.number} ${selected.name}` : "Choose a player";
  const shotDisabled = blocked || !point || (team === "ours" && !selected) ||
    (correctedKind !== undefined && correctedKind !== "shot");
  const chooseShooter = (next: Session["players"][number]) => {
    setIssue("");
    if (next.id === player) return;
    setPlayer(next.id);
    if (correctedKind === "shot") return;
    setPoint(null);
    setSelectionNotice(`Choose a shot location for ${next.name}.`);
  };
  const chooseTeam = (next: typeof team) => {
    if (next === team) return;
    setTeam(next);
    if (correctedKind === "shot") return;
    setPoint(null);
    setSelectionNotice(`Choose a shot location for ${next === "opponent" ? "the opponent" : selected?.name ?? "our team"}.`);
  };
  const choosePoint = (p: { x: number; y: number }) => {
    setPoint(p);
    setValue(shotValueAt(p));
    setSelectionNotice("");
  };
  const shooterName = (entry: Capture) => entry.team === "opponent" ? "Opponent" :
    s.players.find(p => p.id === entry.playerID)?.name ?? "Player unavailable";
  const outcome = (entry: Capture) => entry.kind === "event" ? entry.label :
    `${entry.kind === "freeThrow" ? "free throw" : `${entry.value}-point`} ${entry.made === null ? "unanswered" : entry.made ? "make" : "miss"}`;
  const undoTarget = lastUndoableChange(s.changes);
  const undoEvent = undoTarget?.after ?? undoTarget?.before;
  const lastChange = captureReceipt?.change ?? s.changes.at(-1);
  const receiptEvent = lastChange?.undoOf ? lastChange.before ?? lastChange.after : lastChange?.after ?? lastChange?.before;
  const receiptStatus = shared && confirmedChanges?.some(change => change.id === lastChange?.id)
    ? "Save confirmed" : captureReceipt?.status ?? (shared ? "Save unconfirmed" : "Saved in this browser");
  const saveChange = async (changes: Session["changes"]) => {
    const change = changes.at(-1)!;
    setCaptureReceipt({change, status: "Saving…"});
    let saved: boolean | "held" = false;
    try {
      saved = await save({ ...s, changes });
      return saved;
    } finally {
      setCaptureReceipt({change, status: saved === "held" ? "Held on this tab" :
        saved ? shared ? "Save confirmed" : "Saved in this browser" : "Save unconfirmed"});
    }
  };
  const push = async (kind: Capture["kind"], made: boolean | null) => {
    try {
      if (team === "ours" && !selected)
        throw Error("Choose a player from this practice or game first.");
      if (kind === "shot" && !point)
        throw Error(
          "Choose a location first. A tap alone does not record an attempt.",
        );
      if (
        kind === "event" &&
        (!eventTemplate || !eventTemplate.definition.trim())
      )
        throw Error("Choose what to track before recording.");
      if (kind === "event" && eventTemplate?.kind === "makes")
        validatePair({
          made: eventValues.made ?? "",
          attempts: eventValues.attempts ?? "",
        });
      if (
        kind === "event" &&
        ["count", "timed"].includes(eventTemplate?.kind ?? "")
      )
        count(eventValues.count ?? "");
      const prior = events.find((e) => e.id === correct);
      if (prior && prior.kind !== kind)
        throw Error(
          "Finish or cancel this correction before choosing a different event type.",
        );
      const e: Capture = {
        id: prior?.id ?? id(),
        team,
        playerID: team === "ours" ? selected!.id : null,
        kind,
        value: kind === "freeThrow" ? 1 : value,
        made,
        x: kind === "shot" ? point!.x : null,
        y: kind === "shot" ? point!.y : null,
        label: kind === "event" ? eventTemplate!.name : "",
        note: kind === "event" ? note || eventTemplate!.definition : note,
        ...(kind === "event"
          ? {
              template: structuredClone(eventTemplate!),
              values: { ...eventValues },
            }
          : {}),
        at: prior?.at ?? new Date().toISOString(),
        period: prior?.period ?? period,
        clock: prior?.clock ?? null,
      };
      const changes = recordChange(s.changes, e);
      if (shared && prior) correctionAttempt.current = { event: prior.id, change: changes.at(-1)!.id };
      if (shared && kind === "shot") setPoint(null);
      if (await saveChange(changes)) {
        correctionAttempt.current = null;
        setPoint(null);
        setCorrect(null);
        setIssue("");
      }
    } catch (e) {
      setIssue(entryError(e));
    }
  };
  const undoLast = async () => {
    if (blocked || correct || !undoTarget) return;
    setIssue("");
    try {
      await saveChange(undoChange(s.changes));
    } catch (e) {
      setIssue(entryError(e));
    }
  };
  const chooseCorrection = (e: Capture) => {
    correctionAttempt.current = null;
    setSelectionNotice("");
    setCorrect(e.id);
    setTeam(e.team);
    if (e.playerID) setPlayer(e.playerID);
    setQuickJersey("");
    if (shared) requestAnimationFrame(() => document.getElementById("active-chart-correction")?.focus());
    setValue(e.value === 3 ? 3 : 2);
    setPoint(e.x === null ? null : { x: e.x, y: e.y! });
    setLabel(e.template?.id ?? "");
    setEventValues(e.values ?? {});
    setNote(e.note);
    setIssue("");
  };
  const score = { ours: 0, opponent: 0 };
  for (const e of events) if (e.kind !== "event" && e.made) score[e.team] += e.value;
  const known = score.ours + score.opponent;
  const history = [...events].reverse();
  const review = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <div className={shared ? "actions chart-score" : "actions"}>
        {shared && <>
          <strong>Shot chart <small>{s.date} · {s.title}</small></strong>
          <div className="chart-points" role="group" aria-label="Points from chart entries">
            Us <output>{score.ours} – {score.opponent}</output> Opp
          </div>
        </>}
        <strong aria-live="polite">{period}</strong>
        {nextPeriod && <button type="button" disabled={blocked || !!correct}
          onClick={async () => {
            if (await confirmAction(`Start ${nextPeriod.toLowerCase()}?`, `New shots will be recorded in ${nextPeriod.toLowerCase()}. Earlier shots keep their quarter.`, "Confirm quarter change"))
              await save({ ...s, quarter: nextPeriod });
          }}>
          {nextPeriod === "Overtime" ? "Start overtime" : "Next quarter"}
        </button>}
        {shared && <button type="button" onClick={() => review.current?.focus()}>Review</button>}
      </div>
      {issue && <Notice error>{issue}</Notice>}
      <div className={shared && !correct ? "visually-hidden" : "section-heading"}>
        <h2 id={shared ? "active-chart-correction" : undefined} tabIndex={shared ? -1 : undefined}>
          {correct ? "Correct recorded event" : "Record a field goal"}
        </h2>
        <span className="badge">
          {shared ? "Team shot chart" : "Draft on this device"}
        </span>
      </div>
      {shared && correction && <div className="chart-correcting">
        <strong>Editing {shooterName(correction)} · {correction.period} · {outcome(correction)}</strong>
        <button type="button" disabled={blocked} onClick={() => { setCorrect(null); setPoint(null); setNote(""); }}>Cancel correction</button>
      </div>}
      <div className={shared ? "capture-layout chart-rail" : "capture-layout"} onKeyDown={(event) => {
        if (blocked || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            (event.target as HTMLElement).closest("input,textarea,select,[contenteditable=true]") ||
            (team === "ours" && !selected) || correctedKind && correctedKind !== "shot" || !point) return;
        if (event.key.toLowerCase() === "m" || event.key.toLowerCase() === "x") {
          event.preventDefault();
          void push("shot", event.key.toLowerCase() === "m");
        }
      }}>
          <div>
            <fieldset className="entry-fields player-header" disabled={blocked}>
              <div className="segmented">
                <button
                  type="button"
                  aria-pressed={team === "ours"}
                  onClick={() => chooseTeam("ours")}
                >
                  Our team
                </button>
                <button
                  type="button"
                  aria-pressed={team === "opponent"}
                  onClick={() => chooseTeam("opponent")}
                >
                  Opponent
                </button>
              </div>
              {team === "ours" || shared ? (
                <>
                  {(!shared || shooters.length > 18) && <label className="field">Find jersey
                    <input inputMode="numeric" type="search" maxLength={10} value={quickJersey}
                      onChange={(event) => setQuickJersey(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        const exact = shooters.filter((p) => p.number === quickJersey.trim());
                        if (exact.length === 1) { chooseTeam("ours"); chooseShooter(exact[0]); setQuickJersey(""); }
                        else setIssue(exact.length > 1 ? "More than one player has this jersey. Select the player by name." : "No player has that jersey.");
                      }} />
                  </label>}
                  <div
                    className="quick-shooters"
                    role="group"
                    aria-label="Quick player selection"
                  >
                    {shooters.filter((p) => !quickJersey.trim() || p.number.startsWith(quickJersey.trim())).map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        className="quick-player"
                        aria-label={`#${p.number} ${p.name}`}
                        aria-pressed={team === "ours" && player === p.id}
                        onClick={() => { chooseTeam("ours"); chooseShooter(p); }}
                      >
                        <strong>#{p.number}</strong>
                        <span>{recorderName(p.name, shooters)}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="team-only">Opponent · team-only recording</p>
              )}
            </fieldset>
            <div className="field-goal-station">
              <CourtDiagram
                events={shared && team === "ours" ? events.filter(event => event.playerID === player) : events}
                team={team}
                point={point}
                onPick={(p) => {
                  if (!blocked) choosePoint(p);
                }}
              />
              <div className="court-commit">
                {shared && <strong>{team === "opponent" ? "Opponent" :
                  selected ? `#${selected.number} ${recorderName(selected.name, shooters)}` : "Choose a player"}</strong>}
                {shared && <div className="chart-target">{point ? `${value} points · Location selected` : "Tap the court"}</div>}
                {selectionNotice && <p className={shared ? "visually-hidden" : "capture-feedback"} role="status">{selectionNotice}</p>}
                <fieldset className="entry-fields segmented" disabled={blocked}>
                  <button
                    type="button"
                    aria-pressed={value === 2}
                    onClick={() => setValue(2)}
                  >
                    2 points
                  </button>
                  <button
                    type="button"
                    aria-pressed={value === 3}
                    onClick={() => setValue(3)}
                  >
                    3 points
                  </button>
                </fieldset>
                <div className="make-miss">
                  <button
                    type="button"
                    className="primary"
                    disabled={!shared && shotDisabled}
                    aria-disabled={shared && shotDisabled ? true : undefined}
                    aria-description={`${value} points · ${recipient}`}
                    onClick={() => { if (!shotDisabled) void push("shot", true); }}
                  >
                    Make
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!shared && shotDisabled}
                    aria-disabled={shared && shotDisabled ? true : undefined}
                    aria-description={`${value} points · ${recipient}`}
                    onClick={() => { if (!shotDisabled) void push("shot", false); }}
                  >
                    Miss
                  </button>
                </div>
                <fieldset className="entry-fields court-free-throws" disabled={blocked}>
                  <legend>Free throws</legend>
              <div className="actions">
                <button
                  type="button"
                  disabled={
                    blocked ||
                    (team === "ours" && !selected) ||
                    (correctedKind !== undefined && correctedKind !== "freeThrow")
                  }
                  aria-description={recipient}
                  onClick={() => void push("freeThrow", true)}
                >
                  Free throw made
                </button>
                <button
                  type="button"
                  disabled={
                    blocked ||
                    (team === "ours" && !selected) ||
                    (correctedKind !== undefined && correctedKind !== "freeThrow")
                  }
                  aria-description={recipient}
                  onClick={() => void push("freeThrow", false)}
                >
                  Free throw missed
                </button>
              </div>
                </fieldset>
                <p className={shared ? "visually-hidden" : "muted"}>
                  {team === "opponent"
                    ? "Make or Miss updates the opponent shot chart."
                    : boxFeedback === "linked"
                      ? "Make or Miss updates the shot chart and this player’s box score."
                      : boxFeedback === "separate"
                        ? "This game already has separate shooting records. Court taps update its chart only."
                        : "Tap the court, then Make or Miss."}
                </p>
              </div>
            </div>
            <div className={shared ? "chart-receipt" : undefined}>
                <p role="status" aria-atomic="true" className="capture-feedback">{receiptEvent &&
                  `${lastChange?.undoOf ? "Undid " : lastChange?.before ? "Corrected " : ""}${shooterName(receiptEvent)} · ${outcome(receiptEvent)} · ${receiptEvent.period} · ${receiptStatus}`}</p>
                {saveStatus}
                <button
                  type="button"
                  disabled={blocked || !!correct || !undoEvent}
                  onClick={() => void undoLast()}
                >
                  <Icon name="undo" />
                  {undoEvent ? `Undo ${undoTarget?.before ? "correction to " : ""}${shooterName(undoEvent)}’s ${outcome(undoEvent)}` : "Undo shot"}
                </button>
                {saveControl}
            </div>
            {quarterEnd}
            {scratchKey && <details>
              <summary>Private scratch notes</summary>
              <p>Notes are held for this account on this tab.</p>
              <form onSubmit={(event) => { event.preventDefault(); addScratch(); }}>
                <label className="field">Scratch note
                  <input value={scratch} maxLength={250} onChange={(event) => setScratch(event.target.value)} />
                </label>
                <button type="submit" disabled={!scratch.trim() || scratchNotes.length >= 30}>Hold note</button>
              </form>
              <ul aria-label="Held scratch notes">{scratchNotes.map((entry) =>
                <li key={entry.at}><time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time> · {entry.note}</li>)}</ul>
            </details>}
            <fieldset className="entry-fields" disabled={blocked}>
              <div className="court-caption">
                <span>On the line counts as 2 points</span>
                <span>{point ? "Location selected" : "Select a location"}</span>
              </div>
              <details>
                <summary>Choose location without tapping the court</summary>
                <p>After choosing a location, press M for Make or X for Miss with the recorder focused.</p>
                <div className="field-grid">
                  {(["x", "y"] as const).map((axis) => (
                    <label className="field" key={axis}>
                      {axis === "x" ? "Horizontal" : "Vertical"} location (%)
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={(point?.[axis] ?? 0.5) * 100}
                        onChange={(e) =>
                          choosePoint({
                            ...(point ?? { x: 0.5, y: 0.5 }),
                            [axis]: Number(e.target.value) / 100,
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => choosePoint({ x: 0.5, y: 0.5 })}
                >
                  Select center location
                </button>
              </details>
            </fieldset>
          </div>
          {shared && <aside aria-label="Recent shots" className="chart-plays">
            <h3>Recent plays</h3>
            {history.slice(0, 6).map(e => <button type="button" key={e.id} disabled={blocked || !!correct}
              onClick={() => chooseCorrection(e)}>
              <small>{e.period} · {shooterName(e)}</small>{outcome(e)}
              <span className="entry-edit">Correct</span>
            </button>)}
            {!events.length && <p>No entries yet</p>}
          </aside>}
          {(templates.length > 0 || (!shared && correct) || correctedKind === "event" || saveAttention) && (
            <fieldset className="entry-fields capture-controls" disabled={blocked}>
              <h3>
                {team === "ours"
                  ? (selected?.name ?? "Choose a player")
                  : "Opponent"}
              </h3>
              {saveAttention && <a href="#chart-save-status">Check change status at the court</a>}
              {(templates.length > 0 || correctedKind === "event") && <>
                <h3>Other game stats</h3>
                <label className="field">
                  What to track
                  <select
                    value={label}
                    disabled={blocked || correctedKind === "event"}
                    onChange={(e) => {
                      setLabel(e.target.value);
                      setEventValues({});
                      setNote("");
                    }}
                  >
                    <option value="">Choose an event</option>
                    {(correctedKind === "event" && eventTemplate
                      ? [eventTemplate]
                      : templates
                    ).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}{templates.some(other => other.id !== t.id && other.name === t.name) && ` · rule ${t.version}`}
                      </option>
                    ))}
                  </select>
                </label>
                {eventTemplate && (
                  <>
                    <p className="muted">{eventTemplate.definition}</p>
                    {eventTemplate.kind === "count" ||
                    eventTemplate.kind === "timed" ? (
                      <Count
                        label={
                          eventTemplate.kind === "timed"
                            ? "Event time (seconds)"
                            : "Observed count"
                        }
                        value={eventValues.count ?? ""}
                        onChange={(v) =>
                          setEventValues({ ...eventValues, count: v })
                        }
                      />
                    ) : eventTemplate.kind === "makes" ? (
                      <>
                        <Count
                          label="Event makes"
                          value={eventValues.made ?? ""}
                          onChange={(v) =>
                            setEventValues({ ...eventValues, made: v })
                          }
                        />
                        <Count
                          label="Event attempts"
                          value={eventValues.attempts ?? ""}
                          onChange={(v) =>
                            setEventValues({ ...eventValues, attempts: v })
                          }
                        />
                      </>
                    ) : null}
                  </>
                )}
                <label className="field">
                  What counts? / note
                  <input
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Use your coach’s definition"
                  />
                </label>
                <button
                  type="button"
                  disabled={
                    blocked ||
                    !eventTemplate ||
                    (correctedKind !== undefined && correctedKind !== "event") ||
                    (eventTemplate.kind === "note" && !note.trim())
                  }
                  onClick={() => void push("event", null)}
                >
                  Record event
                </button>
              </>}
              {!shared && correct && (
                <button
                  type="button"
                  onClick={() => {
                    setCorrect(null);
                    setPoint(null);
                  }}
                >
                  Cancel correction
                </button>
              )}
            </fieldset>
          )}
      </div>
      <div className="section-heading">
        <h2 ref={review} tabIndex={-1}>Recorded shots & stats</h2>
        {saveAttention && <a href="#chart-save-status">Go to save status</a>}
      </div>
      <p className="muted">
        {events.length} entries · {known} recorded points across both teams, not
        a final score. Corrections keep the original quarter.
      </p>
      <div className="ledger-rows">
        {history.map((e) => (
          <div className="observation" key={e.id}>
            <div>
              <strong>
                {e.team === "ours"
                  ? (s.players.find((p) => p.id === e.playerID)?.name ??
                    "Player unavailable")
                  : "Opponent"}{" "}
                ·{" "}
                {e.kind === "event"
                  ? e.label
                  : `${e.value === 1 ? "FT" : e.value + "PT"} ${e.made ? "make" : "miss"}`}
              </strong>
              <small>
                {e.period}{e.clock !== null && ` · ${formatClock(e.clock)}`}{" "}
                {e.values
                  ? Object.entries(e.values)
                      .map(
                        ([k, v]) =>
                          `${k === "made" ? "Makes" : k === "attempts" ? "Attempts" : e.template?.kind === "timed" ? "Time (seconds)" : "Count"}: ${v || "Not entered"}`,
                      )
                      .join(", ")
                  : ""}{" "}
                {e.note && `· ${e.note}`}
              </small>
              {e.template && correct !== e.id && (
                <details>
                  <summary>Rule used</summary>
                  <p>{e.template.definition}</p>
                </details>
              )}
            </div>
            <button
              type="button"
              disabled={blocked || !!correct}
              onClick={() => chooseCorrection(e)}
            >
              Correct
            </button>
            {shared && correct === e.id && <a href="#active-chart-correction">Go to correction</a>}
          </div>
        ))}
      </div>
      <p className="muted">Recorded shots may not include every attempt.</p>
    </>
  );
}

export function CourtDiagram({
  events,
  team,
  point = null,
  onPick,
}: {
  events: Capture[];
  team: "ours" | "opponent";
  point?: { x: number; y: number } | null;
  onPick?: (point: { x: number; y: number }) => void;
}) {
  return (
    <svg
      className="court"
      role="img"
      aria-label={
        onPick
          ? "Schematic court. Tap a location to select two or three points automatically, adjust if needed, then Make or Miss. Keyboard location controls follow."
          : "Recorded-shot location chart. Marks show observed attempts only; made shots are circles and misses are crosses."
      }
      viewBox={`0 0 ${SHOT_COURT.width} ${SHOT_COURT.height}`}
      onClick={
        onPick
          ? (e) => {
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const tap = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                matrix.inverse(),
              );
              if (
                tap.x < 0 ||
                tap.y < 0 ||
                tap.x > SHOT_COURT.width ||
                tap.y > SHOT_COURT.height
              )
                return;
              onPick({
                x: tap.x / SHOT_COURT.width,
                y: tap.y / SHOT_COURT.height,
              });
            }
          : undefined
      }
    >
      <rect x="12" y="12" width="476" height="396" rx="2" />
      <path d="M12 408h476M175 12v155h150V12M175 167a75 75 0 0 0 150 0M222 42h56" />
      <path
        d={`M${SHOT_COURT.centerX - SHOT_COURT.radius} 12V${SHOT_COURT.arcY}a${SHOT_COURT.radius} ${SHOT_COURT.radius} 0 0 0 ${2 * SHOT_COURT.radius} 0V12`}
      />
      <circle cx="250" cy="57" r="12" />
      <path d="M190 408a60 60 0 0 1 120 0" />
      {events
        .filter((e) => e.kind === "shot" && e.team === team)
        .map((e) => (
          <g
            key={e.id}
            transform={`translate(${e.x! * 500} ${e.y! * 420})`}
            className={e.made ? "made-marker" : "miss-marker"}
          >
            {e.made ? <circle r="6" /> : <path d="M-5-5 5 5M5-5-5 5" />}
          </g>
        ))}
      {point && (
        <g
          className="provisional"
          transform={`translate(${point.x * 500} ${point.y * 420})`}
        >
          <circle r="11" />
          <path d="M-15 0h30M0-15v30" />
        </g>
      )}
    </svg>
  );
}

export function ShotResults({
  session: s,
  provenance = "Draft on this device · not reviewed",
}: {
  session: Session;
  provenance?: string;
}) {
  const [team, setTeam] = useState<"ours" | "opponent">("ours"),
    [player, setPlayer] = useState("all");
  const events = currentEvents(s.changes).filter(
    (e) =>
      e.team === team &&
      (team === "opponent" || player === "all" || e.playerID === player),
  );
  const shots = events.filter((e) => e.kind === "shot"),
    ft = events.filter((e) => e.kind === "freeThrow"),
    points = events.reduce(
      (n, e) => n + (e.kind !== "event" && e.made ? e.value : 0),
      0,
    );
  const result = (value: 1 | 2 | 3) => {
    const attempts = events.filter(
      (e) => e.kind !== "event" && e.value === value,
    );
    const makes = attempts.filter((e) => e.made).length;
    return (
      <tr key={value}>
        <th scope="row">
          {value === 1 ? "Free throws" : `${value}-point field goals`}
        </th>
        <td>{makes}</td>
        <td>{attempts.length}</td>
        <td>
          {attempts.length
            ? ((makes / attempts.length) * 100).toFixed(1) + "%"
            : "Unavailable"}
        </td>
      </tr>
    );
  };
  return (
    <section>
      <div className="section-heading">
        <h2>Shot-chart results</h2>
        <span className="badge">{provenance} · recorded attempts only</span>
      </div>
      <div className="actions">
        <div className="segmented">
          <button
            type="button"
            aria-pressed={team === "ours"}
            onClick={() => setTeam("ours")}
          >
            Our team
          </button>
          <button
            type="button"
            aria-pressed={team === "opponent"}
            onClick={() => setTeam("opponent")}
          >
            Opponent
          </button>
        </div>
        {team === "ours" && (
          <label className="field">
            Shot-chart player
            <select value={player} onChange={(e) => setPlayer(e.target.value)}>
              <option value="all">All included players</option>
              {s.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · #{p.number}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="capture-layout">
        <div>
          <CourtDiagram events={events} team={team} />
          <p className="muted">
            A circle marks a make and a cross marks a miss. Free throws aren’t plotted. {shots.length} field-goal attempts and {ft.length}{" "}
            free-throw attempts recorded.
          </p>
        </div>
        <div>
          <h3>{points} recorded points</h3>
          <Scroller label="Recorded-shot totals">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Made</th>
                  <th>Attempted</th>
                  <th>Observed %</th>
                </tr>
              </thead>
              <tbody>{[result(2), result(3), result(1)]}</tbody>
            </table>
          </Scroller>
        </div>
      </div>
      <h3>Other game stats</h3>
      {events.filter((e) => e.kind === "event").length === 0 ? (
        <p className="muted">No other game stats recorded.</p>
      ) : (
        events
          .filter((e) => e.kind === "event")
          .map((e) => (
            <div className="observation" key={e.id}>
              <div>
                <strong>
                  {e.label} ·{" "}
                  {s.players.find((p) => p.id === e.playerID)?.name ??
                    "Opponent"}
                </strong>
                <small>
                  {Object.entries(e.values ?? {})
                    .map(
                      ([k, v]) =>
                        `${k === "made" ? "Makes" : k === "attempts" ? "Attempts" : e.template?.kind === "timed" ? "Time (seconds)" : "Count"}: ${v || "Not entered"}`,
                    )
                    .join(", ")}{" "}
                  · {e.note} · {e.period}{e.clock !== null && ` · ${formatClock(e.clock)}`}
                </small>
                <small>
                  {e.template?.definition} · definition v
                  {e.template?.version ?? "unavailable"}
                </small>
              </div>
            </div>
          ))
      )}
    </section>
  );
}
