import { useEffect, useState } from "react";
import { boxFigures } from "./box-score.ts";
import { CourtDiagram } from "./Capture.tsx";
import { entryError, type Player } from "./domain.ts";
import { GameBoxScore } from "./GameBoxScore.tsx";
import {
  publishedBoxRows,
  selectedCharts,
  summarizeResults,
  type Results,
} from "./results.ts";
import { CoreServer, ServerError, type Game } from "./server.ts";
import { Notice, Scroller, Tabs } from "./ui.tsx";

const averages = ["PTS", "REB", "AST", "STL", "BLK", "TOV"] as const;

export function Stats({
  server,
  team,
  games,
  roster,
  activeRoster,
  onDenied,
}: {
  server: CoreServer;
  team: string;
  games: Game[];
  roster: Player[];
  activeRoster: Player[];
  onDenied: () => void;
}) {
  const [scope, setScope] = useState("all");
  const [seasons, setSeasons] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [reload, retry] = useState(0);
  const [mode, setMode] = useState("Per game");
  useEffect(() => {
    let current = true;
    const denied = (e: unknown) =>
      e instanceof ServerError &&
      ["401", "403", "42501", "account_changed"].includes(e.code);
    async function load() {
      setData(null);
      setError("");
      try {
        const options = await server.rows<{ id: string; name: string }>(
          "web_seasons",
          "id,name",
          { team_id: team },
        );
        if (!current) return;
        setSeasons(options);
        const result: Results = { games: [], versions: [], charts: [] };
        const gameIds = new Set(games.map((g) => g.id));
        async function read(gameId: string | null, seasonId: string | null) {
          const part = await server.command<Results>(team, "web_results", {
            p_game_id: gameId,
            p_season_id: seasonId,
          });
          if (
            !Array.isArray(part.games) ||
            !Array.isArray(part.versions) ||
            !Array.isArray(part.charts) ||
            part.games.some(
              (g) => !gameIds.has(g.id) || (gameId !== null && g.id !== gameId),
            ) ||
            part.charts.some((c) => !part.games.some((g) => g.id === c.game_id))
          ) {
            throw Error("These results could not be matched to this team.");
          }
          return part;
        }
        if (scope.startsWith("season:")) {
          Object.assign(result, await read(null, scope.slice(7)));
        } else {
          const ids = scope === "all" ? [...gameIds] : [scope.slice(5)];
          for (let i = 0; current && i < ids.length; i += 4) {
            const batch = await Promise.all(
              ids.slice(i, i + 4).map((id) => read(id, null)),
            );
            for (const part of batch) {
              result.games.push(...part.games);
              result.versions.push(...part.versions);
              result.charts.push(...part.charts);
            }
          }
        }
        if (!current) return;
        summarizeResults(result);
        setData(result);
      } catch (e) {
        if (!current) return;
        if (denied(e)) onDenied();
        else setError(entryError(e));
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [server, team, games, scope, reload]);
  const box = data ? publishedBoxRows(data, roster) : null;
  const rows = (box?.rows ?? [])
    .map((row) => ({
      ...row,
      lines: row.lines.filter((line) =>
        Object.values(line).some((v) => v != null && v !== ""),
      ),
    }))
    .filter((row) => row.lines.length);
  const recorded = new Set(rows.map((row) => row.id));
  const averageRows = [
    ...rows,
    ...activeRoster
      .filter((p) => !recorded.has(p.id.toLowerCase()))
      .map((p) => ({ ...p, lines: [] })),
  ];
  return (
    <section className="team-stats">
      <div className="section-heading">
        <h1>Stats</h1>
      </div>
      <label className="field stats-scope">
        Games included
        <select
          value={scope}
          onChange={(e) => {
            setData(null);
            setScope(e.target.value);
          }}
        >
          <option value="all">All games</option>
          {!!seasons.length && (
            <optgroup label="Seasons">
              {seasons.map((s) => (
                <option key={s.id} value={"season:" + s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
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
      </label>
      {error ? (
        <Notice error>
          {error}{" "}
          <button onClick={() => retry((n) => n + 1)}>Retry stats</button>
        </Notice>
      ) : !data ? (
        <p role="status">Loading stats…</p>
      ) : (
        <>
          <h2>Player and team stats</h2>
          {averageRows.length ? (
            <>
              <Tabs
                items={["Per game", "Totals"]}
                label="Stat display"
                value={mode}
                onChange={setMode}
              />
              {mode === "Totals" ? (
                rows.length ? (
                  <GameBoxScore rows={rows} showHeading={false} />
                ) : (
                  <p>No recorded totals yet.</p>
                )
              ) : (
                <>
                  <Scroller label="Player per-game averages">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Player</th>
                          <th scope="col">Games recorded</th>
                          {averages.map((k) => (
                            <th key={k} scope="col">
                              {k}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {averageRows.map((row) => {
                          const lines = row.lines.map((line) =>
                            boxFigures([line]),
                          );
                          return (
                            <tr key={row.id}>
                              <th scope="row">{row.name}</th>
                              <td>{lines.length}</td>
                              {averages.map((k) => {
                                const known = lines.flatMap((line) =>
                                  line[k] === null ? [] : [line[k]],
                                );
                                return (
                                  <td key={k}>
                                    {known.length
                                      ? (
                                          known.reduce((a, b) => a + b, 0) /
                                          known.length
                                        ).toFixed(1)
                                      : "–"}
                                    {known.length > 0 &&
                                      known.length < lines.length && (
                                        <small> ({known.length}g)</small>
                                      )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Scroller>
                  <p className="muted">
                    Each average uses games with that stat recorded. A smaller
                    game count appears beside the average. A dash means no
                    entry.
                  </p>
                </>
              )}
            </>
          ) : (
            <p>No player box scores for these games yet.</p>
          )}
          {!!box?.chartGames.length && (
            <p className="muted">
              Recorded court shots supply the shooting totals for{" "}
              {box.chartGames.length}{" "}
              {box.chartGames.length === 1 ? "game" : "games"}. Coverage may be
              partial.
            </p>
          )}
          <StatsCourt key={scope} data={data} roster={roster} />
        </>
      )}
    </section>
  );
}

function StatsCourt({ data, roster }: { data: Results; roster: Player[] }) {
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [who, setWho] = useState("ours");
  const [value, setValue] = useState("all");
  const [outcome, setOutcome] = useState("all");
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
      .map((e) => ({ ...e, id: c.id + ":" + e.id })),
  );
  const made = shots.filter((s) => s.made).length;
  const visible = shots.filter(
    (s) => outcome === "all" || s.made === (outcome === "makes"),
  );
  return (
    <section>
      <h2>Shot chart</h2>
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
            <label className="field">
              Shooter
              <select value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="ours">Our team</option>
                <option value="opponent">Opponent</option>
                {Array.from(players, ([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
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
          <figure className="published-court">
            <figcaption aria-live="polite">
              <strong>
                {made} of {shots.length} field goals made
                {shots.length > 0 &&
                  " · " + ((100 * made) / shots.length).toFixed(1) + "%"}
              </strong>
              <span>● Make · × Miss · {visible.length} shown</span>
            </figcaption>
            <CourtDiagram events={visible} team={team} />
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
