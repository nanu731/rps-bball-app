import { loadResults } from "./load-results.ts";
import { PlusStats } from "./PlusStats.tsx";
import type { Tracking } from "./plus-minus.ts";
import { usePageValue, PageSkeleton } from "./PageMemory.tsx";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { boxFigures } from "./box-score.ts";
import { averageMetrics, shootingColumns, shotCounts, defaultRanking, playerAverages, rankedRows, nextRanking, withPra, type Sort } from "./stat-ranking.ts";
import { StatHeader } from "./StatHeader.tsx";
import { StatsCsvExport } from "./StatsCsvExport.tsx";
import { StatTrends } from "./StatTrends.tsx";
import { pendingStation } from "./game-finish.ts";
import { ReportCourt } from "./ReportCourt.tsx";
import { entryError, GAME_TYPES, type Player } from "./domain.ts";
import { GameBoxScore } from "./GameBoxScore.tsx";
import {
  publishedBoxRows, gamePoints,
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

const shootingSummary = ["FG%", "3P%", "FT%"] as const;
const shootingPairs = [["FG", "FG%"], ["2PT", "2P%"], ["3PT", "3P%"], ["FT", "FT%"]] as const;
const headlineStats = ["PTS", "REB", "AST", "PRA"] as const;
const secondaryStats = averageMetrics.slice(headlineStats.length);

type AverageKey = keyof ReturnType<typeof playerAverages>;
type Figures = ReturnType<typeof withPra>;
type LedgerKey = AverageKey | keyof typeof shotCounts;
const boxGroups: Record<string, LedgerKey[]> = {
  "Core stats": [...headlineStats],
  Rebounds: ["OREB", "DREB", "REB"],
  Defense: ["STL", "BLK", "CHG", "PF"],
  "Ball control": ["AST", "STL", "TOV"],
  "Shooting %": [...shootingSummary],
};
const shootingGroups: Record<string, LedgerKey[]> = {
  "Field goals": ["FG", "FG%"],
  "2-pointers": ["2PT", "2P%"],
  "3-pointers": ["3PT", "3P%"],
  "Free throws": ["FT", "FT%"],
  Efficiency: ["FG%", "eFG%", "TS%"],
};
const madeKey = (key: LedgerKey): AverageKey => shotCounts[key as keyof typeof shotCounts]?.[0] ?? key as AverageKey;
function figureValue(figures: Figures, key: AverageKey): number | null {
  const value = figures[key];
  return typeof value === "string" ? parseFloat(value) : value ?? null;
}

function rankingLabel({ key, ascending }: Sort, unavailable: boolean) {
  if (key === "Player") return "Sorted by Player, " + (ascending ? "A to Z" : "Z to A");
  let metric = key === "PRA" ? "PRA (points + rebounds + assists)" : key;
  for (const [label, [makes, attempts]] of Object.entries(shotCounts)) {
    if (key === makes) metric = label + " makes";
    if (key === attempts) metric = label + " attempts";
  }
  if (unavailable) return metric + " unavailable. Sorted by name, A to Z. Players with no games appear last.";
  return "Sorted by " + metric + (ascending ? ", lowest first" : ", highest first");
}

function GameCount({ count }: { count: number }) {
  return <small> {count} {count === 1 ? "game" : "games"}</small>;
}

function ShootingSplits({ figures, source }: { figures: Figures; source: string }) {
  return <>
    <h3 className="shooting-totals-label">Shooting totals · Makes / attempts</h3>
    <small className="shooting-source">{source} · All shot types, before chart filters</small>
    <dl className="courtside-splits" aria-label="Shooting makes and attempts">
      {shootingPairs.map(([count, percentage]) => <div key={count}>
        <dt>{count}</dt><dd>{figures[count] ?? "–"}<small>{figures[percentage] ?? "–"}</small></dd>
      </div>)}
    </dl>
  </>;
}

function StatsGameLog({ data, games, roster, player, onOpen, label = "Player game log" }: {
  data: Results;
  games: Results["games"];
  roster: Player[];
  player: string;
  onOpen?: (gameId: string, button: HTMLButtonElement) => void;
  label?: string;
}) {
  const entries = games.flatMap(game => {
    const row = publishedBoxRows(selectResultGames(data, new Set([game.id])), roster, player).rows[0];
    const hasChart = data.charts.some(chart => chart.game_id === game.id && chart.events.some(event =>
      event.team === "ours" && event.playerID?.toLowerCase() === player &&
      (event.kind === "event" || event.made != null),
    ));
    return row || hasChart ? [{ game, figures: withPra(boxFigures(row?.lines ?? [])), dnp: row?.didNotPlay }] : [];
  });
  if (!entries.length) return null;
  return <section className="courtside-game-log">
    <h2 id={label === "Personal game log" ? "report-game-log" : undefined} tabIndex={-1}>Game log</h2>
    <Scroller label={label}>
      <table><thead><tr>
        {["Opponent", ...headlineStats, "FG"].map(key => <th scope="col" key={key}>{key}</th>)}
      </tr></thead><tbody>{entries.map(({ game, figures, dnp }) => <tr key={game.id}>
        <th scope="row">{onOpen ? <button type="button" aria-label={game.date + " · " + game.opponent}
          onClick={event => onOpen(game.id, event.currentTarget)}>
          {game.opponent}<time dateTime={game.date}>{game.date}</time>
        </button> : <>{game.opponent}<time dateTime={game.date}>{game.date}</time></>}</th>
        {dnp ? <td colSpan={5}>Did not play (DNP)</td> :
          [...headlineStats, "FG" as const].map(key => <td key={key}>{figures[key] ?? "–"}</td>)}
      </tr>)}</tbody></table>
    </Scroller>
  </section>;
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
  onBackToGame,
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
  onBackToGame: (game: Game, personal: boolean, player: string) => void;
  onDenied: () => void;
}) {
  const [averageView, setAverageView] = usePageValue("stats-columns", "Player stats");
  const columns = averageView === "Shooting" ? shootingColumns : [...averageMetrics, ...shootingSummary];
  const [selectedGroups, setSelectedGroups] = usePageValue<Record<string, string>>("report-groups", {});
  const groups = averageView === "Shooting" ? shootingGroups : boxGroups;
  const [narrow, setNarrow] = useState(() => matchMedia("(max-width: 59.99rem)").matches);
  useEffect(() => {
    const media = matchMedia("(max-width: 59.99rem)");
    const resize = () => setNarrow(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const selectedGroup = selectedGroups[averageView] ?? (narrow ? Object.keys(groups)[0] : "All columns");
  const metrics = groups[selectedGroup];
  const hideColumn = (key: string) => metrics && !metrics.includes(key as LedgerKey) && key !== "Player" && key !== "GP" || undefined;
  const [highlighted, setHighlighted] = usePageValue("stats-highlighted-row", "");
  // Keep the highlighted row while the game request replaces the board with its loading state.
  const [plusRows, setPlusRows] = usePageValue("stats-plus-selection", { Lineups: "", Players: "" });
  const plusNavigation = useRef({ moved: false });
  const [plusOpen, setPlusOpen] = usePageValue("stats-plus", false);
  const [aggregate, setAggregate] = usePageValue("stats-plus-return", "all");
  const [chartOpen, setChartOpen] = usePageValue("stats-chart-open", false);
  const [chartShooter, setChartShooter] = usePageValue("stats-court-shooter", "ours", "team");
  const chartHeading = useRef<HTMLHeadingElement>(null);
  const chartLauncher = useRef<HTMLButtonElement | null>(null);
  const boxTab = useRef<HTMLButtonElement>(null);
  const shootingTab = useRef<HTMLButtonElement>(null);
  const focusChart = useRef(false);
  const chooseShooter = (shooter: string) => {
    setChartShooter(shooter);
    setHighlighted(shooter === "ours" || shooter === "opponent" ? "" : shooter);
  };
  const openChart = (button: HTMLButtonElement, shooter?: string) => {
    chartLauncher.current = button;
    if (shooter) chooseShooter(shooter);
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
  useEffect(() => {
    if (chartOpen && focusChart.current && chartHeading.current) {
      focusChart.current = false;
      chartHeading.current.focus();
    }
  }, [chartOpen, data]);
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
        const gameIds = new Set(games.map(g => g.id));
        const ids = selection.startsWith("game:")
          ? [selection.slice(5)]
          : [...(includedGameIds ?? gameIds)];
        if (ids.some(id => !gameIds.has(id))) throw Error("This game is no longer available.");
        const result = await loadResults(server, team, ids, () => current);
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
  const plus = plusOpen && !personal && !practice;
  const [ledger, setLedger] = useState<{ source: Results; rows: (Results["games"][number] & {tracking: Tracking | null})[] }>();
  useEffect(() => {
    if (!plus || !data || !setup) return;
    let current = true;
    const source = data;
    async function loadTracking() {
      setLedger(undefined);
      const rows = [];
      for (let i = 0; current && i < source.games.length; i += 4) {
        rows.push(...await Promise.all(source.games.slice(i, i + 4).map(async game => {
          const tracking = game.finish_report?.started
            ? await server.command<Tracking>(team, "web_plus_minus", {
                p_game_id: game.id, p_action: "read", p_input: {},
              })
            : null;
          return { ...game, tracking };
        })));
      }
      if (current) setLedger({ source, rows });
    }
    loadTracking().catch(e => {
      if (!current) return;
      if (accessDenied(e)) onDenied();
      else setError(entryError(e));
    });
    return () => { current = false; };
  }, [plus, data, setup, server, team, reload]);
  const singleGame = selection.startsWith("game:");
  // A single game's scoreboard always uses the whole team, even on My stats.
  const box = useMemo(() => data && setup && (!personal || ownPlayer)
    ? publishedBoxRows(data, roster, personal && !singleGame ? ownPlayer : undefined)
    : null, [data, roster, setup, personal, singleGame, ownPlayer]);
  const teamFigures = useMemo(() => box && (!personal || singleGame)
    ? withPra(boxFigures(box.rows.flatMap(row => row.lines)))
    : null, [box, personal, singleGame]);
  const shootingSource = !box?.chartGames.length ? "Box scores"
    : box.officialGames.some(id => !box.chartGames.includes(id)) ? "Box scores and shot charts" : "Shot charts";
  const displayTotals = !singleGame && mode === "Totals";
  const scopedGame = singleGame ? games.find(game => game.id === selection.slice(5)) : undefined;
  const selectedResult = data?.games.find(g => g.id === scopedGame?.id);
  const gameTitle = selectedResult?.opponent ?? scopedGame?.opponent;
  const gameDate = selectedResult?.date ?? scopedGame?.date;
  const status = selectedResult?.finish_report?.status;
  const score = !practice && !error && selectedResult && data && teamFigures
    ? gamePoints(selectedResult, teamFigures.PTS, selectedCharts(data, {}).charts)
    : null;
  const gameMetadata = scopedGame && gameDate ? [
    status === "final" ? "Final" : status === "partial" ? "Partial" : "",
    personal && gameTitle ? "vs. " + gameTitle : "",
    new Date(gameDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    GAME_TYPES[scopedGame.game_type],
  ].filter(Boolean).join(" · ") : "";
  const formatAverage = (key: string, value: number | null) =>
    value == null ? "–" : key.endsWith("%") ? value.toFixed(1) + "%" : singleGame || displayTotals ? value : value.toFixed(1);
  const rows = (box?.rows ?? []).filter(row =>
    (!personal || row.id === ownPlayer) && (row.gamesPlayed > 0 || (singleGame && row.didNotPlay)));
  const personalLines = personal ? rows.flatMap(row => row.lines) : [];
  const personalAverages = playerAverages(personalLines);
  const personalFigures = withPra(boxFigures(personalLines));
  const recorded = new Set(rows.map((row) => row.id));
  const averageRows = [
    ...rows,
    ...(personal || singleGame ? [] : activeRoster)
      .filter((p) => !recorded.has(p.id.toLowerCase()))
      .map((p) => ({ ...p, lines: [], gamesPlayed: 0, didNotPlay: false })),
  ];
  const playerRows = averageRows.map(row => ({
    ...row, averages: playerAverages(row.lines), figures: withPra(boxFigures(row.lines)),
  }));
  const sortValue = (row: typeof playerRows[number]) => sort.key === "GP" || sort.key === "Games played" ? row.gamesPlayed
    : displayTotals ? figureValue(row.figures, madeKey(sort.key as LedgerKey))
      : row.averages[madeKey(sort.key as LedgerKey)]?.value ?? null;
  const unavailable = sort.key !== "Player" && !playerRows.some(row => Number.isFinite(sortValue(row)));
  const tableSort = unavailable ? { key: "Player", ascending: true } : sort;
  const sortColumn = columns.find(key => key === tableSort.key ||
    shotCounts[key as keyof typeof shotCounts]?.some(metric => metric === tableSort.key));
  const rankingTable = useRef<HTMLDivElement>(null);
  function revealSort() {
    const target = sortColumn ? averageView : averageView === "Shooting" ? "Player stats" : "Shooting";
    setAverageView(target);
    setSelectedGroups({ ...selectedGroups, [target]: "All columns" });
    requestAnimationFrame(() => {
      const header = rankingTable.current?.querySelector<HTMLButtonElement>("th[aria-sort] button[data-active=true], th[aria-sort] > button");
      header?.focus();
      header?.scrollIntoView({ block: "nearest", inline: "center" });
    });
  }
  const rankedAverages = rankedRows(playerRows, tableSort, sortValue);
  if (unavailable) rankedAverages.sort((a, b) => Number(b.gamesPlayed > 0) - Number(a.gamesPlayed > 0));
  const teamAverages = useMemo(() => {
    if (personal || practice || !data || !box || !teamFigures) return null;
    if (data.games.length === 1) {
      const played = box.rows.some(row => row.gamesPlayed > 0);
      return { forGame: played ? [teamFigures] : [], combined: teamFigures };
    }
    const forGame = data.games.flatMap(game => {
      const { rows } = publishedBoxRows(selectResultGames(data, new Set([game.id])), roster);
      // A selected game contributes to team GP once any player has a recorded appearance.
      if (!rows.some(row => row.gamesPlayed > 0)) return [];
      return [withPra(boxFigures(rows.flatMap(row => row.lines)))];
    });
    return { forGame, combined: teamFigures };
  }, [data, personal, practice, roster, box, teamFigures]);
  const teamAverage = (key: AverageKey) => {
    if (!teamAverages) return { value: null, count: 0 };
    const values = teamAverages.forGame.flatMap(game => {
      const value = figureValue(game, key);
      return value === null ? [] : [value];
    });
    if (displayTotals || key.endsWith("%"))
      return { value: figureValue(teamAverages.combined, key), count: values.length };
    return {
      value: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
      count: values.length,
    };
  };
  const ledgerValue = (key: LedgerKey, get: (key: AverageKey) => { value: number | null; count: number }, gamesPlayed: number) => {
    const pair = shotCounts[key as keyof typeof shotCounts];
    if (pair) {
      const [made, attempted] = pair.map(get);
      if (made.value == null && attempted.value == null) return "–";
      if (made.value == null || attempted.value == null || made.count !== gamesPlayed || attempted.count !== gamesPlayed)
        return <span className="courtside-incomplete">– <small>Incomplete</small></span>;
      return <>{formatAverage(pair[0], made.value)}/{formatAverage(pair[1], attempted.value)}</>;
    }
    const { value, count } = get(key as AverageKey);
    return <>{formatAverage(key, value)}
      {value != null && !displayTotals && count < gamesPlayed && <small> ({count}g)</small>}</>;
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
  const switchCategory = (next: string) => {
    if (next === category) return;
    setCategory(next);
    requestAnimationFrame(() => categoryBar.current?.querySelector<HTMLButtonElement>("button")?.focus());
  };
  const categoryControl = setup && (!personal || !!ownPlayer) && (
    <div ref={categoryBar}>
      <Tabs items={practice ? ["Game stats", "Practice shot charts"] : ["Practice shot charts"]}
        label="Stats category" value={category} onChange={switchCategory} />
    </div>
  );
  const modeControl = !singleGame && <Tabs items={["Per game", "Totals"]} label="Stat display" value={mode} onChange={setMode} />;
  const gameCount = data?.games.length;
  const partials = data?.games.filter(g => g.finish_report?.status === "partial") ?? [];
  const title = useRef<HTMLHeadingElement>(null);
  const detailPending = pendingStation(selectedGame?.finish_report);
  const pending = pendingStation(selectedResult?.finish_report);
  const coverage = selection === "all" ? "Regular season + playoffs" : "Includes scrimmages";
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
        {scopedGame && !practice && <button className="stats-back-game" onClick={() => onBackToGame(scopedGame, personal, personal ? "" : highlighted)}>‹ Back to Games</button>}
        <div className="stats-heading">
          <div>
            {!practice && (gameMetadata || gameCount != null) && <p className="stats-game-meta">
              {gameMetadata || `${gameCount} ${gameCount === 1 ? "game" : "games"} selected · ${coverage}`}
            </p>}
            <h1 ref={title} tabIndex={-1}>{!setup ? "Stats" : personal && profile ? <><span className="visually-hidden">My stats · </span>{profile.number && "#" + profile.number + " "}{profile.name}</>
              : personal ? "My stats" : gameTitle && !practice ? "vs. " + gameTitle : "Team stats"}</h1>
            {!practice && pending && <p className="game-pending">{pending}</p>}
          </div>
          {score && (score.ours !== null || score.theirs !== null) &&
            <div className="stats-game-score" role="group" aria-label={status === "final" ? "Final score" : "Recorded score"}>
              <small>Team score</small>
              <span>{score.ours ?? "—"}{score.theirs !== null && <>–{score.theirs}</>}</span>
              {score.theirs === null && <small>Opponent score pending</small>}
              {status === "final" && score.ours !== null && score.theirs !== null &&
                <b>{score.ours === score.theirs ? "T" : score.ours > score.theirs ? "W" : "L"}</b>}
            </div>}
        <div className="stats-heading-actions">
        {categoryControl}
        {setup && !practice && games.length > 0 && (!personal || !!ownPlayer) && (
          <label className="field stats-scope">
            <span className={singleGame ? "visually-hidden" : undefined}>Games included</span>
            <select aria-label="Games included"
              value={selection}
              onChange={(e) => {
                if (!singleGame) setAggregate(selection);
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
        </div>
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
            {!singleGame && !!gameCount && !plus && <div className="stats-overview">
              {!!partials.length && <details>
                <summary>{partials.length} partial team {partials.length === 1 ? "report" : "reports"}</summary>
                {partials.map(g => <button type="button" key={g.id} onClick={() => {
                  setAggregate(selection);
                  setScope("game:" + g.id);
                  requestAnimationFrame(() => title.current?.focus());
                }}>
                  {g.date} · {g.opponent} · {pendingStation(g.finish_report)}
                </button>)}
              </details>}
              <button type="button" onClick={() => document.getElementById("game-trends")?.focus()}>
                Game trends <span aria-hidden="true">↓</span>
              </button>
            </div>}
            {!personal && <div className="stats-book-tabs">
              <div role="group" aria-label="Stats display">
                <button type="button" ref={boxTab} aria-pressed={!plus && !chartOpen && averageView !== "Shooting"} onClick={() => { setPlusOpen(false); setChartOpen(false); setAverageView("Player stats"); }}>Box score</button>
                <button type="button" ref={shootingTab} aria-pressed={!plus && !chartOpen && averageView === "Shooting"} onClick={() => { setPlusOpen(false); setChartOpen(false); setAverageView("Shooting"); }}>Shooting</button>
                <button type="button" aria-pressed={chartOpen} onClick={event => { setPlusOpen(false); openChart(event.currentTarget); }}>Shot chart</button>
                <button type="button" aria-pressed={plus} onClick={() => { setChartOpen(false); setPlusOpen(true); }}>Plus/minus</button>
              </div>
              {!plus && modeControl}
            </div>}
            {plus ? ledger?.source === data ? (
              <PlusStats onBox={() => { boxTab.current?.click(); boxTab.current?.focus(); }} navigation={plusNavigation} chosen={plusRows} setChosen={setPlusRows}
                schedule={games} scope={selection} aggregate={singleGame ? aggregate : selection}
                games={ledger.rows} roster={[...ledger.rows.flatMap(g => g.finish_report?.game_roster ?? []), ...roster]} single={singleGame}
                onBack={() => setScope(aggregate)}
                onGame={id => { if (!singleGame) setAggregate(selection); setScope("game:" + id); }} />
            ) : <PageSkeleton label="Loading plus/minus" /> : <>
            <div className={"stats-ledger" + (personal ? " is-personal" : "")}>
            <div className="stats-book" hidden={!personal && chartOpen}>
            {personal ? <>
              <div className="courtside-panel-heading"><h2>Box score</h2>{modeControl}</div>
              <nav aria-label="My stats sections" className="rep-nav">
                {!!personalGames.length && <a href="#report-game-log" onClick={event => {
                  event.preventDefault();
                  document.getElementById("report-game-log")?.focus();
                }}>Game log ↓</a>}
                <a href="#report-shot-chart" onClick={event => {
                  event.preventDefault();
                  chartHeading.current?.focus();
                }}>Shot chart ↓</a>
              </nav>
              {personalLines.length > 0 && <section className="personal-totals" aria-label={displayTotals ? "My published totals" : "My published per-game averages"}>
                {[headlineStats, secondaryStats].map((metrics, index) => <dl key={index}>
                  {metrics.map(key => {
                    const { value, count } = personalAverages[key];
                    const shown = displayTotals ? figureValue(personalFigures, key) : value;
                    return <div key={key}><dt>{key}</dt><dd>{shown == null ? "–" : formatAverage(key, shown)}
                      {shown != null && !displayTotals && count < data.games.length && <GameCount count={count} />}</dd></div>;
                  })}
                </dl>)}
                <ShootingSplits figures={personalFigures} source={shootingSource} />
                <p className="muted courtside-efficiency">eFG% {personalFigures["eFG%"] ?? "–"} · TS% {personalFigures["TS%"] ?? "–"}</p>
              </section>}
              <StatsGameLog data={data} games={personalGames} roster={roster} player={ownPlayer} label="Personal game log"
                onOpen={(id, button) => { opener.current = button; setDetail(id); }} />
            </> : averageRows.length ? <div className="stats-table" ref={rankingTable}>
              <div className="rep-bar">
                <label className="rep-label">Columns
                  <select className="rep-select" value={selectedGroup} onChange={event => {
                    setSelectedGroups({ ...selectedGroups, [averageView]: event.target.value });
                  }}>
                    {[...Object.keys(groups), "All columns"].map(name => <option key={name}>{name}</option>)}
                  </select>
                </label>
                {tableSort.key !== "Player" && tableSort.key !== "GP" && (!sortColumn || hideColumn(sortColumn)) &&
                  <button type="button" className="rep-action" onClick={revealSort}>Show sort column · {tableSort.key}</button>}
                {teamAverages && <div className="rep-team" role="status">
                  <strong>Team{!singleGame && <small>{teamAverages.forGame.length} GP</small>}</strong>
                  {(metrics ?? Object.values(groups)[0]).slice(0, 3).map(key => <span key={key}>
                    <small>{key}</small><b>{ledgerValue(key, teamAverage, teamAverages.forGame.length)}</b>
                  </span>)}
                </div>}
              </div>
              <span className="stats-ranking" id="stats-ranking" role="status" aria-atomic="true">{rankingLabel(sort, unavailable)}</span>
              {!singleGame && <span className="stats-basis">Shooting percentages use combined attempts.</span>}
              <Scroller label={displayTotals || singleGame ? "Player box score" : "Player per-game averages"}>
                <table data-rep-focus={metrics ? true : undefined} className={"courtside-table" + (averageView === "Shooting" ? " is-shooting" : " is-combined")} aria-label="Player statistics" aria-describedby="stats-ranking">
                  {averageView !== "Shooting" && <>
                    <colgroup><col className="courtside-player-col" /></colgroup>
                    <colgroup span={averageMetrics.length + (singleGame ? 0 : 1)} />
                    <colgroup><col className="courtside-rate-col" span={shootingSummary.length} /></colgroup>
                  </>}
                  <thead>
                    {averageView !== "Shooting" && <tr className="courtside-groups">
                      <td aria-hidden="true" />
                      <th scope="colgroup" colSpan={averageMetrics.length + (singleGame ? 0 : 1)}>{singleGame ? "Box score" : mode}</th>
                      <th scope="colgroup" colSpan={shootingSummary.length}>Shooting</th>
                    </tr>}
                    <tr>
                      {["Player", ...(singleGame ? [] : ["GP"]), ...columns].map(key => {
                        const pair = shotCounts[key as keyof typeof shotCounts];
                        if (!pair) return <StatHeader cut={hideColumn(key)} key={key} label={key} sort={tableSort} change={setSort} />;
                        const active = pair.some(field => field === tableSort.key);
                        return <th data-rep-cut={hideColumn(key)} key={key} scope="col" aria-sort={active ? tableSort.ascending ? "ascending" : "descending" : undefined}>
                          <div className="courtside-pair-sorts">
                            {pair.map((field, index) => <button key={field} type="button" className="stat-sort"
                              data-active={tableSort.key === field}
                              aria-label={"Sort " + key + (index ? " attempts" : " makes")}
                              onClick={() => setSort(nextRanking(tableSort, field))}>
                              {index ? "Att" : key}
                              <span aria-hidden="true">{tableSort.key === field ? (tableSort.ascending ? "↑" : "↓") : ""}</span>
                            </button>)}
                          </div>
                        </th>;
                      })}
                    </tr>
                  </thead>
                  <tbody>{rankedAverages.map(row => <tr key={row.id} data-highlighted={highlighted === row.id} tabIndex={0}
                    aria-current={highlighted === row.id ? true : undefined}
                    aria-describedby="courtside-row-help"
                    onKeyDown={event => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        chooseShooter(row.id);
                      }
                    }}
                    onClick={event => {
                      if (!(event.target as HTMLElement).closest("button")) chooseShooter(row.id);
                    }}>
                    <th scope="row"><button type="button" aria-label={"View " + (row.number ? "#" + row.number + " " : "") + row.name + " shots"}
                      onClick={event => openChart(event.currentTarget, row.id)}>
                      {row.number && <span>#{row.number}</span>}<span className="stats-roster-name">{row.name}</span>
                    </button></th>
                    {!singleGame && <td>{row.gamesPlayed}</td>}
                    {singleGame && row.didNotPlay ? <td colSpan={columns.length}>Did not play (DNP)</td> : columns.map(key =>
                      <td key={key} data-rep-cut={hideColumn(key)} data-metric={key}>{ledgerValue(key, metric => displayTotals
                        ? { value: figureValue(row.figures, metric), count: row.averages[metric].count }
                        : row.averages[metric], row.gamesPlayed)}</td>
                    )}
                  </tr>)}</tbody>
                  {teamAverages && <tfoot className="stats-average-footer"><tr>
                    <th scope="row">Team</th>{!singleGame && <td>{teamAverages.forGame.length}</td>}
                    {columns.map(key => <td key={key} data-rep-cut={hideColumn(key)} data-metric={key}>
                      {ledgerValue(key, teamAverage, teamAverages.forGame.length)}
                    </td>)}
                  </tr></tfoot>}
                </table>
              </Scroller>
              <div className="stats-table-note">
                <span id="courtside-row-help">Select a name for shots. Select a stat or press Enter on the row to highlight it.</span>
                <span>{!singleGame && "GP = games played · "}{!singleGame && !displayTotals && "g = games with data for that stat · "}PRA = points + rebounds + assists</span>
              </div>
            </div> : <p>No player box scores for these games yet.</p>}
            {!!box?.chartGames.length && <p className="muted">Published shot charts supply the shooting totals for{" "}
              {box.chartGames.length} {box.chartGames.length === 1 ? "game" : "games"}. Coverage may be partial.</p>}
            </div>
            <div className="stats-chart-pane" hidden={!personal && !chartOpen}>
              {!personal && <div className="stats-chart-return">
                <button type="button" onClick={closeChart}>← Back to {averageView === "Shooting" ? "shooting" : "box score"}</button>
                <span>{gameTitle ? "vs. " + gameTitle : selection === "all" ? "All Games" : "All Games + Scrimmages"}</span>
              </div>}
              {(personal || chartOpen) && <StatsCourt key={selection + view} data={data} roster={roster}
                headingRef={chartHeading} shooter={chartShooter} setShooter={chooseShooter} shootingSource={shootingSource}
                counts={personal ? undefined : rows} teamCount={teamAverage} perGame={!singleGame && !displayTotals}
                onGame={id => {
                  if (selection === "game:" + id) return;
                  focusChart.current = true;
                  setScope("game:" + id);
                }}
                player={personal ? ownPlayer : undefined} />}
            </div>
            </div>
            {!playerView && <StatsCsvExport server={server} team={team} scope={selection}
              includedGameIds={includedGameIds} roster={roster} onDenied={onDenied} />}
            <StatTrends key={"trends:" + selection + ":" + view} data={data} roster={roster} player={personal ? ownPlayer : undefined} />
            </>}
          </>
        )}
      </div>
      {report && selectedGame && ownPlayer && (
        <section>
          <button type="button" ref={detailBack} onClick={() => setDetail("")}>
            Back to My stats
          </button>
          <h2>
            {selectedGame.date} · {selectedGame.opponent}
          </h2>
          {detailPending && <p className="game-pending">Partial · {detailPending}</p>}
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
  shootingSource,
  perGame = false,
  teamCount,
  shooter = "ours",
  setShooter,
  onGame,
}: {
  detail?: boolean;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  shooter?: string;
  setShooter?: (shooter: string) => void;
  counts?: ReturnType<typeof publishedBoxRows>["rows"];
  shootingSource?: string;
  perGame?: boolean;
  onGame?: (id: string) => void;
  teamCount?: (key: typeof averageMetrics[number]) => { value: number | null; count: number };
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
  const shotGames = new Set(shots.map(shot => shot.game?.id)).size;
  const visible = shots.filter(
    (s) => outcome === "all" || s.made === (outcome === "makes"),
  );
  const shooterPicker = !player && data.charts.length > 0 && (
    <label className="field stats-shooter">
      <span className="visually-hidden">Shooter</span>
      <select aria-label="Shooter" value={who} onChange={event => setShooter?.(event.target.value)}>
        <option value="ours">Our team</option>
        <option value="opponent">Opponent</option>
        {Array.from(players, ([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
  return (
    <section className={player ? "courtside-chart is-player" : "courtside-chart"}>
      <header className="courtside-panel-heading">
        <h2 id={player && !detail ? "report-shot-chart" : undefined} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>Shot chart</h2>
        {shooterPicker}
      </header>
      {!data.charts.length ? (
        <p>No shot charts for these games yet.</p>
      ) : (
        <>
          <details className="courtside-chart-filters"><summary>Chart filters
            {value !== "all" && <span> · {value}-pointers</span>}
            {outcome !== "all" && <span> · {outcome === "makes" ? "Makes" : "Misses"} only</span>}
          </summary>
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
          {(value !== "all" || outcome !== "all") && <button className="rep-action" type="button" onClick={event => {
            event.currentTarget.closest("details")?.querySelector("summary")?.focus();
            setValue("all");
            setOutcome("all");
          }}>Reset shot type &amp; outcome</button>}
          </details>
          {!player && <div className="courtside-chart-sidebar">
          {!!lines.length && <div className="courtside-chart-totals">
            <h3 className="rep-unfiltered">Box score before chart filters</h3>
            {[headlineStats, secondaryStats].map((keys, index) => <dl key={index} className="courtside-metrics"
              aria-label={(index ? "Additional " : "") + (perGame ? "per-game averages" : "recorded stats")}>
              {keys.map(key => {
                const average = who === "ours" ? teamCount?.(key) : averages[key];
                const value = perGame ? average?.value : figures[key];
                return <div key={key}><dt>{key}</dt><dd>{value == null ? "–" : perGame ? value.toFixed(1) : value}
                  {perGame && average && average.count > 0 && average.count < data.games.length && <GameCount count={average.count} />}
                </dd></div>;
              })}
            </dl>)}
          </div>}
          <div className="courtside-player-chart-log">
            {lines.length > 0 && shootingSource && <ShootingSplits figures={figures} source={shootingSource} />}
            {who !== "ours" && who !== "opponent" &&
              <StatsGameLog data={data} games={data.games} roster={roster} player={who} onOpen={onGame} />}
          </div>
          </div>}
          <figure className="published-court">
            <figcaption aria-live="polite">
              <span>Charted {value === "all" ? "field goals" : value + "-pointers"}</span>
              <strong>
                {shots.length
                  ? made + " of " + shots.length + " field goals made"
                  : "No recorded shots for this selection"}
                {shots.length > 0 &&
                  " · " + ((100 * made) / shots.length).toFixed(1) + "%"}
              </strong>
              <span>{outcome === "all" ? "● Make · × Miss" : outcome === "makes" ? "● Makes only" : "× Misses only"} · {visible.length} shown</span>
            </figcaption>
            <ReportCourt key={[scope, who, value, outcome, ...selected.charts.map(c => c.id)].join(":")} shots={visible} team={team} inlineDetails />
            {visible.length > 0 && <ol className="visually-hidden" aria-label="Shot locations">{visible.map(shot => {
                const x = shot.x, y = shot.y;
                const location = x == null || y == null ? "Location unavailable" :
                  (x < 1/3 ? "Left" : x > 2/3 ? "Right" : "Center") +
                  (y < 1/3 ? ", near the baseline" : y > 2/3 ? ", toward half court" : ", middle of the half court");
                return <li key={shot.id}>{location} · {shot.value}-point {shot.made ? "make" : "miss"}</li>;
              })}</ol>}
          </figure>
          {data.games.length > 1 && <p className="muted courtside-chart-coverage">
            Recorded shots from {shotGames} of {data.games.length} games.
          </p>}
          {!!selected.ambiguous.length && <p className="muted">Choose one chart per game in Chart filters to include games with multiple charts.</p>}

        </>
      )}
    </section>
  );
}
