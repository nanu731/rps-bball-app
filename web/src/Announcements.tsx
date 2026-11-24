import { useEffect, useRef, useState } from "react";
import { id } from "./domain.ts";
import { CoreServer, ServerError } from "./server.ts";

import { useUnsavedGuard, type NavigationGuard } from "./ui.tsx";

type Post = { id: string; title: string; message: string; posted_at: string };
type Feed = { can_post: boolean; posts: Post[] };
type Props = {
  server: CoreServer;
  team: string;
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
  useUnsavedGuard(navigationGuard, Boolean(title || message || pendingID));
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
          {(expanded ? feed.posts : feed.posts.slice(0, 1)).map((p) => (
            <article key={p.id}>
              <h3 style={{ overflowWrap: "anywhere" }}>{p.title}</h3>
              <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {p.message}
              </p>
              <time dateTime={p.posted_at}>
                {new Date(p.posted_at).toLocaleString()}
              </time>
            </article>
          ))}
          {feed.posts.length > 1 && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show latest" : "Earlier announcements"}
            </button>
          )}
          {feed.can_post &&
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
