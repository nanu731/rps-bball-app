import { useState } from "react";
import { boxFigures, type StatLine } from "./box-score.ts";
import { Scroller } from "./ui.tsx";

export function BoxScoreHeading({ points, matchup, player }: {
  points: ReturnType<typeof boxFigures>["PTS"];
  matchup?: { opponent: string; date: string };
  player: boolean;
}) {
  return (
    <header className="box-mast">
      <div>
        <h3>Box score</h3>
        {matchup && <p className="box-opponent">vs. {matchup.opponent}</p>}
        {matchup && <time dateTime={matchup.date}>{matchup.date}</time>}
      </div>
      <div className="box-points">
        <strong>{points ?? "–"}</strong>
        <span>{player ? "Player points" : "Team points"}</span>
      </div>
    </header>
  );
}

export function GameBoxScore({
  rows,
  teamLabel = "Team",
  showHeading = true,
  totals = boxFigures(rows.flatMap(p => p.lines)),
}: {
  rows: { id: string; name: string; number?: string; lines: StatLine[]; didNotPlay?: boolean }[];
  teamLabel?: string;
  showHeading?: boolean;
  totals?: ReturnType<typeof boxFigures>;
}) {
  const [shooting, setShooting] = useState(false);
  const keys: (keyof typeof totals)[] = shooting
    ? ["FG", "FG%", "2PT", "2P%", "3PT", "3P%", "FT", "FT%", "eFG%", "TS%"]
    : ["PTS", "REB", "AST", "STL", "BLK", "TOV", "OREB", "DREB", "PF", "CHG"];
  const percentages = { FG: totals["FG%"], "3PT": totals["3P%"], FT: totals["FT%"] };
  return (
    <section className="game-box" aria-label="Basketball box score">
      {showHeading && <BoxScoreHeading points={totals.PTS} player={teamLabel !== "Team"} />}
      <dl className="box-strip" aria-label={teamLabel + " totals"}>
        {(["FG", "3PT", "FT", "TOV", "REB", "AST"] as const).map((k) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {totals[k] ?? "–"}
              {(k === "FG" || k === "3PT" || k === "FT") && (
                <small>{percentages[k] ?? "–"}</small>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="box-switch" role="group" aria-label="Box score columns">
        <button
          type="button"
          aria-pressed={!shooting}
          onClick={() => setShooting(false)}
        >
          Player stats
        </button>
        <button
          type="button"
          aria-pressed={shooting}
          onClick={() => setShooting(true)}
        >
          Shooting
        </button>
      </div>
      <Scroller label="Player box score">
        <table>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {keys.map((k) => (
                <th key={k} scope="col">
                  {k}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const s = boxFigures(p.lines);
              return (
                <tr key={p.id}>
                  <th scope="row">
                    <span className="box-identity">
                      <span className="box-jersey">{p.number ? "#" + p.number : p.name.trim().slice(0, 1)}</span>
                      <span>{p.name}</span>
                    </span>
                  </th>
                  {p.didNotPlay ? (
                    <td colSpan={keys.length}>Did not play (DNP)</td>
                  ) : keys.map((k) => (
                    <td key={k}>{s[k] ?? "–"}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{teamLabel}</th>
              {keys.map((k) => (
                <td key={k}>{totals[k] ?? "–"}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </Scroller>
      <small>
        {shooting
          ? "Shots are makes/attempts. eFG% weights threes. TS% includes free throws."
          : "PF = fouls. CHG = charges drawn."}{" "}
        A dash means unavailable.
      </small>
      {rows.some((p) =>
        p.lines.some(
          (l) =>
            l.points != null &&
            l.points !== "" &&
            ["twosMade", "threesMade", "freeThrowsMade"].some(
              (k) => l[k] == null || l[k] === "",
            ),
        ),
      ) && (
        <p className="muted">
          Some scoring lines are incomplete. Points include the entered totals
          for those lines.
        </p>
      )}
    </section>
  );
}
