import { useRef, useState } from "react";
import {
  emptyLedger,
  entryError,
  id,
  validateLedger,
  type Observation,
  type Session,
} from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";
import { SpotShooting, isSpotObservation } from "./SpotShooting.tsx";
import { download } from "./ui.tsx";
import { isShootingFinished, parseShootingHoop, shootingFormats, shootingHoop, shootingHoopLabel, type ShootingOccurrence } from "./practice-shooting.ts";

type Batch = {
  hoop: string;
  expected: number;
  rows: Observation[];
  operation: string;
  sent: boolean;
  shareOnSave?: boolean;
};

export function SharedSpotRecorder({
  session,
  server,
  team,
  canManage,
  shareOnSave,
  claims,
  actor,
  revision,
  initialHoop,
  occurrence,
  storageKey,
  back,
  refresh,
}: {
  session: Session;
  server: CoreServer;
  team: string;
  canManage: boolean;
  shareOnSave: boolean;
  claims?: Record<string, boolean>;
  actor: string;
  revision: number;
  initialHoop?: string;
  occurrence?: ShootingOccurrence;
  storageKey: string;
  back: () => void;
  refresh: () => Promise<void>;
}) {
  const [batch, setBatch] = useState<Batch | null>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const value = JSON.parse(raw) as Batch;
      if (
        !value ||
        typeof value.hoop !== "string" ||
        parseShootingHoop(value.hoop)?.key !== value.hoop ||
        typeof value.operation !== "string" ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
          value.operation,
        ) ||
        !Number.isSafeInteger(value.expected) ||
        value.expected < 0 ||
        typeof value.sent !== "boolean" ||
        (value.shareOnSave !== undefined && typeof value.shareOnSave !== "boolean") ||
        !Array.isArray(value.rows) ||
        !value.rows.length || value.rows.length > 100 ||
        value.rows.some(
          (row) =>
            !row ||
            !row.template ||
            !isSpotObservation(row) ||
            typeof row.note !== "string" ||
            row.note.split(" · ")[0] !== value.hoop ||
            !row.values ||
            typeof row.values !== "object" ||
            Array.isArray(row.values),
        )
      )
        throw Error();
      const known = new Set(session.observations.map((o) => o.id));
      validateLedger({
        ...emptyLedger(),
        sessions: [
          {
            ...session,
            observations: [
              ...session.observations,
              ...value.rows.filter((o) => !known.has(o.id)),
            ],
          },
        ],
      });
      return value;
    } catch {
      return { hoop: "", expected: 0, rows: [], operation: "", sent: true };
    }
  });
  const requested = initialHoop ?? shootingHoop("Hoop 1", 1, occurrence);
  const [opened] = useState(() => parseShootingHoop(batch?.hoop || requested));
  const [resume, setResume] = useState(() =>
    batch?.operation && batch.hoop !== requested ? parseShootingHoop(requested) : undefined,
  );
  const [drill, setDrill] = useState(opened?.drill);
  const [backupStarted, setBackupStarted] = useState(false);
  const focusStation = useRef(false);
  const [hoop, setHoop] = useState(opened?.hoop ?? "Hoop 1");
  const [run, setRun] = useState(opened?.run ?? 1);
  const [busy, setBusy] = useState(false),
    gate = useRef(false);
  const [notice, setNotice] = useState("");
  const key = shootingHoop(hoop, run, drill);
  const stationLabel = shootingHoopLabel(key);
  const anotherRecorder = claims?.[key] === false;
  const confirmed = session.observations.filter(
    (o) => isSpotObservation(o) && o.note.split(" · ")[0] === key,
  );
  const known = new Set(session.observations.map((o) => o.id));
  const local = batch?.rows.filter((o) => !known.has(o.id)) ?? [];
  const displayed = {
    ...session,
    observations: [...session.observations, ...local],
  };
  function keep(value: Batch | null) {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
    setBatch(value);
  }
  function record(next: Session): string | void {
    if (gate.current || batch?.sent || anotherRecorder)
      return "Check the hoop’s save or assignment before recording more changes.";
    const added = next.observations.slice(displayed.observations.length);
    if (!added.length) return;
    try {
      const pending = {
        hoop: key,
        expected: batch?.expected ?? confirmed.length,
        operation: batch?.operation ?? id(),
        shareOnSave: batch ? batch.shareOnSave === true : shareOnSave,
        sent: false,
        rows: [...(batch?.rows ?? []), ...added],
      };
      if (pending.rows.length > 100) throw Error("This hoop has 100 held entries. Save them before recording more.");
      keep(pending);
      setNotice(navigator.onLine ? "" : "Offline. Entries held for this account on this tab.");
      if (!batch && !confirmed.length && navigator.onLine) void save(pending);
    } catch (e) {
      const message = entryError(e);
      setNotice(message);
      return message;
    }
  }
  function continueToRequested() {
    if (!resume) return "";
    focusStation.current = true;
    setDrill(resume.drill);
    setHoop(resume.hoop);
    setRun(resume.run);
    setResume(undefined);
    return " Continuing to " + shootingHoopLabel(resume.key) + ".";
  }
  async function useSavedHoop() {
    if (gate.current || !window.confirm(
      "Clear the entries on this tab after the team’s saved hoop loads?",
    )) return;
    gate.current = true;
    setBusy(true);
    try {
      await refresh();
      keep(null);
      focusStation.current = true;
      setNotice("Team’s saved hoop loaded." + continueToRequested());
    } catch (error) {
      setNotice(entryError(error));
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  async function save(pending: Batch) {
    if (gate.current) return;
    gate.current = true;
    setBusy(true);
    try {
      if (!navigator.onLine) {
        setNotice("Offline. Entries are held here. Reconnect and check this hoop before sending.");
        return;
      }
      type Receipt = { operation_id: string; session: { id: string; updated_at?: string }; count: number };
      let receipt = pending.sent ? await server.command<Receipt | null>(team, "web_session_receipt", {
        p_operation_id: pending.operation,
      }) : null;
      if (!receipt) {
        const state = await server.command<{
          session: { id: string; status: string }; document_scope: string;
          document: { session: Session } | null; spot_hoops?: Record<string, boolean>;
        }>(team, "web_session_state", { p_session_id: session.id });
        const count = state.document?.session.observations.filter(
          (row) => isSpotObservation(row) && row.note.split(" · ")[0] === pending.hoop).length;
        const owner = state.spot_hoops?.[pending.hoop];
        if (state.session.id !== session.id || (!pending.shareOnSave && state.session.status !== "draft") ||
            state.document_scope !== "working" || count !== pending.expected ||
            (pending.expected === 0 ? owner === false : owner !== true))
          throw Error("This hoop changed or is no longer yours. Entries remain on this tab for recovery.");
        keep({ ...pending, sent: true });
        receipt = await server.command<Receipt>(team, pending.shareOnSave === true ? "web_save_shared_spot_hoop" : "web_save_spot_hoop", {
          p_session_id: session.id, p_hoop: pending.hoop, p_expected_count: pending.expected,
          p_observations: pending.rows, p_command_id: pending.operation,
        });
      }
      if (
        receipt?.operation_id !== pending.operation ||
        receipt.session?.id !== session.id ||
        receipt.count !== pending.expected + pending.rows.length
      )
        throw Error("Save could not be confirmed. Try saving again.");
      await refresh();
      keep(null);
      const savedAt = receipt.session.updated_at ? Date.parse(receipt.session.updated_at) : NaN;
      const when = Number.isFinite(savedAt) ? " · " + new Date(savedAt).toLocaleTimeString() : "";
      const saved = pending.expected === 0 && !resume
        ? stationLabel + " is ready. Record shots on the coach’s call."
        : stationLabel + (pending.shareOnSave ? " saved to practice" : " saved to staff draft") + when + ".";
      setNotice(saved + continueToRequested());
    } catch (e) {
      if (e instanceof ServerError && ["401", "403", "42501", "account_changed"].includes(e.code)) {
        try { await refresh(); } catch { /* The practice loader handles denied access. */ }
      }
      if (
        pending.expected === 0 &&
        e instanceof ServerError &&
        ["42501", "PT409", "409"].includes(e.code)
      ) {
        setNotice(
          "This hoop could not be claimed. Your group selection is still on this tab. Open Recover hoop entries to download it or clear the local copy and reload the team’s hoop." +
            (canManage
              ? " For a handoff, choose Change hoop recorder after reloading."
              : ""),
        );
      } else if (e instanceof ServerError && e.code === "PGRST202") {
        setNotice("Shared hoop recording is unavailable. Your entries are kept in this tab. Retry saving once recording is available.");
      } else setNotice(entryError(e));
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  async function takeOver() {
    if (
      !canManage ||
      gate.current ||
      batch ||
      !confirmed.length ||
      !window.confirm(
        "Take over " +
          key +
          "? Ask the other manager to save their shots first. Only you will be able to save new entries at this hoop.",
      )
    )
      return;
    setBusy(true);
    gate.current = true;
    try {
      const receipt = await server.command<{
        session_id: string;
        hoop: string;
        recorder_user_id: string;
      }>(team, "web_take_over_spot_hoop", {
        p_session_id: session.id,
        p_hoop: key,
        p_expected_revision: revision,
      });
      if (
        receipt?.session_id !== session.id ||
        receipt.hoop !== key ||
        receipt.recorder_user_id !== actor
      )
        throw Error(
          "Handoff could not be confirmed. Reload the practice before continuing.",
        );
      await refresh();
      setNotice("You’re recording at " + stationLabel + ".");
    } catch (e) {
      if (e instanceof ServerError && ["PT409", "409"].includes(e.code)) {
        try {
          await refresh();
          setNotice(
            "This practice changed. Check the latest entries, then try the handoff again.",
          );
        } catch (refreshError) {
          setNotice(entryError(refreshError));
        }
      } else setNotice(entryError(e));
    } finally {
      setBusy(false);
      gate.current = false;
    }
  }
  if (batch && !batch.operation)
    return (
      <section>
        <h2>Hoop draft needs recovery</h2>
        <p>The saved copy in this tab could not be opened.</p>
        <button disabled={busy} onClick={() => {
          try {
            const raw = sessionStorage.getItem(storageKey);
            if (raw === null) throw Error("No local copy could be read.");
            download("hoop-draft.json", raw);
            setBackupStarted(true);
            setNotice("Keep the downloaded copy before using the team’s saved hoop.");
          } catch (error) {
            setNotice(entryError(error));
          }
        }}>
          Download saved copy
        </button>
        {backupStarted && <button disabled={busy} onClick={() => void useSavedHoop()}>
          Use team’s saved hoop
        </button>}
        <button disabled={busy} onClick={back}>Back to practice</button>
        <p role="status">{busy ? "Loading the team’s saved hoop…" : notice}</p>
      </section>
    );
  const stations = session.observations.filter(isSpotObservation)
    .flatMap((o) => {
      const parsed = parseShootingHoop(o.note);
      return parsed && (drill ? parsed.drill?.id === drill.id : !parsed.drill) ? [parsed] : [];
    });
  const runs = [...new Set([1, run, ...stations.map((station) => station.run)])].sort((a, b) => a - b);
  const highest = Math.min(99, Math.max(3, Number(hoop.slice(5)), ...stations.map((station) => Number(station.hoop.slice(5)))));
  const latest = runs.at(-1)!;
  const completed = session.observations.some(
    (o) => o.template.id.endsWith("daa02") &&
      o.note === shootingHoop(hoop, latest, drill) && isShootingFinished(o.note, o.values.count),
  );
  const stationStarted = displayed.observations.some((o) => isSpotObservation(o) && o.note === key);
  return (
    <section className="shared-shooting">
      <button type="button" className="back" disabled={busy} onClick={back}>
        Back to practice
      </button>
      <header className="station-heading"><h2 tabIndex={-1} ref={(heading) => {
        if (heading && focusStation.current) {
          focusStation.current = false;
          heading.focus();
        }
      }}>{session.title}</h2>
      {drill && <p>{shootingFormats[drill.format].title} · Activity {session.plan.findIndex((row) => row.id === drill.id) + 1}</p>}
      </header>
      {resume && <p>
        Check {stationLabel} before opening {shootingHoopLabel(resume.key)}.
        Your held changes stay with {stationLabel}.
      </p>}
      <details className="station-setup" open={!stationStarted || anotherRecorder || Boolean(batch?.sent)}>
        <summary>Recording station · {stationLabel}</summary>
        <fieldset className="entry-fields" disabled={!!batch || busy}>
          <label>
            Hoop{" "}
            <select
              value={hoop}
              onChange={(e) => {
                setHoop(e.target.value);
                setNotice("");
              }}
            >
              {Array.from(
                { length: Math.min(99, highest + 1) },
                (_, i) => "Hoop " + (i + 1),
              ).map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
          {!drill && (runs.length > 1 || completed) && (
            <label>
              Drill run{" "}
              <select
                value={run}
                onChange={(e) => {
                  setRun(Number(e.target.value));
                  setNotice("");
                }}
              >
                {runs.map((n) => (
                  <option key={n} value={n}>
                    Run {n}
                  </option>
                ))}
                {completed && <option value={latest + 1}>Repeat drill</option>}
              </select>
            </label>
          )}
        </fieldset>
        {canManage && claims?.[key] !== true && confirmed.length > 0 && (
          <details>
            <summary>Change hoop recorder</summary>
            <button
              type="button"
              disabled={busy || !!batch}
              onClick={() => void takeOver()}
            >
              Take over this hoop
            </button>
          </details>
        )}
        {batch && !busy && (
          <details>
            <summary>Recover hoop entries</summary>
            <button
              onClick={() =>
                download("hoop-entries.json", JSON.stringify(batch, null, 2))
              }
            >
              Download entries
            </button>
            <button onClick={() => void useSavedHoop()}>
              Clear local copy and reload
            </button>
          </details>
        )}
      </details>
      {anotherRecorder && (
        <p>
          Another manager is recording at this hoop.
          {canManage
            ? " To switch recorders, use Change hoop recorder."
            : " Choose your hoop to record."}
        </p>
      )}
      <fieldset
        disabled={busy || batch?.sent || anotherRecorder}
        className="entry-fields"
      >
        <SpotShooting
          key={key}
          hoopKey={key}
          session={displayed}
          onChange={record}
        />
      </fieldset>
      <div className="capture-save capture-recovery">
      <p role="status">
        {busy ? "Checking the hoop with the team…" : notice || (batch?.sent ? "Confirm the last save before recording more shots." :
          confirmed.length ? `Last confirmed hoop activity ${new Date(confirmed.at(-1)!.at).toLocaleString()}.` : "")}
      </p>
        {batch && <p>{shootingHoopLabel(batch.hoop)} · {batch.rows.length} {batch.rows.length === 1 ? "change" : "changes"} held on this tab.</p>}
      <button
        type="button"
        className="primary"
        aria-disabled={!batch || busy}
        onClick={() => { if (batch && !busy) void save(batch); }}
      >
        {busy ? "Saving…" : batch?.sent ? "Check hoop save" : "Save hoop to practice"}
      </button>
      </div>
    </section>
  );
}
