import { useEffect, useRef, useState } from "react";
import { id } from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";
import { readPreference, rememberPreference } from "./team-tools.ts";

import { useUnsavedGuard, type NavigationGuard } from "./ui.tsx";

type Post = { id: string; title: string; message: string; posted_at: string; revision?: number;
  pinned?: boolean; remind_on?: string | null; can_edit?: boolean };
type Change = { post: Post; action: "edit" | "pin" | "unpin" | "withdraw"; operation: string };
const stamp = (post: Post) => post.id + ":" + (post.revision ?? 1);
type Feed = { can_post: boolean; posts: Post[] };
type Props = {
  server: CoreServer;
  team: string;
  actor: string;
  navigationGuard: NavigationGuard;
  onDenied: () => void;
};

function denied(error: unknown) {
  return (
    error instanceof ServerError &&
    ["401", "403", "42501", "account_changed"].includes(error.code)
  );
}

export function Announcements({
  server,
  team,
  actor,
  navigationGuard,
  onDenied,
}: Props) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [pendingID, setPendingID] = useState("");
  const [saving, setSaving] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const onDeniedRef = useRef(onDenied);
  onDeniedRef.current = onDenied;
  const [remindOn, setRemindOn] = useState("");
  const [editing, setEditing] = useState<Change | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const changeForm = useRef<HTMLFormElement>(null);
  useEffect(() => { if (editing) changeForm.current?.focus(); }, [editing?.operation]);
  const key = `teamstats-announcements:${server.namespace}:${actor}:${team}`;
  const [seen, setSeen] = useState(() => readPreference(key + ":read").split(","));
  const [reminders, setReminders] = useState(() => readPreference(key + ":reminders") === "on");
  const posts = feed?.posts ?? [];
  const newest = posts.reduce<Post | undefined>((latest, post) =>
    !latest || Date.parse(post.posted_at) > Date.parse(latest.posted_at) ? post : latest, undefined);
  const featured = posts.slice(0, 1);
  if (newest && newest.id !== featured[0]?.id) featured.push(newest);
  const unread = posts.filter((post) => !seen.includes(stamp(post)));
  const today = new Date().toLocaleDateString("en-CA");
  const due = reminders ? unread.filter((post) => post.remind_on && post.remind_on <= today) : [];
  useUnsavedGuard(navigationGuard, Boolean(title || message || pendingID || editing));
  const writing = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setIssue("");
    server
      .command<Feed>(team, "web_announcements", {})
      .then((next) => {
        if (current) setFeed(next);
      })
      .catch((error) => {
        if (!current) return;
        setFeed(null);
        if (denied(error)) onDeniedRef.current();
        else
          setIssue("Announcements couldn’t be loaded. Refresh to try again.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [server, team, refresh]);

  async function post() {
    if (writing.current) return;
    if (!title.trim() || !message.trim()) {
      setIssue("Enter a title and message.");
      return;
    }
    const postID = pendingID || id();
    writing.current = true;
    setSaving(true);
    setPendingID(postID);
    setIssue("");
    try {
      await server.command(team, "web_post_announcement", {
        p_id: postID,
        p_title: title.trim(),
        p_message: message.trim(),
      });
      if (!mounted.current) return;
      setTitle("");
      setMessage("");
      setPendingID("");
      setComposing(false);
      setReceipt("Announcement posted to the team.");
      setRefresh((count) => count + 1);
    } catch (error) {
      if (!mounted.current) return;
      if (denied(error)) {
        setFeed(null);
        onDeniedRef.current();
      } else if (error instanceof ServerError && !error.uncertain) {
        setPendingID("");
        setIssue(error.message);
      } else {
        setIssue(
          "We couldn’t confirm the post. Retry this same announcement to check and finish posting.",
        );
      }
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  function beginChange(post: Post, action: Change["action"]) {
    setIssue("");
    setReceipt("");
    setTitle(action === "edit" ? post.title : "");
    setMessage(action === "edit" ? post.message : "");
    setRemindOn(action === "edit" ? post.remind_on ?? "" : "");
    setEditing({ post, action, operation: id() });
  }

  async function saveChange() {
    if (!editing || writing.current) return;
    const { post, action, operation } = editing;
    if (action === "edit" && (!title.trim() || !message.trim())) {
      setIssue("Enter a title and message.");
      return;
    }
    writing.current = true;
    setSaving(true);
    setIssue("");
    try {
      let revision = unconfirmed ? await server.command<number | null>(team,
        "web_announcement_change_receipt", { p_operation_id: operation }) : null;
      if (revision === null) revision = await server.command<number>(team, "web_change_announcement", {
        p_post_id: post.id, p_operation_id: operation, p_expected_revision: post.revision,
        p_action: action, p_title: action === "edit" ? title.trim() : null,
        p_message: action === "edit" ? message.trim() : null, p_remind_on: action === "edit" ? remindOn || null : null,
      });
      if (revision !== (post.revision ?? 1) + 1) throw new ServerError("response", true);
      if (!mounted.current) return;
      setEditing(null);
      setTitle("");
      setMessage("");
      setRemindOn("");
      setUnconfirmed(false);
      setReceipt(action === "edit" ? "Announcement updated." : action === "withdraw" ? "Announcement withdrawn."
        : action === "pin" ? "Announcement pinned." : "Announcement unpinned.");
      setRefresh((count) => count + 1);
    } catch (problem) {
      if (!mounted.current) return;
      if (denied(problem)) {
        setFeed(null);
        onDeniedRef.current();
      } else if (problem instanceof ServerError && !problem.uncertain) {
        setUnconfirmed(false);
        if (["PT409", "409", "40001"].includes(problem.code)) {
          try {
            const next = await server.command<Feed>(team, "web_announcements", {});
            if (!mounted.current) return;
            setFeed(next);
            const current = next.posts.find((entry) => entry.id === post.id && entry.can_edit);
            setEditing(current ? { post: current, action, operation: id() } : null);
            if (!current) { setTitle(""); setMessage(""); setRemindOn(""); }
            setIssue(current ? "The announcement changed. The current version is above. Review it before saving your changes."
              : "The announcement is no longer editable.");
          } catch (readError) {
            if (denied(readError)) onDeniedRef.current();
            else setIssue("The announcement changed. Close this action and refresh the announcements before retrying.");
          }
        } else setIssue(action === "pin" && problem.code === "22023" ?
          "Only five announcements can be pinned. Unpin one before pinning another." : problem.message);
      } else {
        setUnconfirmed(true);
        setIssue("The change is unconfirmed. Check the same request before making another change.");
      }
    } finally {
      writing.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <section aria-label="Announcements">
      <div className="section-heading">
        <h2>Announcements</h2>
        <button
          type="button"
          disabled={loading || saving}
          onClick={() => setRefresh(refresh + 1)}
        >
          Refresh announcements
        </button>
      </div>
      {loading && <p role="status">Loading announcements…</p>}
      {issue && <p role="alert">{issue}</p>}
      {receipt && <p role="status">{receipt}</p>}
      {feed && (
        <>
          {feed.posts.length === 0 && <p>No team announcements yet.</p>}
          <div className="actions">
            <label><input type="checkbox" checked={reminders} onChange={(e) => {
              const enabled = e.target.checked;
              setReminders(enabled);
              rememberPreference(key + ":reminders", enabled ? "on" : "off");
            }} /> Show due reminders when I open announcements on this browser</label>
            {unread.length > 0 && <span role="status">{unread.length} unread</span>}
          </div>
          {due.length > 0 && <ul aria-label="Due announcement reminders">
            {due.map((post) => <li key={post.id}>{post.title} · reminder due</li>)}
          </ul>}
          {(expanded ? posts : featured).map((p) => (
            <article key={p.id}>
              <h3 style={{ overflowWrap: "anywhere" }}>{p.title}</h3>
              {p.pinned && <p>Pinned</p>}
              {p.remind_on && <p>Reminder date <time dateTime={p.remind_on}>{p.remind_on}</time></p>}
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {p.message}
              </p>
              <time dateTime={p.posted_at}>
                {new Date(p.posted_at).toLocaleString()}
              </time>
              <div className="actions">
                {unread.includes(p) && <button type="button" onClick={() => {
                  const updated = [stamp(p), ...seen].slice(0, 60);
                  setSeen(updated);
                  rememberPreference(key + ":read", updated.join(","));
                }}>Mark as read</button>}
                {p.can_edit && !composing && !editing && <>
                  <button type="button" onClick={() => beginChange(p, "edit")}>Edit announcement</button>
                  <button type="button" onClick={() => beginChange(p, p.pinned ? "unpin" : "pin")}>{p.pinned ? "Unpin" : "Pin"}</button>
                  <button type="button" onClick={() => beginChange(p, "withdraw")}>Withdraw</button>
                </>}
              </div>
            </article>
          ))}
          {posts.length > featured.length && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show latest" : "Earlier announcements"}
            </button>
          )}
          {editing && <form ref={changeForm} tabIndex={-1} className="create-form" onSubmit={(e) => { e.preventDefault(); void saveChange(); }}>
            <h3>{editing.action === "edit" ? "Edit announcement" :
              `${editing.action[0].toUpperCase()}${editing.action.slice(1)} ${editing.post.title}?`}</h3>
            {editing.action === "withdraw" && <p>This announcement will leave the team feed.</p>}
            <fieldset className="entry-fields" disabled={saving}>
              {editing.action === "edit" && <>
                <label className="field">Title<input maxLength={120} required readOnly={unconfirmed}
                  value={title} onChange={(e) => setTitle(e.target.value)} /></label>
                <label className="field">Message<textarea maxLength={3000} required readOnly={unconfirmed}
                  value={message} onChange={(e) => setMessage(e.target.value)} /></label>
                <label className="field">Reminder date (optional)<input type="date" readOnly={unconfirmed}
                  value={remindOn} onChange={(e) => setRemindOn(e.target.value)} /></label>
              </>}
              <div className="actions">
                <button className="primary">{unconfirmed ? "Check announcement change" : editing.action === "edit" ?
                  "Save announcement" : "Confirm " + editing.action}</button>
                {!unconfirmed && <button type="button" onClick={() => {
                  setEditing(null); setTitle(""); setMessage(""); setRemindOn(""); setIssue("");
                }}>Cancel</button>}
              </div>
            </fieldset>
          </form>}
          {feed.can_post && !editing &&
            (composing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void post();
                }}
              >
                <label className="field">
                  Title
                  <input
                    autoFocus
                    required
                    maxLength={120}
                    readOnly={!!pendingID}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  Message
                  <textarea
                    required
                    maxLength={3000}
                    readOnly={!!pendingID}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </label>
                <div className="actions">
                  <button className="primary" disabled={saving}>
                    {saving
                      ? "Posting…"
                      : pendingID
                        ? "Retry this post"
                        : "Post to team"}
                  </button>
                  {!pendingID && (
                    <button
                      type="button"
                      onClick={() => {
                        setTitle("");
                        setMessage("");
                        setIssue("");
                        setComposing(false);
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setReceipt("");
                  setComposing(true);
                }}
              >
                Post announcement
              </button>
            ))}
        </>
      )}
    </section>
  );
}
