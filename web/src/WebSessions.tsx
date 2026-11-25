import { practiceCalendar, readPreference, rememberPreference, teamLink } from "./team-tools.ts";
import { GameBoxScore } from "./GameBoxScore.tsx";
import { chartShooting } from "./chart-box.ts";
import { SharedSpotRecorder } from "./SharedSpotRecorder.tsx";
import { PracticePlans } from "./PracticePlans.tsx";
import { useEffect, useRef, useState } from "react";
import type { Player, Session, Template, Ledger } from "./domain.ts";
import {
  currentEvents,
  currentObservations,
  entryError,
  id,
  newSession,
  validateLedger,
  emptyLedger,
  clockSeconds,
  formatClock,
} from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";
import type { Access, Game } from "./server.ts";
import { Practice } from "./Practice.tsx";
import { CaptureEntry, ShotResults } from "./Capture.tsx";
import {
  Empty,
  Notice,
  Tabs,
  statusLabel,
  download,
  useUnsavedGuard,
} from "./ui.tsx";

import type { NavigationGuard } from "./ui.tsx";
type WebRow = {
  id: string;
  team_id: string;
  kind: "practice" | "game";
  game_id: string | null;
  box_shooting?: boolean;
  title: string;
  session_date: string;
  revision: number;
  status: "draft" | "submitted" | "published" | "rejected";
  recorder_user_id: string;
  clock_user_id: string;
  assignment_revision: number;
  clock_revision: number;
  clock_period: string;
  clock_seconds: number;
  clock_started_at: string | null;
  current_snapshot_id: string;
  accepted_snapshot_id: string | null;
  edit_requested_by: string | null;
  contributors: string[];
};
type Document = { schema: 1; session: Omit<Session, "manual" | "clock"> };
type Reply = {
  session: WebRow;
  document: Document | null;
  server_time: string;
  document_scope?: "working" | "accepted" | "unavailable";
  spot_hoops?: Record<string, boolean>;
  document_snapshot_id?: string;
  document_revision?: number;
  operation_id?: string;
  visibility?: string;
  receivedAt?: number;
};
type Command = {
  id: string;
  action: string;
  session: string;
  revision: number;
  document: Document | null;
  argument: Record<string, unknown>;
};
export function sessionDocument(session: Session): Document {
  const { manual, clock, ...snapshot } = session;
  void manual;
  void clock;
  return { schema: 1, session: snapshot };
}
function clockFor(r: Reply): Session["clock"] {
  const row = r.session;
  const started = row.clock_started_at
    ? (r.receivedAt ?? Date.now()) -
      (Date.parse(r.server_time) - Date.parse(row.clock_started_at))
    : null;
  return {
    period: row.clock_period,
    seconds: Number(row.clock_seconds),
    startedAt: started,
    configured: row.clock_revision > 0,
    // Shared remaining time is fractional; the local-only period-length field is unused.
    length: 0,
  };
}
function sessionFor(r: Reply): Session | null {
  if (!r.document) return null;
  const s = {
    ...r.document.session,
    clock: clockFor(r),
    manual: { box: {}, paint: {}, ours: [], opponent: [] },
  };
  const db: Ledger = { ...emptyLedger(), sessions: [s] };
  validateLedger(db);
  return s;
}
function RecordedBox({ session }: { session: Session }) {
  const shooting = chartShooting(currentEvents(session.changes));
  const rows = session.players.flatMap((player) => {
    const values = shooting[player.id];
    return values ? [{ ...player, lines: [values] }] : [];
  });
  const points = rows.reduce(
    (total, row) => total + Number(row.lines[0].points),
    0,
  );
  return (
    <details>
      <summary>
        Box score from this chart
        {rows.length > 0
          ? ` · ${points} recorded ${points === 1 ? "point" : "points"}`
          : ""}
      </summary>
      <p>
        Team chart draft. This shows recorded shooting only. Published game
        totals use an official box score when one exists.
      </p>
      {rows.length ? (
        <GameBoxScore rows={rows} />
      ) : (
        <p>No shots recorded for our players yet.</p>
      )}
    </details>
  );
}

export function WebSessions({
  navigationGuard,
  server,
  team,
  actor,
  access,
  roster,
  onDenied,
  chartGame,
  initialPractice,
  onBackToGame,
}: {
  server: CoreServer;
  team: string;
  actor: string;
  access: Access;
  roster: Player[];
  onDenied: () => void;
  navigationGuard: NavigationGuard;
  chartGame: Game | null;
  initialPractice?: string;
  onBackToGame: () => void;
}) {
  const filterKey=`teamstats-practices:${server.namespace}:${team}:${actor}`;
  const [upcomingMode,setUpcomingMode]=useState(()=>["Upcoming","Past"].includes(readPreference(filterKey))?readPreference(filterKey):"All");
  const [nextPlan,setNextPlan]=useState("");
  const [planCopy,setPlanCopy]=useState<Pick<Session,"plan"|"spots"|"protocol">|null>(null);
  const followedPractice=useRef("");
  const [useBoxShooting, setUseBoxShooting] = useState(true);
  const [station, setStation] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(Date.now);
  const bufferKey = `teamstats-web-session-buffer:${encodeURIComponent(server.namespace)}:${team}:${actor}`;
  const [rows, setRows] = useState<WebRow[]>([]),
    [reply, setReply] = useState<Reply | null>(null),
    [base, setBase] = useState<WebRow | null>(null),
    [draft, setDraft] = useState<Session | null>(null),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState(""),
    [tab, setTab] = useState("Plan"),
    [selected, setSelected] = useState<string | null>(null),
    [title, setTitle] = useState(chartGame?.opponent ?? ""),
    [date, setDate] = useState(
      chartGame?.date ?? new Date().toLocaleDateString("en-CA"),
    ),
    [pending, setPending] = useState<Command | null>(() => {
      try {
        const raw = sessionStorage.getItem(bufferKey + ":pending");
        if (!raw) return null;
        const saved = JSON.parse(raw);
        if (
          saved.actor !== actor ||
          saved.team !== team ||
          !saved.operation?.id ||
          !saved.operation?.session ||
          !Number.isSafeInteger(saved.operation.revision)
        )
          throw Error("Invalid pending marker");
        return saved.operation;
      } catch {
        return {
          id: "unreadable",
          action: "recovery_required",
          session: "",
          revision: 0,
          document: null,
          argument: {},
        };
      }
    }),
    [templateName, setTemplateName] = useState(""),
    [templateKind, setTemplateKind] = useState<Template["kind"]>("count"),
    [definition, setDefinition] = useState(""),
    [recorder, setRecorder] = useState(""),
    [clockUser, setClockUser] = useState(""),
    [available, setAvailable] = useState(false),
    [receiptMissing, setReceiptMissing] = useState(false),
    [clockPeriod, setClockPeriod] = useState("Period 1"),
    [clockRemaining, setClockRemaining] = useState("");
  useUnsavedGuard(navigationGuard, dirty);
  const gate = useRef(false),
    generation = useRef(0),
    dirtyRef = useRef(false),
    rowRef = useRef<WebRow | null>(null);
  useEffect(() => {
    if (!reply?.session.clock_started_at) return;
    const timer = setInterval(() => setClockNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [reply?.session.clock_started_at]);
  const can = (cap: string) =>
    access.is_owner || access.capabilities.includes(cap);
  const fail = (e: unknown) => {
    if (e instanceof ServerError && ["401", "403", "42501"].includes(e.code)) {
      setReply(null);
      setBase(null);
      setDraft(null);
      setRows([]);
      generation.current++;
      onDenied();
    }
    setError(entryError(e));
  };
  const loadList = async () => {
    try {
      await server.access(team);
      const r = await server.rows<WebRow>(
        "web_sessions",
        "*",
        { team_id: team },
        "session_date,id",
      );
      setRows(r);
      setAvailable(true);
    } catch (e) {
      setAvailable(false);
      if (
        e instanceof ServerError &&
        ["42P01", "PGRST205", "42883", "PGRST202"].includes(e.code)
      )
        setError(
          "Team practices and shot charts could not be opened. Try reloading, or ask the team owner for help.",
        );
      else fail(e);
    }
  };
  const state = async (
    sessionID: string,
    replace = true,
    requireReadback = false,
  ) => {
    const gen = ++generation.current;
    if (replace) {
      gate.current = true;
      setBusy(true);
    }
    try {
      await server.access(team);
      const { data, error } = await server.client.rpc("web_session_state", {
        p_team_id: team,
        p_session_id: sessionID,
      });
      if (error) throw new ServerError(error.code);
      const r = data as Reply;
      if (gen !== generation.current) {
        if (requireReadback)
          throw Error(
            "The practice changed during reload. Retry to confirm the saved entries.",
          );
        return;
      }
      validateReply(r);
      setReply(r);
      rowRef.current = r.session;
      if (replace) {
        const s = sessionFor(r);
        setDraft(s);
        setBase(r.session);
        setDirty(false);
        dirtyRef.current = false;
        setTab(s?.kind === "game" ? "Court" : "Plan");
      } else if (r.document_scope === "unavailable") {
        setDraft(null);
        setBase(null);
        setDirty(false);
        dirtyRef.current = false;
      } else if (
        r.document_scope === "accepted" ||
        r.session.status !== "draft" ||
        !dirtyRef.current
      ) {
        if (dirtyRef.current)
          setError((previous) =>
            [
              previous,
              "The view has changed. Only entries available to your account are shown. Check Saved and unsaved entries for a backup before reopening your draft.",
            ]
              .filter(Boolean)
              .join(" "),
          );
        setDraft(sessionFor(r));
        setBase(r.session);
        setDirty(false);
        dirtyRef.current = false;
      }
    } catch (e) {
      if (gen === generation.current) fail(e);
      if (requireReadback) throw e;
    } finally {
      if (replace && gen === generation.current) {
        gate.current = false;
        setBusy(false);
      }
    }
  };
  const validateReply = (r: Reply) => {
    if (
      !r ||
      r.session.team_id !== team ||
      !Number.isSafeInteger(r.session.revision) ||
      !Number.isSafeInteger(r.session.clock_revision) ||
      !Number.isSafeInteger(r.session.assignment_revision) ||
      !Number.isFinite(Number(r.session.clock_seconds)) ||
      Number(r.session.clock_seconds) < 0 ||
      !Number.isFinite(Date.parse(r.server_time))
    )
      throw Error(
        "The saved session or clock could not be read. Nothing was displayed. Try reloading.",
      );
    r.receivedAt ??= Date.now();
    if (r.document && r.document.session.id !== r.session.id)
      throw Error(
        "These entries belong to a different session. Nothing was loaded.",
      );
    if (r.document) sessionFor(r);
  };
  useEffect(() => {
    void loadList();
    if (pending?.session) {
      setSelected(pending.session);
      if (pending.action !== "create") void state(pending.session);
    }
    if (pending?.action === "recovery_required")
      setError(
        "Your pending change could not be read. Keep your backup and ask for help before making another change.",
      );
    return () => {
      generation.current++;
    };
  }, [team]);
  useEffect(() => {
    if (!selected || pending?.action === "create") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !gate.current)
        void state(selected, false);
    }, 5000);
    return () => clearInterval(timer);
  }, [selected, pending?.id]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, []);
  const change = (s: Session) => {
    setDraft(s);
    setDirty(true);
    dirtyRef.current = true;
    setReceipt("");
    try {
      sessionStorage.setItem(
        bufferKey,
        JSON.stringify({ actor, team, base, session: s }),
      );
    } catch {
      setError(
        "This browser could not back up your unsaved entries. Keep this tab open and download them before leaving.",
      );
    }
  };
  const apply = (r: Reply, action: string) => {
    validateReply(r);
    setReply(r);
    rowRef.current = r.session;
    if (!action.startsWith("clock_") && action !== "assign") setBase(r.session);
    if (action.startsWith("clock_") || action === "assign") {
      setDraft((old) => (old ? { ...old, clock: clockFor(r) } : old));
    } else {
      setDraft(sessionFor(r));
      setDirty(false);
      dirtyRef.current = false;
    }
    setSelected(r.session.id);
    if (action === "create")
      setTab(r.session.kind === "game" ? "Court" : "Plan");
    setPending(null);
    setReceiptMissing(false);
    try {
      sessionStorage.setItem(
        bufferKey + ":last-confirmed",
        JSON.stringify({
          operation: r.operation_id,
          session: r.session.id,
          revision: r.session.revision,
        }),
      );
      sessionStorage.removeItem(bufferKey + ":pending");
    } catch {
      setError(
        "Your change was saved, but this browser could not finish updating its recovery status. Check change status if asked after reopening.",
      );
    }
    setReceipt(
      action === "create"
        ? `${r.session.kind === "practice" ? "Practice" : "Shot chart"} created. Not published yet.`
        : action === "save"
          ? "Saved to team. Not published yet."
          : action === "submit"
            ? "Waiting for review."
            : action === "review"
              ? r.session.status === "published"
                ? "Published to team."
                : "Not approved. Saved entries are kept in history."
              : action === "assign"
                ? "Recorder and clock operator assigned."
                : action === "request_edit"
                  ? "Correction request sent."
                  : action === "reopen"
                    ? "Correction approved. The requester can now edit."
                    : action.startsWith("clock")
                      ? "Team clock updated."
                      : "Your change was saved.",
    );
  };
  const clearPending = () => {
    sessionStorage.removeItem(bufferKey + ":pending");
    setPending(null);
    setReceiptMissing(false);
  };
  const command = async (
    action: string,
    document: Document | null = null,
    argument: Record<string, unknown> = {},
    sessionID = base?.id,
    revision = base?.revision,
  ): Promise<boolean> => {
    if (gate.current || pending || !sessionID || revision === undefined)
      return false;
    gate.current = true;
    setBusy(true);
    setError("");
    setReceipt("");
    const op: Command = {
      id: id(),
      action,
      session: sessionID,
      revision,
      document,
      argument,
    };
    setPending(op);
    try {
      sessionStorage.setItem(
        bufferKey + ":pending",
        JSON.stringify({ actor, team, operation: op }),
      );
      const r = await server.command<Reply>(team, "web_session_command", {
        p_operation_id: op.id,
        p_action: action,
        p_session_id: sessionID,
        p_expected_revision: revision,
        p_document: document,
        p_argument: argument,
      });
      if (r.operation_id !== op.id || r.session.id !== sessionID)
        throw Error(
          "The reply could not be matched to this change. Check change status before trying again.",
        );
      apply(r, action);
      await loadList();
      return true;
    } catch (e) {
      if (e instanceof ServerError && !e.uncertain) {
        clearPending();
      }
      fail(e);
      return false;
    } finally {
      gate.current = false;
      setBusy(false);
    }
  };
  const recover = async () => {
    if (!pending || gate.current) return;
    gate.current = true;
    setBusy(true);
    try {
      const r = await server.command<Reply | null>(
        team,
        "web_session_receipt",
        { p_operation_id: pending.id },
      );
      if (!r) {
        setReceiptMissing(true);
        setReceipt(
          "This change has not been confirmed. Check again or retry this same change; no new copy will be added.",
        );
        return;
      }
      if (r.visibility === "metadata_only") {
        clearPending();
        setDraft(null);
        setBase(null);
        setReceipt(
          "The change was saved, but your account no longer has access to those entries.",
        );
        return;
      }
      if (r.operation_id !== pending.id || r.session.id !== pending.session)
        throw Error(
          "The saved result could not be matched to this change. Keep your backup and check again.",
        );
      apply(r, pending.action);
      await loadList();
    } catch (e) {
      fail(e);
    } finally {
      gate.current = false;
      setBusy(false);
    }
  };
  const save = async (s: Session) => {
    try {
      const db = { ...emptyLedger(), sessions: [s] };
      validateLedger(db);
      return await command("save", sessionDocument(s), {
        assignment_revision: rowRef.current?.assignment_revision,
      });
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const captureSave = async (s: Session) => {
    if (!reply || !draft) return false;
    if (JSON.stringify(s.changes) !== JSON.stringify(draft.changes)) {
      change(s);
      return save(s);
    }
    const priorClock = clockFor(reply);
    if (JSON.stringify(s.clock) !== JSON.stringify(priorClock)) {
      const current = rowRef.current!;
      const action =
        s.clock.startedAt !== null && priorClock.startedAt === null
          ? "clock_start"
          : s.clock.startedAt === null && priorClock.startedAt !== null
            ? "clock_stop"
            : "clock_set";
      return command(
        action,
        null,
        {
          assignment_revision: current.assignment_revision,
          ...(action === "clock_set"
            ? { period: s.clock.period, seconds: Math.ceil(s.clock.seconds) }
            : {}),
        },
        current.id,
        current.clock_revision,
      );
    }
    return false;
  };
  const retryFrozen = async () => {
    if (
      !pending ||
      !receiptMissing ||
      gate.current ||
      pending.action === "recovery_required"
    )
      return;
    gate.current = true;
    setBusy(true);
    try {
      sessionStorage.setItem(
        bufferKey + ":pending",
        JSON.stringify({ actor, team, operation: pending }),
      );
      const r = await server.command<Reply>(team, "web_session_command", {
        p_operation_id: pending.id,
        p_action: pending.action,
        p_session_id: pending.session,
        p_expected_revision: pending.revision,
        p_document: pending.document,
        p_argument: pending.argument,
      });
      if (r.operation_id !== pending.id)
        throw Error(
          "The reply could not be matched to this change. Keep your backup and check again.",
        );
      if (r.operation_id !== pending.id || r.session.id !== pending.session)
        throw Error(
          "The saved result could not be matched to this change. Keep your backup and check again.",
        );
      apply(r, pending.action);
      await loadList();
    } catch (e) {
      fail(e);
    } finally {
      gate.current = false;
      setBusy(false);
    }
  };
  const current = reply?.session,
    isWorking =
      reply?.document_scope !== "accepted" &&
      reply?.document_scope !== "unavailable",
    canRecord =
      !!current &&
      current.status === "draft" &&
      current.recorder_user_id === actor &&
      can("sessions.record") &&
      isWorking;
  const templates =
    draft?.plan.flatMap((p) => (p.template ? [p.template] : [])) ?? [];
  const withClock =
    draft && reply ? { ...draft, clock: clockFor(reply) } : draft;
  const listedRows = chartGame
    ? rows.filter((row) => row.kind === "game" && row.game_id === chartGame.id)
    : rows.filter((row) => row.kind === "practice");
  const today=new Date().toLocaleDateString("en-CA");
  const nextPractice=chartGame?undefined:listedRows.filter(r=>r.session_date>=today).sort((a,b)=>a.session_date.localeCompare(b.session_date))[0];
  const visibleRows=chartGame || upcomingMode==="All"?listedRows:listedRows.filter(r=>upcomingMode==="Upcoming"?r.session_date>=today:r.session_date<today);
  useEffect(()=>{
    setNextPlan("");
    if(!nextPractice || selected) return;
    let current=true;
    server.command<{kind:string;is_current:boolean;builder?:{plan?:{name:string}[]}}[]>(team,"web_plan_list",{p_practice_id:nextPractice.id})
      .then(plans=>{if(current){
        const plan=plans.find(p=>p.is_current);
        setNextPlan(plan?.kind==="pdf"?"Shared PDF plan":plan?.builder?.plan?.slice(0,3).map(item=>item.name).filter(Boolean).join(" · ") || (plan?"Shared practice plan":"No shared plan yet"));
      }}).catch((reason)=>{if(current){
        if(reason instanceof ServerError && ["401","403","42501"].includes(reason.code)) fail(reason);
        else setNextPlan("Shared plan could not be checked.");
      }});
    return ()=>{current=false;};
  },[team,nextPractice?.id,selected]);
  useEffect(()=>{
    if(!initialPractice || !available || pending || chartGame || followedPractice.current===initialPractice) return;
    followedPractice.current=initialPractice;
    const match=rows.find(r=>r.id===initialPractice && r.kind==="practice");
    if(match){setSelected(match.id);void state(match.id);}
    else setError("This linked practice is unavailable. Choose a practice from the list.");
  },[initialPractice,available,rows,pending,chartGame]);
  const calendar=(row:WebRow)=> {
    try {download("teamstats-practice.ics",practiceCalendar(row),"text/calendar;charset=utf-8");}
    catch(e){fail(e);}
  };
  const existingBoxChart = rows.some(
    (row) => row.game_id === chartGame?.id && row.box_shooting === true,
  );
  const canUseHoop =
    withClock?.kind === "practice" &&
    current?.status === "draft" &&
    isWorking &&
    can("sessions.record");
  const unfinishedHoops =
    withClock?.kind === "practice"
      ? currentObservations(withClock.observations)
          .filter(
            (o) =>
              o.template.id === "92b0e320-f0e6-44c9-bd56-f9b5e27daa02" &&
              o.values.count !== "5" &&
              Object.hasOwn(reply?.spot_hoops ?? {}, o.note),
          )
          .map((o) => o.note)
      : [];
  const scope = bufferKey + ":" + selected;
  async function appendActivity(name: string) {
    if (
      !selected ||
      !current ||
      !can("sessions.manage") ||
      gate.current ||
      pending ||
      dirty
    ) {
      setError("Save your other changes before adding an activity.");
      return false;
    }
    gate.current = true;
    setBusy(true);
    const key = scope + ":activity";
    try {
      const stored = sessionStorage.getItem(key);
      const cmd = stored
        ? (JSON.parse(stored) as { name: string; operation: string })
        : { name, operation: id() };
      if (cmd.name !== name)
        throw Error("Retry the previous activity first: " + cmd.name);
      sessionStorage.setItem(key, JSON.stringify(cmd));
      const receipt = await server.command<{
        session_id: string;
        operation_id: string;
      }>(team, "web_append_practice_activity", {
        p_session_id: selected,
        p_command_id: cmd.operation,
        p_name: name,
      });
      if (
        receipt?.session_id !== selected ||
        receipt.operation_id !== cmd.operation
      )
        throw Error("The activity could not be confirmed. Try again.");
      await state(selected, false, true);
      sessionStorage.removeItem(key);
      setReceipt("Activity added to practice.");
      setError("");
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  if (selected && station === selected && canUseHoop && withClock)
    return (
      <SharedSpotRecorder
        key={scope}
        session={withClock}
        actor={actor}
        claims={reply?.spot_hoops}
        canManage={can("sessions.manage")}
        revision={current!.revision}
        server={server}
        team={team}
        storageKey={scope + ":hoop"}
        refresh={() => state(selected, false, true)}
        back={() => setStation(null)}
      />
    );
  return (
    <section className="web-sessions">
      {chartGame && !selected && (
        <button type="button" className="back" onClick={onBackToGame}>
          Back to game
        </button>
      )}
      {!selected && (
        <div className="section-heading">
          <h2>
            {chartGame ? `Shot recording · ${chartGame.opponent}` : "Practices"}
          </h2>
          <button type="button" disabled={busy} onClick={() => void loadList()}>
            Refresh
          </button>
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
      {receipt && (
        <p role="status" className="receipt">
          {receipt}
        </p>
      )}
      {pending && (
        <Notice>
          We could not confirm this change yet. Check its status before trying
          again.
          <div className="actions">
            <button
              type="button"
              disabled={busy || pending.action === "recovery_required"}
              onClick={() => void recover()}
            >
              Check change status
            </button>
            {receiptMissing && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void retryFrozen()}
              >
                Retry this same change
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                download(
                  "teamstats-pending-web-command.json",
                  JSON.stringify(
                    { actor, team, operation: pending, draft },
                    null,
                    2,
                  ),
                )
              }
            >
              Download a backup of these entries
            </button>
          </div>
        </Notice>
      )}
      {!selected ? (
        <>
          {!chartGame && available && <>
            {nextPractice && <section aria-label="Next practice">
              <h3>Next practice</h3>
              <p><strong>{nextPractice.title}</strong> · {nextPractice.session_date}</p>
              {nextPlan && <p>{nextPlan}</p>}
              <div className="actions"><button type="button" onClick={()=>{setSelected(nextPractice.id);void state(nextPractice.id);}}>Open next practice</button>
                <button type="button" onClick={()=>calendar(nextPractice)}>Add practice date to calendar</button></div>
            </section>}
            <Tabs items={["All","Upcoming","Past"]} value={upcomingMode} label="Practice date filter" onChange={next=>{setUpcomingMode(next);rememberPreference(filterKey,next);}}/>
          </>}
          {available && (
            <section
              aria-label={chartGame ? "Game shot charts" : "Team practices"}
            >
              {visibleRows.length > 0 ? (
                <div className="ledger-rows">
                  {visibleRows.map((row) => (
                    <button
                      type="button"
                      key={row.id}
                      className="session-row"
                      onClick={() => {
                        setSelected(row.id);
                        void state(row.id);
                      }}
                    >
                      <span className="session-title">
                        <strong>{row.title}</strong>
                        <small>
                          {row.session_date} ·{" "}
                          {row.kind === "practice" ? "Practice" : "Game"}
                        </small>
                      </span>
                      <span>
                        {row.kind === "practice"
                          ? "Open practice"
                          : row.status === "draft" &&
                              row.recorder_user_id === actor &&
                              can("sessions.record")
                            ? "Record shots"
                            : "Open game"}
                      </span>
                      <span className="badge">{statusLabel(row.status)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p>
                  {chartGame
                    ? "No shot charts for this game yet."
                    : (listedRows.length ? "No practices match this date filter." : "No practices yet.")}
                </p>
              )}
            </section>
          )}
          {available && can("sessions.manage") && (
            <details
              key={chartGame?.id ?? "practice"}
              open={planCopy || (chartGame && !listedRows.length) ? true : undefined}
            >
              <summary>
                {chartGame
                  ? listedRows.length
                    ? "Add another shot chart"
                    : "Set up shot recording"
                  : "Add practice"}
              </summary>
              {planCopy && <p>Copied builder drills and instructions. Choose the new date and save this draft. No results or PDFs are copied.</p>}
              <form
                className="create-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    const s = newSession(
                      chartGame ? "game" : "practice",
                      title.trim() || chartGame?.opponent || "",
                      chartGame?.date ?? date,
                      roster,
                    );
                    if (!chartGame && planCopy) {
                      s.plan=planCopy.plan.map(row=>({...row,id:id()}));
                      s.spots=planCopy.spots;
                      s.protocol=planCopy.protocol;
                    }
                    if (chartGame && useBoxShooting && !existingBoxChart)
                      s.courtBox = true;
                    void command(
                      "create",
                      sessionDocument(s),
                      chartGame ? { game_id: chartGame.id } : {},
                      s.id,
                      0,
                    ).then(saved=>{if(saved)setPlanCopy(null);});
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                <div className="field-grid">
                  <label className="field">
                    {chartGame ? "Chart name" : "Practice name"}
                    <input
                      required={!chartGame}
                      maxLength={100}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>
                  {!chartGame && (
                    <label className="field">
                      Date
                      <input
                        required
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                  )}
                </div>
                {chartGame &&
                  (existingBoxChart ? (
                    <p className="muted">
                      This game already has a chart for box-score shooting.
                    </p>
                  ) : (
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={useBoxShooting}
                        onChange={(e) => setUseBoxShooting(e.target.checked)}
                      />
                      Use this chart for box-score shooting
                    </label>
                  ))}
                <button
                  type="submit"
                  className="primary"
                  disabled={busy || !!pending}
                >
                  Create {chartGame ? "team shot chart" : "team practice"}
                </button>
              </form>
            </details>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            className="back"
            onClick={() => {
              if (dirty) {
                setError(
                  "Save or download your unsaved entries before leaving.",
                );
                return;
              }
              setSelected(null);
              setReply(null);
              setDraft(null);
              setBase(null);
            }}
          >
            {chartGame ? "Back to game shot charts" : "Back to practices"}
          </button>
          {reply && (
            <>
              <div className="session-banner">
                <div>
                  <h2>{current!.title}</h2>
                  <p>
                    {current!.session_date} · {current!.kind}
                  </p>
                </div>
                <span>
                  {reply.document_scope === "accepted"
                    ? "Published to team"
                    : statusLabel(current!.status)}{" "}
                </span>
              </div>
              {current!.kind === "practice" && (
                <a className={!canUseHoop || !unfinishedHoops.length ? "team-action" : undefined} href="#shared-practice-plan">View plan</a>
              )}
              {canUseHoop && (
                <button
                  type="button"
                  className={unfinishedHoops.length ? "primary" : undefined}
                  disabled={busy || dirty || !!pending}
                  onClick={() => setStation(selected)}
                >
                  Record at a hoop
                </button>
              )}
              {current!.kind === "game" &&
                current!.status === "draft" &&
                !canRecord &&
                can("sessions.record") && (
                  <p>
                    Only the assigned manager can record shots for this game.
                  </p>
                )}

              <details className="recovery-controls">
                <summary>Saved and unsaved entries</summary>
                <p>
                  Reload the last saved entries, or restore your unsaved entries
                  from this browser.
                </p>
                <div className="actions">
                  <button
                    type="button"
                    disabled={busy || !!pending}
                    onClick={() => {
                      if (
                        dirty &&
                        !window.confirm(
                          "Download your unsaved entries first. Replace them with the last saved entries? Cancel to keep editing.",
                        )
                      )
                        return;
                      void state(selected);
                    }}
                  >
                    Reload saved entries
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      download(
                        "teamstats-shared-session-recovery.json",
                        JSON.stringify(
                          { actor, team, base, draft, pending },
                          null,
                          2,
                        ),
                      )
                    }
                  >
                    Download unsaved entries
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isWorking || current!.status !== "draft"}
                    onClick={() => {
                      try {
                        const raw = sessionStorage.getItem(bufferKey);
                        if (!raw)
                          throw Error(
                            "No unsaved entries were found for this account.",
                          );
                        const saved = JSON.parse(raw);
                        if (
                          saved.actor !== actor ||
                          saved.team !== team ||
                          saved.session.id !== selected
                        )
                          throw Error(
                            "These unsaved entries belong to a different practice, game or account. Nothing was restored.",
                          );
                        const candidate = {
                          ...emptyLedger(),
                          sessions: [saved.session],
                        };
                        validateLedger(candidate);
                        change({ ...saved.session, clock: clockFor(reply) });
                        setReceipt(
                          "Unsaved entries restored. Save them to your team when ready.",
                        );
                      } catch (e) {
                        fail(e);
                      }
                    }}
                  >
                    Restore my unsaved entries
                  </button>
                </div>
              </details>
              {current!.kind === "game" &&
                (!withClock || !canRecord) &&
                reply && (
                  <div className="clock-strip">
                    <div>
                      <strong className="clock">
                        {formatClock(
                          clockSeconds(
                            clockFor(reply),
                            Math.max(clockNow, reply.receivedAt ?? clockNow),
                          ),
                        )}
                      </strong>
                      <small>
                        {current!.clock_period} · manager’s team clock reference
                      </small>
                    </div>
                    {current!.clock_user_id === actor &&
                      can("sessions.clock") && (
                        <div>
                          <div className="actions">
                            <button
                              type="button"
                              disabled={busy || !!pending}
                              onClick={() =>
                                void command(
                                  current!.clock_started_at
                                    ? "clock_stop"
                                    : "clock_start",
                                  null,
                                  {
                                    assignment_revision:
                                      current!.assignment_revision,
                                  },
                                  current!.id,
                                  current!.clock_revision,
                                )
                              }
                            >
                              {current!.clock_started_at
                                ? "Stop shared clock"
                                : "Start shared clock"}
                            </button>
                          </div>
                          <details>
                            <summary>Set shared clock</summary>
                            <label className="field">
                              Clock period
                              <input
                                value={clockPeriod}
                                onChange={(e) => setClockPeriod(e.target.value)}
                              />
                            </label>
                            <label className="field">
                              Shared clock seconds
                              <input
                                inputMode="numeric"
                                value={clockRemaining}
                                onChange={(e) =>
                                  setClockRemaining(e.target.value)
                                }
                              />
                            </label>
                            <button
                              type="button"
                              disabled={
                                busy ||
                                !!pending ||
                                !/^\d+$/.test(clockRemaining) ||
                                !Number.isSafeInteger(Number(clockRemaining))
                              }
                              onClick={() =>
                                void command(
                                  "clock_set",
                                  null,
                                  {
                                    assignment_revision:
                                      current!.assignment_revision,
                                    period: clockPeriod,
                                    seconds: Number(clockRemaining),
                                  },
                                  current!.id,
                                  current!.clock_revision,
                                )
                              }
                            >
                              Set stopped shared clock
                            </button>
                          </details>
                        </div>
                      )}
                  </div>
                )}
              {withClock ? (
                <>
                  {current!.status === "draft" && isWorking ? (
                    <>
                      <Tabs
                        items={
                          withClock.kind === "practice"
                            ? [
                                "Plan",
                                "Shooting",
                                ...(Object.keys(withClock.ft).length ||
                                withClock.plan.some((p) =>
                                  /free.throw conditioning/i.test(p.name),
                                )
                                  ? ["FT conditioning"]
                                  : []),
                                "Collection",
                                "Results",
                              ]
                            : ["Court", "Results"]
                        }
                        value={tab}
                        onChange={setTab}
                        label="Practice and shot-chart section"
                        labels={
                          canRecord ? { Court: "Record shots" } : undefined
                        }
                      />
                      {withClock.kind === "practice" ? (
                        <fieldset
                          className="entry-fields"
                          disabled={
                            busy ||
                            !!pending ||
                            (!canRecord && !can("sessions.manage"))
                          }
                        >
                          <Practice
                            shared
                            onOpenHoop={
                              canUseHoop && !dirty
                                ? () => setStation(selected)
                                : undefined
                            }
                            hoopNeedsSave={!!canUseHoop && dirty}
                            onAddActivity={
                              can("sessions.manage")
                                ? appendActivity
                                : undefined
                            }
                            canRecord={canRecord}
                            session={withClock}
                            onChange={change}
                            templates={templates}
                            tab={tab}
                            provenance="Team draft · not reviewed"
                          />
                        </fieldset>
                      ) : (
                        <>
                          {tab === "Court" ? (
                            <CaptureEntry
                              shared
                              session={withClock}
                              save={captureSave}
                              templates={templates}
                              blocked={busy || !!pending || !canRecord}
                              clockBlocked={
                                busy ||
                                !!pending ||
                                current!.clock_user_id !== actor ||
                                !can("sessions.clock")
                              }
                            />
                          ) : (
                            <ShotResults
                              session={withClock}
                              provenance="Team draft · not reviewed"
                            />
                          )}
                          {withClock.courtBox && (
                            <RecordedBox session={withClock} />
                          )}
                        </>
                      )}
                      <div className="shared-save">
                        <span>
                          {busy && pending?.action === "save"
                            ? "Saving draft…"
                            : dirty
                              ? "Unsaved changes"
                              : "Saved entries loaded"}
                        </span>
                        <button
                          type="button"
                          className="primary"
                          disabled={
                            !dirty ||
                            busy ||
                            !!pending ||
                            (!canRecord && !can("sessions.manage"))
                          }
                          onClick={() => void save(draft!)}
                        >
                          {busy && pending?.action === "save"
                            ? "Saving draft…"
                            : "Save team draft"}
                        </button>
                        <button
                          type="button"
                          disabled={
                            dirty ||
                            busy ||
                            !!pending ||
                            !canRecord ||
                            !!unfinishedHoops.length
                          }
                          onClick={() => void command("submit")}
                        >
                          Send for review
                        </button>
                        {!!unfinishedHoops.length && (
                          <p>
                            Finish and save {unfinishedHoops.join(", ")} before
                            sending this practice for review.
                          </p>
                        )}
                      </div>
                    </>
                  ) : withClock.kind === "practice" ? (
                    <Practice
                      shared
                      session={withClock}
                      onChange={() => {}}
                      templates={templates}
                      tab="Results"
                      provenance={
                        reply.document_scope === "accepted" ||
                        current!.status === "published"
                          ? "Published to team"
                          : "Not published"
                      }
                    />
                  ) : (
                    <ShotResults
                      session={withClock}
                      provenance={
                        reply.document_scope === "accepted" ||
                        current!.status === "published"
                          ? "Published to team"
                          : statusLabel(current!.status)
                      }
                    />
                  )}
                </>
              ) : (
                <Empty title="No entries available to you">
                  Your access lets you view this practice or game and its clock,
                  but not these entries.
                </Empty>
              )}
              {current!.kind === "practice" && <div className="actions">
                <a href={teamLink(team,"practice",current!.id)}>Link to this practice</a>
                <button type="button" onClick={()=>calendar(current!)}>Add practice date to calendar</button>
              </div>}
              {current!.kind === "practice" && (
                <PracticePlans
                  key={current!.id}
                  server={server}
                  builderPreview={isWorking && can("plans.manage") ? withClock?.plan : undefined}
                  onCopy={can("plans.manage") && can("sessions.manage") ? copied=>{
                    if(busy||pending||!navigationGuard.current())return;
                    setPlanCopy(copied);setTitle("Copy of "+current!.title);setDate(today);setSelected(null);
                    setDraft(null);setReply(null);setBase(null);setDirty(false);dirtyRef.current=false;
                  }:undefined}
                  team={team}
                  actor={actor}
                  practice={current!.id}
                  revision={current!.revision}
                  editable={can("plans.manage")}
                  dirty={dirty}
                  sessionBlocked={busy || !!pending}
                  builderAvailable={
                    isWorking ? !!draft?.plan.length : undefined
                  }
                  onDenied={onDenied}
                />
              )}
              {current!.status === "submitted" && can("sessions.review") && (
                <div className="actions">
                  <button
                    type="button"
                    disabled={busy || !!pending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Approve these saved entries and publish them to the team? Earlier published results will be kept.",
                        )
                      )
                        void command("review", null, { approve: true });
                    }}
                  >
                    Approve & publish
                  </button>
                  <button
                    type="button"
                    disabled={busy || !!pending}
                    onClick={() =>
                      void command("review", null, { approve: false })
                    }
                  >
                    Do not approve
                  </button>
                </div>
              )}
              {["published", "submitted", "rejected"].includes(
                current!.status,
              ) &&
                can("sessions.record") &&
                !current!.edit_requested_by && (
                  <button
                    type="button"
                    disabled={busy || !!pending}
                    onClick={() => void command("request_edit")}
                  >
                    Request a correction
                  </button>
                )}
              {current!.edit_requested_by &&
                can("sessions.reopen") &&
                (access.is_owner || current!.edit_requested_by !== actor) && (
                  <button
                    type="button"
                    disabled={busy || !!pending}
                    onClick={() => void command("reopen")}
                  >
                    Allow correction
                  </button>
                )}
              {can("sessions.manage") && (
                <details>
                  <summary>Assign recording staff</summary>
                  <p>
                    Choose existing team accounts with recording or clock
                    access. Changing the assignment stops the clock and ends the
                    previous recorder’s editing access.
                  </p>
                  <label className="field">
                    Recorder’s account code
                    <input
                      value={recorder}
                      onChange={(e) => setRecorder(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    Clock operator’s account code
                    <input
                      value={clockUser}
                      onChange={(e) => setClockUser(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy || !!pending || !recorder || !clockUser}
                    onClick={() =>
                      void command("assign", null, {
                        recorder_user_id: recorder,
                        clock_user_id: clockUser,
                        assignment_revision: current!.assignment_revision,
                      })
                    }
                  >
                    Assign recorder & clock operator
                  </button>
                </details>
              )}
              {can("sessions.manage") &&
                draft &&
                current!.status === "draft" && (
                  <details>
                    <summary>
                      {draft.kind === "practice"
                        ? "Add a tracked drill"
                        : "Add a game tracking rule"}
                    </summary>
                    <fieldset
                      disabled={busy || !!pending}
                      className="entry-fields"
                    >
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!templateName.trim() || !definition.trim())
                            return;
                          const t: Template = {
                            id: id(),
                            name: templateName.trim(),
                            kind: templateKind,
                            definition: definition.trim(),
                            version: 1,
                          };
                          change({
                            ...draft,
                            plan: [
                              ...draft.plan,
                              {
                                id: id(),
                                name: t.name,
                                minutes: "",
                                instructions: t.definition,
                                template: t,
                              },
                            ],
                          });
                          setTemplateName("");
                          setDefinition("");
                        }}
                      >
                        <label className="field">
                          Name
                          <input
                            required
                            value={templateName}
                            onChange={(e) => setTemplateName(e.target.value)}
                            maxLength={100}
                          />
                        </label>
                        <label className="field">
                          Type
                          <select
                            value={templateKind}
                            onChange={(e) =>
                              setTemplateKind(
                                e.target.value as Template["kind"],
                              )
                            }
                          >
                            <option value="count">Count</option>
                            <option value="makes">Makes / attempts</option>
                            <option value="timed">Timed event (seconds)</option>
                            <option value="note">Note</option>
                          </select>
                        </label>
                        <label className="field">
                          What counts?
                          <textarea
                            required
                            value={definition}
                            onChange={(e) => setDefinition(e.target.value)}
                            maxLength={4000}
                          />
                        </label>
                        <button type="submit">Add tracking rule</button>
                      </form>
                    </fieldset>
                  </details>
                )}
            </>
          )}
        </>
      )}
    </section>
  );
}
