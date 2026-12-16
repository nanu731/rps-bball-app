import { usePageValue, PageSkeleton } from "./PageMemory.tsx";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { boxFigures } from "./box-score.ts";
import { averageMetrics, shootingAverages, defaultRanking, playerAverages, rankedRows, withPra } from "./stat-ranking.ts";
import { StatHeader } from "./StatHeader.tsx";
import { StatsCsvExport } from "./StatsCsvExport.tsx";
import { StatTrends } from "./StatTrends.tsx";
import { ReportCourt } from "./ReportCourt.tsx";
import { entryError, GAME_TYPES, type Player } from "./domain.ts";
import { GameBoxScore } from "./GameBoxScore.tsx";
import {
  finishedStatResults, publishedBoxRows,
  selectedCharts, selectResultGames,
  summarizeResults,
  type Results,
} from "./results.ts";
import { PracticeShotCharts } from "./PersonalPracticeStats.tsx";
import { CoreServer, ServerError, type Game } from "./server.ts";
import { Notice, Scroller, Tabs } from "./ui.tsx";

function accessDenied(e: unknown) {
  return (
    e instanceof ServerError &&
    ["401", "403", "42501", "account_changed"].includes(e.code)
  );
}

async function statsIdentity(server: CoreServer, team: string, actor: string) {
  const [links, staff] = await Promise.all([
    server.rows<{ player_id: string }>("team_player_accounts", "player_id", { team_id: team, user_id: actor }, "user_id"),
    // This read reflects the current coach/manager preset, including later role changes.
    server.command<{ can_post: boolean }>(team, "web_announcements", {}),
  ]);
  if (links.length > 1) throw Error("Your roster link could not be confirmed. Ask the team owner for help.");
  if (typeof staff.can_post !== "boolean") throw Error("Your team role could not be confirmed.");
  return { ownPlayer: links[0]?.player_id.toLowerCase() ?? "", playerView: !staff.can_post };
}

const rosterLinkHelp = "Ask the team owner to link your account to your roster entry so you can see your stats.";

export function ProfileStatsShortcut({ server, team, actor, onOpen, onDenied }: {
  server: CoreServer; team: string; actor: string; onOpen: () => void; onDenied: () => void;
}) {
  const [state, setState] = useState<"idle" | "linked" | "unlinked" | "error">("idle");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    setState("idle");
    statsIdentity(server, team, actor).then(({ ownPlayer, playerView }) => {
      if (current && playerView) setState(ownPlayer ? "linked" : "unlinked");
    }).catch((error) => {
      if (!current) return;
      if (accessDenied(error)) onDenied();
      else setState("error");
    });
    return () => { current = false; };
  }, [server, team, actor, attempt]);
  if (state === "error") return <Notice error>Couldn’t check your roster link. <button type="button" onClick={() => retry(n => n + 1)}>Try again</button></Notice>;
  if (state === "unlinked") return <p>{rosterLinkHelp}</p>;
  return state === "linked" ? <button type="button" onClick={onOpen}>View my stats</button> : null;
}



export function Stats({
  server,
  team,
  games,
  roster,
  activeRoster,
  actor,
  isOwner,
  navigation,
  onDenied,
}: {
  server: CoreServer;
  team: string;
  games: Game[];
  roster: Player[];
  activeRoster: Player[];
  actor: string;
  isOwner: boolean;
  navigation: ReactNode;
  onDenied: () => void;
}) {
  const [averageView, setAverageView] = usePageValue("stats-columns", "Player stats");
  const columns = averageView === "Shooting" ? shootingAverages : averageMetrics;
  const [chartOpen, setChartOpen] = usePageValue("stats-chart-open", false);
  const [chartShooter, setChartShooter] = usePageValue("stats-court-shooter", "ours", "team");
  const chartHeading = useRef<HTMLHeadingElement>(null);
  const chartLauncher = useRef<HTMLButtonElement | null>(null);
  const boxTab = useRef<HTMLButtonElement>(null);
  const shootingTab = useRef<HTMLButtonElement>(null);
  const focusChart = useRef(false);
  useEffect(() => {
    if (chartOpen && focusChart.current) {
      focusChart.current = false;
      chartHeading.current?.focus();
    }
  }, [chartOpen]);
  const openChart = (button: HTMLButtonElement, shooter?: string) => {
    chartLauncher.current = button;
    if (shooter) setChartShooter(shooter);
    focusChart.current = true;
    setChartOpen(true);
  };
  const closeChart = () => {
    setChartOpen(false);
    requestAnimationFrame(() => {
      const launcher = chartLauncher.current;
      const tab = averageView === "Shooting" ? shootingTab.current : boxTab.current;
      (launcher?.isConnected && launcher.getAttribute("aria-pressed") === null ? launcher : tab)?.focus();
    });
  };
  const [sort, setSort] = usePageValue("stats-sort", defaultRanking);
  const [view, setView] = usePageValue("stats-view", "");
  const categoryBar = useRef<HTMLDivElement>(null);
  const [category, setCategory] = usePageValue("stats-category", "Game stats");
  const [selection, setScope] = usePageValue("stats-scope", "all");
  const [setup, setSetup] = usePageValue<{
    ownPlayer: string;
    playerView: boolean;
  } | null>("stats-setup", null);
  const ownPlayer = setup?.ownPlayer ?? "";
  const playerView = setup?.playerView ?? false;
  const personal = playerView && (view ? view === "My stats" : !!ownPlayer);
  const practice = category === "Practice shot charts";
  const includedGameIds = useMemo(
    () => selection === "all"
      ? new Set(games.filter(game => game.game_type === "regularSeason" || game.game_type === "playoff").map(game => game.id))
      : undefined,
    [selection, games],
  );
  const [detail, setDetail] = useState("");
  const opener = useRef<HTMLButtonElement | null>(null);
  const detailBack = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (detail) detailBack.current?.focus();
    else opener.current?.focus();
  }, [detail]);
  const [data, setData] = usePageValue<Results | null>("stats-data", null, JSON.stringify([selection, personal ? ownPlayer : "team"]));
  const [error, setError] = useState("");
  const [reload, retry] = useState(0);
  const [mode, setMode] = usePageValue("stats-mode", "Per game");
  useEffect(() => {
    let current = true;
    setError("");
    async function identify() {
      const identity = isOwner ? { ownPlayer: "", playerView: false } : await statsIdentity(server, team, actor);
      if (current) setSetup(identity);
    }
    identify().catch((e) => {
      if (current) {
        if (accessDenied(e)) onDenied();
        else setError(entryError(e));
      }
    });
    return () => {
      current = false;
    };
  }, [server, team, actor, isOwner, reload]);
  useEffect(() => {
    let current = true;
    if (!setup || practice || (personal && !ownPlayer)) return;
    async function load() {
      setError("");
      try {
        const result: Results = { games: [], versions: [], charts: [] };
        const gameIds = new Set(games.map((g) => g.id));
        async function read(gameId: string) {
          const part = await server.command<Results>(team, "web_results", {
            p_game_id: gameId,
            p_season_id: null,
          });
          if (
            !Array.isArray(part.games) ||
            !Array.isArray(part.versions) ||
            !Array.isArray(part.charts) ||
            part.games.some(
              (g) => !gameIds.has(g.id) || g.id !== gameId,
            ) ||
            part.charts.some((c) => !part.games.some((g) => g.id === c.game_id))
          ) {
            throw Error("These results could not be matched to this team.");
          }
          return finishedStatResults(part);
        }
        const ids = selection.startsWith("game:")
          ? [selection.slice(5)]
          : [...(includedGameIds ?? gameIds)];
        for (let i = 0; current && i < ids.length; i += 4) {
          const batch = await Promise.all(
            ids.slice(i, i + 4).map((id) => read(id)),
          );
          for (const part of batch) {
            result.games.push(...part.games);
            result.versions.push(...part.versions);
            result.charts.push(...part.charts);
          }
        }
        if (!current) return;
        summarizeResults(result);
        setData(includedGameIds ? selectResultGames(result, includedGameIds) : result);
      } catch (e) {
        if (!current) return;
        if (accessDenied(e)) onDenied();
        else setError(entryError(e));
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [server, team, setup, personal, practice, ownPlayer, games, selection, includedGameIds]);
  const box =
    data && setup && (!personal || ownPlayer)
      ? publishedBoxRows(
          data,
          roster,
          personal ? ownPlayer || undefined : undefined,
        )
      : null;
  const singleGame = selection.startsWith("game:");
  const displayTotals = !singleGame && mode === "Totals";
  const scopedGame = singleGame ? games.find(game => game.id === selection.slice(5)) : undefined;
  const gameTitle = data?.games.find(game => game.id === scopedGame?.id)?.opponent ?? scopedGame?.opponent;
  const gameDate = data?.games.find(game => game.id === scopedGame?.id)?.date ?? scopedGame?.date;
  const gameMetadata = scopedGame && gameDate ? [
    data?.games.find(game => game.id === scopedGame.id)?.finish_report?.status === "final" ? "Final" : "",
    new Date(gameDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    GAME_TYPES[scopedGame.game_type],
  ].filter(Boolean).join(" · ") : "";
  const formatAverage = (key: string, value: number | null) =>
    value == null ? "–" : key.endsWith("%") ? value.toFixed(1) + "%" : singleGame ? value : value.toFixed(1);
  const rows = (box?.rows ?? []).filter((row) => row.gamesPlayed > 0 || (singleGame && row.didNotPlay));
  const personalAverages = personal && !practice && rows.some(row => row.lines.length)
    ? playerAverages(rows.flatMap(row => row.lines)) : null;
  const recorded = new Set(rows.map((row) => row.id));
  const averageRows = [
    ...rows,
    ...(personal || singleGame ? [] : activeRoster)
      .filter((p) => !recorded.has(p.id.toLowerCase()))
      .map((p) => ({ ...p, lines: [], gamesPlayed: 0, didNotPlay: false })),
  ];
  const rankedAverages = rankedRows(averageRows.map(row => ({ ...row, averages: playerAverages(row.lines) })), sort,
    row => sort.key === "Games played" ? row.gamesPlayed : row.averages[sort.key as keyof typeof row.averages]?.value ?? null);
  const teamAverages = useMemo(() => {
    if (personal || practice || !data) return null;
    const forGame = data.games.map(game => {
      const entries = publishedBoxRows(selectResultGames(data, new Set([game.id])), roster)
        .rows.flatMap(row => row.lines);
      return withPra(boxFigures(entries));
    });
    const combined = withPra(boxFigures(publishedBoxRows(data, roster).rows.flatMap(row => row.lines)));
    return { forGame, combined };
  }, [data, personal, practice, roster]);
  const teamAverage = (key: typeof columns[number]) => {
    if (!teamAverages) return { value: null, count: 0 };
    if (key.endsWith("%")) {
      const value = teamAverages.combined[key as "FG%"];
      const count = teamAverages.forGame.filter(game => game[key as "FG%"] != null).length;
      return { value: value == null ? null : parseFloat(value), count };
    }
    const values = teamAverages.forGame.flatMap(game => {
      const value = game[key as keyof typeof game];
      return typeof value === "number" ? [value] : [];
    });
    return {
      value: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
      count: values.length,
    };
  };
  const profile = personal
    ? roster.find((p) => p.id.toLowerCase() === ownPlayer)
    : undefined;
  const personalGames =
    personal && data && ownPlayer
      ? data.games
          .filter(
            (g) =>
              data.versions.some(
                (v) =>
                  v.game_id === g.id &&
                  v.dataset_type === "box_scores" &&
                  v.records.some(
                    (r) =>
                      r.playerID?.toLowerCase() === ownPlayer &&
                      (g.game_roster == null || !!g.finish_report?.started || Object.values(r.values ?? {}).some(value => value != null)),
                  ),
              ) ||
              data.charts.some(
                (c) =>
                  c.game_id === g.id &&
                  c.events.some(
                    (e) =>
                      e.team === "ours" &&
                      e.playerID?.toLowerCase() === ownPlayer &&
                      (e.kind === "event" || e.made != null),
                  ),
              ),
          )
          .sort((a, b) => b.date.localeCompare(a.date))
      : [];
  const selectedGame = personalGames.find((g) => g.id === detail);
  const report =
    data && selectedGame
      ? {
          games: [selectedGame],
          versions: data.versions.filter((v) => v.game_id === detail),
          charts: data.charts.filter((c) => c.game_id === detail),
        }
      : null;
  const showingGame = !!(report && selectedGame);
  const categoryControl = setup && (!personal || !!ownPlayer) && (
    <div ref={categoryBar}>
      <Tabs items={["Game stats", "Practice shot charts"]} label="Stats category" value={category} onChange={next => {
        setCategory(next);
        if (singleGame && next !== category)
          requestAnimationFrame(() => categoryBar.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus());
      }} />
    </div>
  );
  return (
    <section className={"team-stats" + (singleGame && !practice ? " stats-single" : "")}>
      <header className="stats-masthead">
        {navigation}
        {playerView && <Tabs label="Stats view" items={["Team stats", "My stats"]}
          value={personal ? "My stats" : "Team stats"} onChange={next => {
            if (next === (personal ? "My stats" : "Team stats")) return;
            setDetail("");
            setChartOpen(false);
            setMode("Per game");
            setView(next);
          }} />}
      </header>
      <div hidden={showingGame}>
        <div className="stats-heading">
          <div>
            {gameMetadata && !practice && <p className="stats-game-meta">{gameMetadata}</p>}
            <h1>{!setup ? "Stats" : personal && profile ? <><span className="visually-hidden">My stats · </span>{profile.number && "#" + profile.number + " "}{profile.name}</>
              : personal ? "My stats" : gameTitle && !practice ? "vs. " + gameTitle : "Team stats"}</h1>
          </div>
        {setup && !practice && games.length > 0 && (!personal || !!ownPlayer) && (
          <label className="field stats-scope">
            <span className={singleGame ? "visually-hidden" : undefined}>Games included</span>
            <select aria-label="Games included"
              value={selection}
              onChange={(e) => {
                setScope(e.target.value);
              }}
            >
              <option value="all">All Games</option>
              <option value="all+scrimmages">All Games + Scrimmages</option>
              {!!games.length && (
                <optgroup label="Games">
                  {[...games]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((g) => (
                      <option key={g.id} value={"game:" + g.id}>
                        {g.date} · {g.opponent}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
            {singleGame && <span className="stats-change-game" aria-hidden="true">Change game <span>⌄</span></span>}
          </label>
        )}
        </div>
        {(!singleGame || practice) && categoryControl}
        {setup && practice && (!personal || !!ownPlayer) ? (
          <PracticeShotCharts key={team + ":" + (personal ? ownPlayer : "team")} server={server} team={team}
            player={personal ? ownPlayer : undefined} roster={roster} onDenied={onDenied} />
        ) : error ? (
          <Notice error>
            {error}{" "}
            <button onClick={() => retry((n) => n + 1)}>Retry stats</button>
          </Notice>
        ) : personal && ownPlayer === "" ? (
          <p>{rosterLinkHelp}</p>
        ) : !data || !setup ? (
          <PageSkeleton label="Loading stats" />
        ) : personal && !averageRows.length && !personalGames.length ? (
          <p>No game stats recorded yet.</p>
        ) : (
          <>
            <div className={"stats-ledger" + (personal ? " is-personal" : "")}>
            <div className="stats-book">
            {personalAverages && <section className="personal-totals" aria-label="My published per-game averages">
              <dl>{([["PTS", "Points"], ["REB", "Rebounds"], ["AST", "Assists"], ["PRA", "PRA"]] as const).map(([key, label]) => {
                const { value, count } = personalAverages[key];
                return <div key={key}><dt>{label}</dt><dd>{value == null ? "Not entered" : formatAverage(key, value)}
                  {count > 0 && count < data.games.length && <small> · {count} of {data.games.length} games</small>}</dd></div>;
              })}</dl>
            </section>}
            {!personal && <div className="stats-book-tabs" role="group" aria-label="Stats display">
              <button type="button" ref={boxTab} aria-pressed={!chartOpen && averageView !== "Shooting"} onClick={() => { setChartOpen(false); setAverageView("Player stats"); }}>Box score</button>
              <button type="button" ref={shootingTab} aria-pressed={!chartOpen && averageView === "Shooting"} onClick={() => { setChartOpen(false); setAverageView("Shooting"); }}>Shooting</button>
              <button type="button" aria-pressed={chartOpen} onClick={event => openChart(event.currentTarget)}>Shot chart</button>
            </div>}
            <div hidden={!personal && chartOpen}>
            {averageRows.length ? (
              <>
                {!singleGame && <Tabs
                  items={["Per game", "Totals"]}
                  label="Stat display"
                  value={mode}
                  onChange={setMode}
                />}
                {displayTotals ? (
                  rows.length ? (
                    <GameBoxScore
                      rows={rows}
                      teamLabel={personal ? "Player total" : "Team"}
                      showHeading={false}
                      columns={!personal ? averageView === "Shooting" ? "shooting" : "box" : undefined}
                      onViewShots={!personal ? (id, button) => openChart(button, id) : undefined}
                    />
                  ) : (
                    <p>No recorded totals yet.</p>
                  )
                ) : (
                  <>
                    {personal && <div className="box-switch" role="group" aria-label="Per-game columns">
                      {["Player stats", "Shooting"].map(label => <button key={label} type="button" aria-pressed={label === averageView}
                        onClick={() => setAverageView(label)}>{label}</button>)}
                    </div>}
                    <Scroller label={singleGame ? "Player box score" : "Player per-game averages"} showControls={!singleGame}>
                      <table>
                        <thead>
                          <tr>
                            {["Player", ...(singleGame ? [] : ["Games played"]), ...columns].map(key =>
                              <StatHeader key={key} label={key} sort={sort} change={setSort} />
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {rankedAverages.map((row) => {
                            return (
                              <tr key={row.id}>
                                <th scope="row">{personal ? row.name : <button type="button" aria-label={"View " + row.name + " shots"}
                                  onClick={event => openChart(event.currentTarget, row.id)}>
                                  {row.number && <span>#{row.number}</span>}<span className="stats-roster-name">{row.name}</span>
                                </button>}</th>
                                {!singleGame && <td>{row.didNotPlay ? "DNP" : row.gamesPlayed}</td>}
                                {singleGame && row.didNotPlay ? <td colSpan={columns.length}>Did not play (DNP)</td> : columns.map((k) => {
                                  const { value, count } = row.averages[k];
                                  return (
                                    <td key={k}>
                                      {formatAverage(k, value)}
                                      {count > 0 && count < row.gamesPlayed && (
                                          <small> ({count}g)</small>
                                        )}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                        {teamAverages && <tfoot className="stats-average-footer"><tr>
                          <th scope="row">Team</th>{!singleGame && <td>{data.games.length}</td>}
                          {columns.map(key => {
                            const { value, count } = teamAverage(key);
                            return <td key={key}>{formatAverage(key, value)}
                              {count > 0 && count < data.games.length && <small> ({count}g)</small>}
                            </td>;
                          })}
                        </tr></tfoot>}
                      </table>
                    </Scroller>
                    <p className="muted stats-table-note">
                      {averageView === "Shooting" ? "Percentages use combined attempts." : "PRA = points + rebounds + assists."}
                      {!singleGame && " Each average uses games with that stat recorded. A smaller game count appears beside the average."}
                    </p>
                  </>
                )}
              </>
            ) : (
              <p>
                {personal
                  ? "No personal box score recorded for these games yet."
                  : "No player box scores for these games yet."}
              </p>
            )}
            {!!box?.chartGames.length && (
              <p className="muted">
                Recorded court shots supply the shooting totals for{" "}
                {box.chartGames.length}{" "}
                {box.chartGames.length === 1 ? "game" : "games"}. Coverage may
                be partial.
              </p>
            )}
            </div>
            </div>
            <div className="stats-chart-pane" hidden={!personal && !chartOpen}>
              {!personal && <div className="stats-chart-return">
                <button type="button" onClick={closeChart}>← Back to {averageView === "Shooting" ? "shooting" : "box score"}</button>
                <span>{gameTitle ? "vs. " + gameTitle : selection === "all" ? "All Games" : "All Games + Scrimmages"}</span>
              </div>}
              <StatsCourt
                key={selection + view}
                data={data}
                roster={roster}
                headingRef={chartHeading}
                shooter={chartShooter}
                setShooter={setChartShooter}
                counts={personal ? undefined : rows}
                teamCount={teamAverage}
                perGame={!singleGame && mode === "Per game"}
                player={personal ? ownPlayer : undefined}
              />
            </div>
            </div>
            {!playerView && <StatsCsvExport server={server} team={team} scope={selection}
              includedGameIds={includedGameIds} roster={roster} onDenied={onDenied} />}
            <StatTrends key={"trends:" + selection + ":" + view} data={data} roster={roster} player={personal ? ownPlayer : undefined} />
            {personalGames.length > 0 && (
              <section>
                <h2>Recent games</h2>
                <ul className="stats-games">
                  {personalGames.map((g) => (
                    <li key={g.id}>
                      <button
                        type="button"
                        onClick={(e) => {
                          opener.current = e.currentTarget;
                          setDetail(g.id);
                        }}
                      >
                        <time dateTime={g.date}>{g.date}</time> · {g.opponent}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        {singleGame && !practice && categoryControl}
      </div>
      {report && selectedGame && ownPlayer && (
        <section>
          <button type="button" ref={detailBack} onClick={() => setDetail("")}>
            Back to My stats
          </button>
          <h2>
            {selectedGame.date} · {selectedGame.opponent}
          </h2>
          <GameBoxScore
            rows={publishedBoxRows(report, roster, ownPlayer).rows}
            teamLabel="Player total"
          />
          <StatsCourt detail data={report} roster={roster} player={ownPlayer} />
        </section>
      )}
    </section>
  );
}

function StatsCourt({
  detail = false,
  data,
  roster,
  player,
  headingRef,
  counts,
  perGame = false,
  teamCount,
  shooter = "ours",
  setShooter,
}: {
  detail?: boolean;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  shooter?: string;
  setShooter?: (shooter: string) => void;
  counts?: ReturnType<typeof publishedBoxRows>["rows"];
  perGame?: boolean;
  teamCount?: (key: "PTS" | "REB" | "AST" | "PRA") => { value: number | null; count: number };
  data: Results;
  roster: Player[];
  player?: string;
}) {
  const court = detail ? "detail-court" : "stats-court";
  const scope = player ?? "team";
  const [choices, setChoices] = usePageValue<Record<string, string>>(court + "-charts", {}, scope);
  const who = player ?? shooter;
  const [value, setValue] = usePageValue(court + "-value", "all", scope);
  const [outcome, setOutcome] = usePageValue(court + "-outcome", "all", scope);
  const selected = selectedCharts(data, choices);
  const team = who === "opponent" ? "opponent" : "ours";
  const players = new Map(
    [...data.charts.flatMap((c) => c.players), ...roster].map((p) => [
      p.id.toLowerCase(),
      p.name,
    ]),
  );
  const shots = selected.charts.flatMap((c) =>
    c.events
      .filter(
        (e) =>
          e.kind === "shot" &&
          e.team === team &&
          (who === "ours" ||
            who === "opponent" ||
            e.playerID?.toLowerCase() === who) &&
          (value === "all" || String(e.value) === value) &&
          typeof e.made === "boolean",
      )
      .map((e) => ({ ...e, id: c.id + ":" + e.id, game: data.games.find(g => g.id === c.game_id), shooter: players.get(e.playerID?.toLowerCase() ?? "") })),
  );
  const lines = counts?.filter(row => who === "ours" || row.id === who).flatMap(row => row.lines) ?? [];
  const figures = withPra(boxFigures(lines));
  const averages = playerAverages(lines);
  const made = shots.filter((s) => s.made).length;
  const visible = shots.filter(
    (s) => outcome === "all" || s.made === (outcome === "makes"),
  );
  return (
    <section>
      <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>Shot chart</h2>
      {!data.charts.length ? (
        <p>No shot charts for these games yet.</p>
      ) : (
        <>
          {data.games.map((g) => {
            const charts = data.charts.filter((c) => c.game_id === g.id);
            return (
              charts.length > 1 && (
                <label key={g.id} className="field">
                  Chart for {g.opponent}
                  <select
                    value={choices[g.id] ?? ""}
                    onChange={(e) =>
                      setChoices({ ...choices, [g.id]: e.target.value })
                    }
                  >
                    <option value="">Choose a chart</option>
                    {charts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
              )
            );
          })}
          <div className="field-grid stats-filters">
            {!player && (
              <label className="field">
                Shooter
                <select value={who} onChange={(e) => setShooter?.(e.target.value)}>
                  <option value="ours">Our team</option>
                  <option value="opponent">Opponent</option>
                  {Array.from(players, ([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              Shot type
              <select value={value} onChange={(e) => setValue(e.target.value)}>
                <option value="all">All field goals</option>
                <option value="2">2-pointers</option>
                <option value="3">3-pointers</option>
              </select>
            </label>
            <label className="field">
              Show
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
              >
                <option value="all">Makes and misses</option>
                <option value="makes">Makes only</option>
                <option value="misses">Misses only</option>
              </select>
            </label>
          </div>
          {!!lines.length && <dl className="courtside-metrics" aria-label={perGame ? "Per-game averages" : "Recorded stats"}>
            {(["PTS", "REB", "AST", "PRA"] as const).map(key => {
              const average = who === "ours" ? teamCount?.(key) : averages[key];
              const value = perGame ? average?.value : figures[key];
              return <div key={key}><dt>{key}</dt><dd>{value == null ? "–" : perGame ? value.toFixed(1) : value}
                {perGame && average && average.count > 0 && average.count < data.games.length && <small> ({average.count}g)</small>}
              </dd></div>;
            })}
          </dl>}
          <figure className="published-court">
            <figcaption aria-live="polite">
              <strong>
                {shots.length
                  ? made + " of " + shots.length + " field goals made"
                  : "No recorded shots for this selection"}
                {shots.length > 0 &&
                  " · " + ((100 * made) / shots.length).toFixed(1) + "%"}
              </strong>
              <span>● Make · × Miss · {visible.length} shown</span>
            </figcaption>
            <ReportCourt key={[scope, who, value, outcome, ...selected.charts.map(c => c.id)].join(":")} shots={visible} team={team} />
            {visible.length > 0 && <ol className="visually-hidden" aria-label="Shot locations">{visible.map(shot => {
                const x = shot.x, y = shot.y;
                const location = x == null || y == null ? "Location unavailable" :
                  (x < 1/3 ? "Left" : x > 2/3 ? "Right" : "Center") +
                  (y < 1/3 ? ", near the baseline" : y > 2/3 ? ", toward half court" : ", middle of the half court");
                return <li key={shot.id}>{location} · {shot.value}-point {shot.made ? "make" : "miss"}</li>;
              })}</ol>}
          </figure>
          <p className="muted">
            Recorded shots from {selected.charts.length} of {data.games.length}{" "}
            games.
          </p>
        </>
      )}
    </section>
  );
}
