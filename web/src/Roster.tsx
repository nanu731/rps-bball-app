import { useEffect, useState } from "react";
import { entryError, id } from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";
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
  useUnsavedGuard(navigationGuard, !!draft);

  const fail = (problem: unknown) => {
    if (
      problem instanceof ServerError &&
      ["401", "403", "42501"].includes(problem.code)
    ) {
      setData(null);
      setDraft(null);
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
    if (!result.can_edit) setDraft(null);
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
    void server.rows<{player_id: string}>("team_player_accounts","player_id",{team_id:team,user_id:actor})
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
    if (!draft || !data?.can_edit || busy) return;
    const first = draft.first.trim(),
      last = draft.last.trim(),
      number = draft.number.trim();
    if (!first || !last || !/^[0-9]{1,10}$/.test(number)) {
      setError("Enter a first name, last name and jersey number.");
      return;
    }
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
      setBusy("");
    }
  };
  return (
    <section aria-labelledby="team-roster-heading">
      <div className="section-heading">
        <h2 id="team-roster-heading">Roster</h2>
        {data?.can_edit && (
          <button
            type="button"
            className="primary"
            disabled={!!busy || !!draft}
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
      {draft && data?.can_edit && (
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
            <div className="actions">
              <button type="submit" className="primary">
                {busy === "Saving player…" ? busy : "Save player"}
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
                  <button
                    type="button"
                    aria-label={`Edit ${player.display_name}`}
                    disabled={!!busy || !!draft}
                    onClick={() => edit(player)}
                  >
                    Edit
                  </button>
                )}
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}
