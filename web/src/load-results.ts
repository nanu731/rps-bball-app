import { finishedStatResults, type Results } from "./results.ts";
import { ServerError, type CoreServer } from "./server.ts";

export async function loadResults(server: Pick<CoreServer, "command">, team: string, ids: string[], current: () => boolean) {
  const result: Results = { games: [], versions: [], charts: [] };
  async function read(scope: string[]): Promise<void> {
    if (!current()) return;
    let part: Results;
    try {
      part = scope.length === 1
        ? await server.command<Results>(team, "web_results", { p_game_id: scope[0], p_season_id: null })
        : await server.command<Results>(team, "web_results_batch", { p_game_ids: scope });
    } catch (error) {
      // The database caps each response at 4 MiB. Never retry an access denial.
      if (scope.length === 1 || !(error instanceof ServerError) || error.code !== "22023") throw error;
      const mid = Math.ceil(scope.length / 2);
      await read(scope.slice(0, mid));
      return read(scope.slice(mid));
    }
    if (!current()) return;
    const games = new Map(part?.games?.map(g => [g.id, g]));
    if (!Array.isArray(part?.games) || !Array.isArray(part.versions) || !Array.isArray(part.charts) ||
        games.size !== scope.length || part.games.length !== scope.length ||
        scope.some(id => !games.has(id)) ||
        [...part.versions, ...part.charts].some(row => !games.has(row.game_id))) {
      throw Error("These results could not be matched to this team.");
    }
    // Preserve the selected game order even when the database sorts by date.
    const finished = finishedStatResults(part);
    for (const id of scope) {
      result.games.push(games.get(id)!);
      result.versions.push(...finished.versions.filter(v => v.game_id === id));
      result.charts.push(...finished.charts.filter(c => c.game_id === id));
    }
  }
  for (let i = 0; current() && i < ids.length; i += 30) await read(ids.slice(i, i + 30));
  return result;
}
