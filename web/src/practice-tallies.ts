import type { CoreServer } from "./server.ts";
import { parseShootingHoop } from "./practice-shooting.ts";

export type ShootingTally = { session_id: string; occurrence_id: string; player_id: string; hoop: string; spot: string; makes: number; misses: number };

export async function practiceTallies(server: CoreServer, team: string, filters: Record<string, string> = {}) {
  const rows = await server.rows<ShootingTally>("web_practice_shooting_tallies",
    "session_id,occurrence_id,player_id,hoop,spot,makes,misses", { team_id: team, ...filters }, "session_id,occurrence_id,player_id,spot");
  for (const row of rows) {
    const drill = parseShootingHoop(row.hoop)?.drill;
    if (drill?.id !== row.occurrence_id || drill?.format !== 25 ||
        ![row.makes,row.misses].every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error("The practice shooting totals could not be verified.");
  }
  return rows;
}

export function chartTallies(rows: ShootingTally[]) {
  return rows.flatMap(row => [
    { playerID: row.player_id, hoop: row.hoop, format: 25, spot: row.spot, make: true, count: row.makes },
    { playerID: row.player_id, hoop: row.hoop, format: 25, spot: row.spot, make: false, count: row.misses },
  ].filter(entry => entry.count > 0));
}

export type ChartShot = { spot: string; make: boolean; estimated?: boolean; count?: number };

export function shotCounts(shots: ChartShot[]) {
  let made = 0, attempts = 0;
  for (const shot of shots) {
    const count = shot.count ?? 1;
    attempts += count;
    if (shot.make) made += count;
  }
  return { made, attempts };
}
