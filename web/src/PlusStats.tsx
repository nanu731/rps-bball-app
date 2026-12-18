import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionDialog, DialogBack } from "./Dialog.tsx";
import type { Player } from "./domain.ts";
import { recorderName } from "./player-label.ts";
import { net, scoreText, signed } from "./plus-minus.ts";
import { ledger, type Game } from "./plus-stats.ts";
import { usePageValue } from "./PageMemory.tsx";
import "./plus-stats.css";

const boards = ["Lineups", "Players"] as const;
const label = (game: Game) => game.date + " · " + game.opponent;
export function PlusStats({
  games,
  roster,
  onGame,
  onBack,
  single,
  navigation,
}: {
  games: Game[];
  roster: Player[];
  onGame: (id: string) => void;
  onBack: () => void;
  single: boolean;
  navigation: { current: { row: string; moved: boolean } };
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

  function choose(game: Game, row = "") {
    setShow(false);
    if (single) return;
    navigation.current.row = row;
    navigation.current.moved = true;
    onGame(game.id);
  }
  useLayoutEffect(() => {
    if (!navigation.current.moved) return;
    navigation.current.moved = false;
    const row =
      !single &&
      Array.from(root.current!.querySelectorAll("details")).find(
        (d) => d.dataset.row === navigation.current.row,
      );
    if (row) row.open = true;
    const target = row
      ? row.querySelector("summary")
      : root.current?.querySelector("button");
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }, [single]);
  const byId = new Map(roster.map((p) => [p.id, p]));
  return (
    <div className="plus-stats" ref={root}>
      {single && (
        <button
          className="ps-link"
          onClick={() => {
            navigation.current.moved = true;
            onBack();
          }}
        >
          ‹ Back to all games
        </button>
      )}
      <div className="ps-coverage">
        <span>
          {single && first ? (
            <>
              <b>{partial ? "Partial tracking" : first.status}</b>
              {partial && first.missing
                ? " · " + scoreText(first.missing) + " untracked"
                : ""}
            </>
          ) : (
            <>
              <b>
                {included} of {games.length} included
              </b>
              {partial ? " (" + partial + " partial)" : ""}
            </>
          )}
        </span>
        <button className="ps-link" onClick={() => setShow(true)}>
          Which games count?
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
                    <button className="ps-link" onClick={() => choose(game)}>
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
          <div className="ps-boards">
            {boards.map((name) => {
              const individual = name === "Players",
                rows = stats[name];
              return (
                <section
                  key={name}
                  className={view === name ? "ps-current" : ""}
                >
                  <div className="ps-head">
                    <h2>{name}</h2>
                    <span>Highest +/− first</span>
                  </div>
                  <div className="ps-row ps-labels">
                    <span>{individual ? "Player" : "Five on court"}</span>
                    <span>{single ? "Stints" : "GP"}</span>
                    <span>+/−</span>
                  </div>
                  {rows.map(([key, row]) => {
                    const diff = net(row.score),
                      people = row.ids.map((id) => byId.get(id));
                    const player = people[0];
                    return (
                      <details
                        key={(single ? first.game.id : "all") + key}
                        data-row={key}
                        className={
                          diff === net(rows[0][1].score) ? "ps-lead" : ""
                        }
                      >
                        <summary className="ps-row">
                          {individual ? (
                            <b>
                              <span className="ps-number">
                                {player?.number && "#" + player.number}
                              </span>
                              {player?.name ?? "Unknown player"}
                            </b>
                          ) : (
                            <span className="ps-five">
                              {people.map((p, i) => (
                                <span key={row.ids[i]} title={p?.name}>
                                  <b>{p?.number ? "#" + p.number : "—"}</b>
                                  <small>
                                    {p
                                      ? recorderName(p.name, [...byId.values()])
                                      : "Unknown"}
                                  </small>
                                </span>
                              ))}
                            </span>
                          )}
                          <span>{single ? row.count : row.entries.size}</span>
                          <b className="ps-net" data-positive={diff > 0}>
                            {signed(diff)}
                          </b>
                        </summary>
                        <div className="ps-drill">
                          <b>
                            {row.score[0]} scored · {row.score[1]} allowed ·{" "}
                            {row.count} {row.count === 1 ? "stint" : "stints"}
                          </b>
                          {[...row.entries.values()].map((entry) =>
                            single ? (
                              entry.stints.map((s) => (
                                <div className="ps-item" key={s.number}>
                                  Stint {s.number}
                                  <span>{scoreText(s.score)}</span>
                                  <b>{signed(net(s.score))}</b>
                                </div>
                              ))
                            ) : (
                              <div className="ps-item" key={entry.game.id}>
                                <button
                                  className="ps-link"
                                  onClick={() => choose(entry.game, key)}
                                >
                                  {label(entry.game)}
                                </button>
                                <span>{entry.partial ? "Partial" : ""}</span>
                                <b>{signed(net(entry.score))}</b>
                              </div>
                            ),
                          )}
                        </div>
                      </details>
                    );
                  })}
                </section>
              );
            })}
          </div>
          <p className="ps-note">
            +/− is points scored minus points allowed while on court.{" "}
            {single
              ? "A stint is one uninterrupted stretch with the same five."
              : "Totals combine repeat appearances. GP counts games with tracked time."}
          </p>
        </>
      )}
    </div>
  );
}
