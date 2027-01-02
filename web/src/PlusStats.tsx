import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionDialog, DialogBack } from "./Dialog.tsx";
import type { Player } from "./domain.ts";
import { recorderName } from "./player-label.ts";
import { net, scoreText, signed } from "./plus-minus.ts";
import { ledger, type Game } from "./plus-stats.ts";
import type { Game as ScheduledGame } from "./server.ts";
import { usePageValue } from "./PageMemory.tsx";
import "./plus-stats.css";

const boards = ["Lineups", "Players"] as const;
const label = (game: Game) => game.date + " · " + game.opponent;
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const stints = (n: number) => n + (n === 1 ? " stint" : " stints");
type Ranking = ReturnType<typeof ledger>["Lineups"][number][1];

function GameHistory({
  schedule,
  scope,
  aggregate,
  select,
}: {
  schedule: ScheduledGame[];
  scope: string;
  aggregate: string;
  select: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const all = aggregate === "all+scrimmages";
  const games = schedule
    .filter(
      (g) => all || g.game_type !== "scrimmage" || scope === "game:" + g.id,
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  useLayoutEffect(() => {
    const el = strip.current!;
    const active = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    function centerSelection() {
      if (active)
        el.scrollLeft =
          active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2;
      update();
    }
    const update = () =>
      setEnds({
        start: el.scrollLeft <= 1,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
      });
    const observer = new ResizeObserver(centerSelection);
    observer.observe(el);
    el.addEventListener("scroll", update);
    centerSelection();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [scope, schedule, aggregate]);
  function browse(direction: number) {
    const el = strip.current!;
    el.scrollBy({ left: direction * el.clientWidth * 0.85 });
  }
  return (
    <div role="group" aria-label="Game history" className="ps-history">
      <button
        aria-label="Scroll game history left"
        disabled={ends.start}
        onClick={() => browse(-1)}
      >
        ‹
      </button>
      <div ref={strip}>
        <button
          aria-pressed={!scope.startsWith("game:")}
          onClick={() => select("")}
        >
          {all ? "All Games + Scrimmages" : "All Games"}
        </button>
        {games.map((g) => (
          <button
            key={g.id}
            aria-pressed={scope === "game:" + g.id}
            onClick={() => select(g.id)}
          >
            <small>
              {g.date}
              {g.game_type === "scrimmage" ? " · Scrimmage" : ""}
            </small>
            {g.opponent}
          </button>
        ))}
      </div>
      <button
        aria-label="Scroll game history right"
        disabled={ends.end}
        onClick={() => browse(1)}
      >
        ›
      </button>
    </div>
  );
}

function Spotlight({
  row,
  single,
  identity,
  select,
  compact,
}: {
  row: Ranking;
  single: boolean;
  identity: React.ReactNode;
  select: (id: string) => void;
  compact: boolean;
}) {
  const entries = [...row.entries.values()].sort((a, b) =>
    b.game.date.localeCompare(a.game.date),
  );
  const lines = entries.flatMap((e) =>
    single
      ? e.stints.map((s) => ({
          id: String(s.number),
          title: "Stint " + s.number,
          caption: "",
          score: s.score,
        }))
      : [
          {
            id: e.game.id,
            title: e.game.opponent,
            caption:
              shortDate.format(new Date(e.game.date)) +
              " · " +
              stints(e.stints.length) +
              (e.partial ? " · Partial" : ""),
            score: e.score,
          },
        ],
  );
  const peak = Math.max(1, ...lines.map((l) => Math.abs(net(l.score))));
  const diff = net(row.score);
  return (
    <div className="ps-detail">
      {!compact && (
        <>
          <h3>{row.ids.length === 1 ? "Selected player" : "Selected five"}</h3>
          <div className="ps-feature">
            {identity}
            <strong data-positive={diff > 0}>{signed(diff)}</strong>
          </div>
        </>
      )}
      <p>
        {row.score[0]} scored · {row.score[1]} allowed · {stints(row.count)}
      </p>
      <div className="ps-line ps-labels">
        <span>{single ? "Stint" : "Game"}</span>
        <span>Us–Opp</span>
        <span>Margin</span>
        <span>+/−</span>
      </div>
      {lines.map((line) => {
        const margin = net(line.score);
        const cells = (
          <>
            <span>
              {line.title}
              {!single && " ›"}
              {line.caption && <small>{line.caption}</small>}
            </span>
            <span>{scoreText(line.score)}</span>
            <span aria-hidden="true" className="ps-bar">
              <i
                style={{ width: (Math.abs(margin) * 50) / peak + "%" }}
                data-positive={margin > 0}
              />
            </span>
            <b data-positive={margin > 0}>{signed(margin)}</b>
          </>
        );
        return single ? (
          <div className="ps-line" key={line.id}>
            {cells}
          </div>
        ) : (
          <button
            className="ps-line"
            key={line.id}
            onClick={() => select(line.id)}
          >
            {cells}
          </button>
        );
      })}
    </div>
  );
}

export function PlusStats({
  onBox,
  games,
  schedule,
  roster,
  onGame,
  onBack,
  single,
  scope,
  aggregate,
  navigation,
  chosen,
  setChosen,
}: {
  onBox: () => void;
  chosen: Record<(typeof boards)[number], string>;
  setChosen: (next: Record<(typeof boards)[number], string>) => void;
  games: Game[];
  schedule: ScheduledGame[];
  roster: Player[];
  onGame: (id: string) => void;
  onBack: () => void;
  single: boolean;
  scope: string;
  aggregate: string;
  navigation: { current: { moved: boolean } };
}) {
  const stats = useMemo(() => ledger(games), [games]);
  const { coverage } = stats;
  const included = coverage.filter((c) => c.missing).length;
  const partial = coverage.filter((c) => c.status === "Partial").length;
  const first = coverage[0];
  const [view, setView] = usePageValue<(typeof boards)[number]>(
    "stats-plus-board",
    "Lineups",
  );
  const [show, setShow] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => setCompact(el.clientWidth <= 860);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const rows = stats[view];
  const selected =
    rows.find(([key]) => key === chosen[view]) ??
    (compact ? undefined : rows[0]);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const people = [...byId.values()];
  function identity(row: Ranking) {
    const players = row.ids.map((id) => byId.get(id));
    const player = players[0];
    if (view === "Players")
      return (
        <b>
          {player?.number && "#" + player.number + " "}
          {player?.name ?? "Unknown player"}
        </b>
      );
    return (
      <span className="ps-five">
        {players.map((p, i) => (
          <span key={row.ids[i]} title={p?.name}>
            <b>{p?.number ? "#" + p.number : "—"}</b>
            <small>{p ? recorderName(p.name, people) : "Unknown"}</small>
          </span>
        ))}
      </span>
    );
  }
  function select(id: string, detail = false) {
    setShow(false);
    if (id ? scope === "game:" + id : !single) return;
    if (detail && selected) setChosen({ ...chosen, [view]: selected[0] });
    navigation.current.moved = true;
    if (id) onGame(id);
    else onBack();
  }
  useLayoutEffect(() => {
    if (!navigation.current.moved) return;
    navigation.current.moved = false;
    const target =
      root.current?.querySelector<HTMLElement>(
        '.ps-rank[aria-pressed="true"], .ps-rank[aria-expanded="true"]',
      ) ??
      root.current?.querySelector<HTMLElement>(
        '.ps-history [aria-pressed="true"]',
      );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [scope, navigation]);
  let rank = 0;
  return (
    <div className="plus-stats" ref={root}>
      <GameHistory
        schedule={schedule}
        scope={scope}
        aggregate={aggregate}
        select={select}
      />
      <div className="ps-coverage">
        <span>
          {single && (
            <button className="ps-link" onClick={() => select("")}>
              ‹ Back to all games
            </button>
          )}
          {single && first ? (
            <>
              <b>{partial ? "Partial tracking" : first.status}</b>
              {partial && first.missing
                ? " · Untracked points · Our team " +
                  first.missing[0] +
                  " · Opponent " +
                  first.missing[1]
                : ""}
            </>
          ) : (
            <>
              <b>
                {included} of {games.length} games counted
              </b>
              {partial ? " (" + partial + " partial)" : ""}
            </>
          )}
        </span>
        <button className="ps-link" onClick={() => setShow(true)}>
          Which games?
        </button>
      </div>
      {show && (
        <ActionDialog
          title="Games included"
          onClose={() => setShow(false)}
          body={
            <>
              {coverage.map(({ game, status }) => (
                <div className="ps-item" key={game.id}>
                  {single ? (
                    label(game)
                  ) : (
                    <button className="ps-link" onClick={() => select(game.id)}>
                      {label(game)}
                    </button>
                  )}
                  <b>{status}</b>
                </div>
              ))}
              <p>
                Partial games contribute only points recorded with a known
                lineup. Unsigned games stay out of the totals.
              </p>
            </>
          }
        >
          <DialogBack>Close</DialogBack>
        </ActionDialog>
      )}
      {!included ? (
        <div className="ps-empty">
          {single && first?.status === "Awaiting sign-off" ? (
            <>
              <h2>Lineups saved · Waiting for sign-off</h2>
              <p>
                The assigned recorder can review and finish tracking. Rankings
                will update after sign-off.
              </p>
            </>
          ) : (
            <>
              <h2>
                {single
                  ? "No lineup data for this game"
                  : "No tracked games included"}
              </h2>
              <p>
                Only signed-off games with a known lineup count toward
                plus/minus.
              </p>
            </>
          )}
          <button type="button" className="rep-action" onClick={onBox}>View box score</button>
        </div>
      ) : (
        <>
          <div className="ps-switch">
            {boards.map((name) => (
              <button
                key={name}
                aria-pressed={view === name}
                onClick={() => setView(name)}
              >
                {name}
              </button>
            ))}
          </div>

          <div className="ps-boards" data-compact={compact}>
            <section
              aria-label={
                view === "Lineups" ? "Lineup rankings" : "Player rankings"
              }
            >
              <div className="ps-head">
                <h2>{view}</h2>
                <span>Highest +/− first</span>
              </div>
              <div className="ps-row ps-labels">
                <span>Rk</span>
                <span>{view === "Players" ? "Player" : "Five on court"}</span>
                <span>{single ? "Stints" : "GP"}</span>
                <span>+/− ↓</span>
              </div>
              {rows.map(([key, row], index) => {
                const diff = net(row.score);
                if (!index || diff !== net(rows[index - 1][1].score))
                  rank = index + 1;
                const active = selected?.[0] === key;
                return (
                  <div key={key} className="ps-record">
                    <button
                      className="ps-row ps-rank"
                      aria-expanded={compact ? active : undefined}
                      aria-pressed={compact ? undefined : active}
                      onClick={() =>
                        setChosen({
                          ...chosen,
                          [view]: active && compact ? "" : key,
                        })
                      }
                    >
                      <span>{rank}</span>
                      {identity(row)}
                      <span>{single ? row.count : row.entries.size}</span>
                      <b className="ps-net" data-positive={diff > 0}>
                        {signed(diff)}
                      </b>
                      <span aria-hidden="true">›</span>
                    </button>
                    {active && compact && (
                      <Spotlight
                        compact
                        row={row}
                        single={single}
                        identity={null}
                        select={(id) => select(id, true)}
                      />
                    )}
                  </div>
                );
              })}
            </section>
            {!compact && selected && (
              <Spotlight
                compact={false}
                row={selected[1]}
                single={single}
                identity={identity(selected[1])}
                select={(id) => select(id, true)}
              />
            )}
          </div>
          <p className="ps-note">
            +/− is points scored minus points allowed while on court.{" "}
            {single
              ? "A stint is one uninterrupted stretch with the same five."
              : "Totals combine repeat appearances. GP counts games with tracked play."}
          </p>
        </>
      )}
    </div>
  );
}
