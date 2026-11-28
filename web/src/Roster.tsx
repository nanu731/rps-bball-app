import { useEffect, useRef, useState } from "react";
import { entryError, id } from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";
import { parseRosterCsv, rosterDuplicate, type RosterImportRow } from "./roster-import.ts";
import { Empty, Notice, useUnsavedGuard } from "./ui.tsx";
import type { NavigationGuard } from "./ui.tsx";

type RosterPlayer = {
  id: string;
  display_name: string;
  number: string;
  version: number;
  first_name: string | null;
  last_name: string | null;
  photo: string | null;
};
type RosterReply = { can_edit: boolean; players: RosterPlayer[] };
type Draft = {
  id: string;
  version: number | null;
  first: string;
  last: string;
  number: string;
  photo: string | null;
};

async function preparePhoto(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw Error("Choose a JPEG, PNG or WebP photo under 8 MB.");
  const image = await createImageBitmap(file).catch(() => {
    throw Error("This photo could not be opened. Choose another image.");
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const context = canvas.getContext("2d");
    if (!context) throw Error("This browser could not prepare the photo.");
    const side = Math.min(image.width, image.height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 192, 192);
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192,
    );
    const jpeg = canvas.toDataURL("image/jpeg", 0.8);
    const prefix = "data:image/jpeg;base64,";
    if (!jpeg.startsWith(prefix) || jpeg.length - prefix.length > 65536)
      throw Error("This photo could not be prepared. Try a smaller image.");
    return jpeg.slice(prefix.length);
  } finally {
    image.close();
  }
}

export function Roster({
  server,
  team,
  onDenied,
  onSaved,
  actor,
  onPersonal,
  navigationGuard,
}: {
  server: CoreServer;
  team: string;
  onDenied: () => void;
  onSaved: () => Promise<void>;
  actor: string;
  onPersonal: () => void;
  navigationGuard: NavigationGuard;
}) {
  const [data, setData] = useState<RosterReply | null>(null);
  const [ownPlayer, setOwnPlayer] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [batch, setBatch] = useState<(RosterImportRow & { id: string })[] | null>(null);
  const [retiring, setRetiring] = useState<RosterPlayer | null>(null);
  const [importUnconfirmed, setImportUnconfirmed] = useState(false);
  const writing = useRef(false);
  const duplicate = !!draft && !!data && rosterDuplicate(draft, data.players.filter((p) => p.id !== draft.id));
  const original = data?.players.find(player => player.id === draft?.id);
  const changed = !!draft && (draft.first !== (original?.first_name ?? "") ||
    draft.last !== (original?.last_name ?? "") || draft.number !== (original?.number ?? "") ||
    draft.photo !== (original?.photo ?? null));
  useUnsavedGuard(navigationGuard, changed || !!batch, true);

  const fail = (problem: unknown) => {
    if (
      problem instanceof ServerError &&
      ["401", "403", "42501"].includes(problem.code)
    ) {
      setData(null);
      setDraft(null);
      setBatch(null);
      setRetiring(null);
      onDenied();
      return;
    }
    setError(entryError(problem));
  };
  const read = async () => {
    const result = await server.command<RosterReply>(team, "web_roster", {});
    if (typeof result?.can_edit !== "boolean" || !Array.isArray(result.players))
      throw Error("The roster could not be read. Try again.");
    setData(result);
    if (!result.can_edit) {
      setDraft(null);
      setBatch(null);
      setRetiring(null);
    }
    return result;
  };
  const reload = async () => {
    setBusy("Loading roster…");
    setError("");
    try {
      await read();
    } catch (problem) {
      fail(problem);
    } finally {
      setBusy("");
    }
  };
  useEffect(() => {
    let current = true;
    void reload();
    void server.rows<{player_id: string}>("team_player_accounts","player_id",{team_id:team,user_id:actor},"user_id")
      .then(rows=>{if(current)setOwnPlayer(rows[0]?.player_id??"");}).catch(()=>{if(current)setOwnPlayer("");});
    return ()=>{current=false;};
  }, [team, server, actor]);

  const edit = (player?: RosterPlayer) => {
    setError("");
    setMessage("");
    setDraft({
      id: player?.id ?? id(),
      version: player?.version ?? null,
      first: player?.first_name ?? "",
      last: player?.last_name ?? "",
      number: player?.number ?? "",
      photo: player?.photo ?? null,
    });
  };
  const save = async () => {
    if (!draft || !data?.can_edit || busy || writing.current) return;
    const first = draft.first.trim(),
      last = draft.last.trim(),
      number = draft.number.trim();
    if (!first || !last || !/^[0-9]{1,10}$/.test(number)) {
      setError("Enter a first name, last name and jersey number.");
      return;
    }
    writing.current = true;
    setBusy("Saving player…");
    setError("");
    setMessage("");
    try {
      const access = await server.access(team);
      try {
        const saved = await server.command<string>(
          team,
          "web_save_roster_player",
          {
            p_roster_id: draft.id,
            p_expected_version: draft.version,
            p_expected_access_revision: access.access_revision,
            p_first_name: first,
            p_last_name: last,
            p_jersey_number: number,
            p_photo: draft.photo,
          },
        );
        if (saved !== draft.id) throw new ServerError("response", true);
      } catch (problem) {
        if (!(problem instanceof ServerError && problem.uncertain))
          throw problem;
        const result = await read();
        if (
          !result.players.some(
            (p) =>
              p.id === draft.id &&
              p.version === (draft.version ?? 0) + 1 &&
              p.first_name === first &&
              p.last_name === last &&
              p.number === number &&
              p.photo === draft.photo,
          )
        )
          throw Error(
            "We could not confirm the save. Check the roster before trying again.",
          );
      }
      setDraft(null);
      setMessage(`${first} ${last} saved.`);
      await Promise.all([read(), onSaved()]);
    } catch (problem) {
      fail(problem);
    } finally {
      writing.current = false;
      setBusy("");
    }
  };

  async function importPlayers() {
    if (!batch || !data?.can_edit || writing.current || busy) return;
    writing.current = true;
    setBusy(importUnconfirmed ? "Checking import…" : "Importing roster…");
    setError("");
    setMessage("");
    const verify = async () => {
      const result = await read();
      return batch.every((row) => result.players.some((p) => p.id === row.id &&
        p.first_name === row.first && p.last_name === row.last && p.number === row.number));
    };
    try {
      if (importUnconfirmed) {
        if (!await verify()) {
          setError("Import is still unconfirmed. Check the roster before starting another import.");
          return;
        }
      } else {
        const access = await server.access(team);
        try {
          await server.command(team, "web_import_roster", {
            p_expected_access_revision: access.access_revision, p_players: batch,
          });
        } catch (problem) {
          if (!(problem instanceof ServerError && problem.uncertain)) throw problem;
          setImportUnconfirmed(true);
          if (!await verify()) {
            setError("Import is unconfirmed. Check the saved roster before importing again.");
            return;
          }
        }
      }
      setBatch(null);
      setImportUnconfirmed(false);
      setMessage(`${batch.length} players imported.`);
      await Promise.all([read(), onSaved()]);
    } catch (problem) {
      fail(problem);
    } finally {
      writing.current = false;
      setBusy("");
    }
  }

  async function retirePlayer() {
    if (!retiring || !data?.can_edit || writing.current || busy) return;
    writing.current = true;
    setBusy("Retiring player…");
    setError("");
    setMessage("");
    try {
      const access = await server.access(team);
      try {
        await server.command(team, "team_archive_roster", {
          p_roster_id: retiring.id, p_expected_version: retiring.version,
          p_expected_access_revision: access.access_revision,
        });
      } catch (problem) {
        if (!(problem instanceof ServerError && problem.uncertain)) throw problem;
        setRetiring(null);
        const result = await read();
        if (!result.can_edit || result.players.some((player) => player.id === retiring.id))
          throw Error("Retirement could not be confirmed. Refresh the roster before trying again.");
      }
      setRetiring(null);
      setDraft(null);
      setMessage(`${retiring.display_name} retired from the current roster. Past records are preserved.`);
      await Promise.all([read(), onSaved()]);
    } catch (problem) {
      fail(problem);
    } finally {
      writing.current = false;
      setBusy("");
    }
  }
  return (
    <section aria-labelledby="team-roster-heading">
      <div className="section-heading">
        <h2 id="team-roster-heading">Roster</h2>
        {data?.can_edit && (
          <button
            type="button"
            className="primary"
            disabled={!!busy || !!draft || !!batch || !!retiring}
            onClick={() => edit()}
          >
            Add player
          </button>
        )}
      </div>
      {error && (
        <Notice error>
          {error}
          <button type="button" disabled={!!busy} onClick={() => void reload()}>
            Refresh roster
          </button>
        </Notice>
      )}
      {(busy || message) && (
        <p role="status" className={busy ? "muted" : "receipt"}>
          {busy || message}
        </p>
      )}
      {data?.can_edit && !draft && !retiring && (
        <details>
          <summary>Add players from a CSV file</summary>
          <p>Include first_name, last_name, and jersey_number in that order. Review up to 40 new players before saving.</p>
          <label className="field">
            Choose roster CSV
            <input type="file" accept=".csv,text/csv" disabled={!!busy || !!batch} onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              setBusy("Preparing roster preview…");
              setError("");
              try {
                if (file.size > 65536) throw Error("Choose a CSV file under 64 KB.");
                setBatch(parseRosterCsv(await file.text()).map((row) => ({ ...row, id: id() })));
              } catch (problem) {
                fail(problem);
              } finally {
                setBusy("");
              }
            }} />
          </label>
          {batch && <>
            <h3>Review new players</h3>
            <ul>{batch.map((row) => <li key={row.id}>
              #{row.number} {row.first} {row.last}
              {rosterDuplicate(row, [...data.players, ...batch.filter((p) => p.id !== row.id)
                .map((p) => ({ display_name: p.first + " " + p.last, number: p.number }))]) &&
                <strong> · Possible duplicate name or jersey</strong>}
              <button type="button" disabled={!!busy || importUnconfirmed}
                aria-label={`Remove ${row.first} ${row.last} from import preview`}
                onClick={() => setBatch(batch.length > 1 ? batch.filter((player) => player.id !== row.id) : null)}>
                Remove from preview
              </button>
            </li>)}</ul>
            <div className="actions">
              <button type="button" className="primary" disabled={!!busy} onClick={() => void importPlayers()}>
                {importUnconfirmed ? "Check saved roster" : `Import ${batch.length} reviewed players`}
              </button>
              <button type="button" disabled={!!busy} onClick={() => { setBatch(null); setImportUnconfirmed(false); }}>
                Close preview
              </button>
            </div>
          </>}
        </details>
      )}
      {retiring && data?.can_edit && <div className="create-form">
        <h3>Remove {retiring.display_name} from the current roster?</h3>
        <p>The player will leave the current roster. Saved games and practices keep their original player records.</p>
        <div className="actions">
          <button type="button" className="primary" disabled={!!busy} onClick={() => void retirePlayer()}>Remove from current roster</button>
          <button type="button" disabled={!!busy} onClick={() => setRetiring(null)}>Cancel</button>
        </div>
      </div>}
      {draft && !retiring && data?.can_edit && (
        <form
          className="create-form roster-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h3>{draft.version === null ? "Add player" : "Edit player"}</h3>
          {!!draft.version &&
            data.players.some(
              (p) => p.id === draft.id && p.first_name === null,
            ) && (
              <p>
                Saved name:{" "}
                {data.players.find((p) => p.id === draft.id)?.display_name}
              </p>
            )}
          <fieldset disabled={!!busy} className="entry-fields">
            <div className="field-grid">
              <label className="field">
                First name
                <input
                  required
                  maxLength={49}
                  value={draft.first}
                  onChange={(event) =>
                    setDraft({ ...draft, first: event.target.value })
                  }
                />
              </label>
              <label className="field">
                Last name
                <input
                  required
                  maxLength={50}
                  value={draft.last}
                  onChange={(event) =>
                    setDraft({ ...draft, last: event.target.value })
                  }
                />
              </label>
              <label className="field">
                Jersey number
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{1,10}"
                  maxLength={10}
                  value={draft.number}
                  onChange={(event) =>
                    setDraft({ ...draft, number: event.target.value })
                  }
                />
              </label>
            </div>
            <label className="field">
              Profile photo (optional)
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  setBusy("Preparing photo…");
                  setError("");
                  try {
                    setDraft({ ...draft, photo: await preparePhoto(file) });
                  } catch (problem) {
                    fail(problem);
                  } finally {
                    setBusy("");
                  }
                }}
              />
            </label>
            {draft.photo && (
              <div className="actions roster-photo-preview">
                <img
                  className="roster-avatar"
                  src={`data:image/jpeg;base64,${draft.photo}`}
                  alt="Selected profile photo"
                />
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, photo: null })}
                >
                  Remove photo
                </button>
              </div>
            )}
            {duplicate && <Notice>A player already has this name or jersey number. Check the roster before saving.</Notice>}
            <div className="actions">
              <button type="submit" className="primary">
                {busy === "Saving player…" ? busy : duplicate ? "Save player anyway" : "Save player"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setError("");
                }}
              >
                Cancel
              </button>
              {draft.version !== null && <button type="button" className="quiet-action" onClick={() => {
                const player = data.players.find(player => player.id === draft.id);
                if (player) { setRetiring(player); setError(""); setMessage(""); }
              }}>Remove from current roster</button>}
            </div>
          </fieldset>
        </form>
      )}
      {data &&
        (data.players.length === 0 ? (
          <Empty title="No players yet">
            {data.can_edit
              ? "Use Add player to start the roster."
              : "Players will appear here when a coach adds them."}
          </Empty>
        ) : (
          <ul className="ledger-rows roster-list">
            {data.players.map((player) => (
              <li className="roster-row" key={player.id}>
                {player.photo ? (
                  <img
                    className="roster-avatar"
                    src={`data:image/jpeg;base64,${player.photo}`}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <span className="roster-avatar" aria-hidden="true">
                    {player.display_name.trim()[0]?.toUpperCase()}
                  </span>
                )}
                <strong>{player.display_name}</strong>
                <span className="roster-number">#{player.number}</span>
                {player.id===ownPlayer && <button type="button" onClick={onPersonal}>My stats</button>}
                {data.can_edit && (
                  <div className="actions"><button
                    type="button"
                    aria-label={`Edit ${player.display_name}`}
                    disabled={!!busy || !!draft || !!batch || !!retiring}
                    onClick={() => edit(player)}
                  >
                    Edit
                  </button></div>
                )}
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
