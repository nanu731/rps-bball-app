import { usePageValue, PageSkeleton } from "./PageMemory.tsx";
import { useEffect, useState } from "react";
import { currentObservations, entryError, type Observation, type Player } from "./domain.ts";
import { parseShootingHoop, shootingFormats, shootingProtocol } from "./practice-shooting.ts";
import { CoreServer, ServerError } from "./server.ts";
import { shootingPercent, SpotChart } from "./SpotChart.tsx";
import { readShots } from "./SpotShooting.tsx";
import { chartTallies, practiceTallies, shotCounts, type ChartShot } from "./practice-tallies.ts";
import { Notice } from "./ui.tsx";

type PracticeRow = {
  id: string;
  team_id: string;
  kind: string;
  accepted_snapshot_id: string;
  saved: {
    id: string;
    team_id: string;
    session_id: string;
    practice_id: string;
    kind: string;
    date: string;
    observations: Observation[];
  };
};
type Attempt = ChartShot & { date: string; playerID: string; hoop: string; format: number };

export function PracticeShotCharts({ server, team, player, roster, onDenied }: {
  server: CoreServer; team: string; player?: string; roster: Player[]; onDenied: () => void;
}) {
  const [attempts, setAttempts] = usePageValue<Attempt[] | null>("practice-shots", null, player ?? "team");
  const [error, setError] = useState("");
  const [reload, retry] = useState(0);
  const [shooter, setShooter] = usePageValue("practice-shooter", "", player ?? "team");
  const [format, setFormat] = usePageValue("practice-format", "all", player ?? "team");
  const [date, setDate] = usePageValue("practice-date", "all", player ?? "team");

  useEffect(() => {
    let current = true;
    async function load() {
      setError("");
      await server.access(team);
      // Join the accepted pointer so a reopened practice still shows the last team save.
      const [rows, tallies] = await Promise.all([server.rows<PracticeRow>("web_sessions",
        "id,team_id,kind,accepted_snapshot_id," +
        "saved:web_session_snapshots!web_sessions_team_id_id_accepted_snapshot_id_fkey!inner(" +
        "id,team_id,session_id,practice_id:document->session->>id,kind:document->session->>kind," +
        "date:document->session->>date,observations:document->session->observations)",
        { team_id: team, kind: "practice" }), practiceTallies(server, team, player ? {player_id:player} : {})]);
      const shots = rows.flatMap(({ id, team_id, kind, accepted_snapshot_id, saved }) => {
        if (!saved || team_id !== team || kind !== "practice" || saved.team_id !== team ||
            saved.session_id !== id || saved.practice_id !== id || saved.kind !== "practice" ||
            !accepted_snapshot_id || saved.id !== accepted_snapshot_id || !Array.isArray(saved.observations)) {
          throw Error("These saved practice results could not be matched to this team.");
        }
        return [...readShots(currentObservations(saved.observations), saved.observations), ...chartTallies(tallies.filter(r => r.session_id === id))]
          .filter((shot) => !player || shot.playerID.toLowerCase() === player)
          .map((shot) => ({ ...shot, playerID: shot.playerID.toLowerCase(), date: saved.date }));
      });
      if (current) setAttempts(shots);
    }
    load().catch((e) => {
      if (!current) return;
      if (e instanceof ServerError && ["401", "403", "42501", "account_changed"].includes(e.code)) onDenied();
      else setError(entryError(e));
    });
    return () => { current = false; };
  }, [server, team, player, reload]);

  if (error) return <Notice error>{error} <button onClick={() => retry(n => n + 1)}>Retry practice stats</button></Notice>;
  if (!attempts) return <PageSkeleton label="Loading practice shooting" />;
  if (!attempts.length) return <p>{player ? "No practice shooting attempts have been saved for you yet." : "No practice shooting attempts have been saved for this team yet."}</p>;

  const labels = new Map(roster.map(p => [p.id.toLowerCase(), p.number ? `#${p.number} ${p.name}` : p.name]));
  const shooters = [...new Set(attempts.map(shot => shot.playerID))];
  const playerLabel = (id: string) => labels.get(id) ?? "Former roster player";
  const name = player || shooter ? playerLabel(player || shooter) : "Team";
  const dates = [...new Set(attempts.map((shot) => shot.date))].sort().reverse();
  const filtered = attempts.filter((shot) => (!shooter || shot.playerID === shooter) && (format === "all" || String(shot.format) === format)
    && (date === "all" || shot.date === date));
  // The two protocols use different saved labels for the same top-of-key three.
  const chartSpot = (spot: string) => spot === "Top of the key" ? "Top of key three" : spot;
  const protocols = new Set(filtered.map(shot => shootingProtocol(parseShootingHoop(shot.hoop)?.drill)));
  const locations = [...new Set([...protocols].flatMap(drill => drill.rotations.flat().map(chartSpot)))];
  const {made, attempts: total} = shotCounts(filtered);
  const filters = <div className="field-grid stats-filters">
      {!player && <label className="field">Player
        <select value={shooter} onChange={e => setShooter(e.target.value)}>
          <option value="">All players</option>
          {shooters.sort((a, b) => playerLabel(a).localeCompare(playerLabel(b), undefined, { numeric: true })).map(id =>
            <option key={id} value={id}>{playerLabel(id)}</option>)}
        </select>
      </label>}
      <label className="field">Drill
        <select value={format} onChange={e => setFormat(e.target.value)}>
          <option value="all">All shooting drills</option>
          {Object.entries(shootingFormats).map(([key, drill]) => <option key={key} value={key}>{drill.title}</option>)}
        </select>
      </label>
      <label className="field">Practice date
        <select value={date} onChange={e => setDate(e.target.value)}>
          <option value="all">All practice dates</option>
          {dates.map(d => <option key={d}>{d}</option>)}
        </select>
      </label>
    </div>;
  return <section aria-label="Practice shooting">
    {filtered.length > 0 && <p>{made}/{total} made · {shootingPercent(made, total)}</p>}
    {filters}
    {filtered.length ? <>
      <SpotChart key={[shooter, format, date].join(":")} name={name} locations={locations}
        shots={filtered.map(shot => ({ ...shot, spot: chartSpot(shot.spot) }))} />
    </> : <p>No practice shooting attempts for this selection.</p>}
  </section>;
}
