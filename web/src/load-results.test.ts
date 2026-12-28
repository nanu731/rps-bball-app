import test from "node:test";
import assert from "node:assert/strict";
import { ServerError } from "./server.ts";
import { loadResults } from "./load-results.ts";

function fixture(respond: (ids: string[]) => unknown = rows) {
  const calls: string[][] = [];
  const server = { async command<T>(team: string, method: string, args: Record<string, unknown>) {
    assert.equal(team, "team");
    const ids = (args.p_game_ids ?? [args.p_game_id]) as string[];
    assert.equal(method, ids.length === 1 ? "web_results" : "web_results_batch");
    calls.push(ids);
    return respond(ids) as T;
  }};
  return { calls, read: (ids: string[], current = () => true) => loadResults(server, "team", ids, current) };
}
function rows(ids: string[]) {
  return { games: ids.slice().reverse().map(id => ({id})), versions: [], charts: [] };
}

test("30 games use one call, 61 use three, preserving selection order", async () => {
  for (const n of [0, 1, 30, 31, 61]) {
    const ids = Array.from({length:n}, (_, i) => String(i));
    const {calls, read} = fixture();
    assert.deepEqual((await read(ids)).games.map(g => g.id), ids);
    assert.equal(calls.length, Math.ceil(n / 30));
    assert.deepEqual(calls.flat(), ids);
  }
});
test("split oversized results but never retry denied access", async () => {
  const {read,calls} = fixture(ids => {
    if (ids.length > 1) throw new ServerError("22023");
    if (ids[0] === "b") throw new ServerError("42501");
    return rows(ids);
  });
  await assert.rejects(read(["a","b"]), {code:"42501"});
  assert.deepEqual(calls,[["a","b"],["a"],["b"]]);
});
test("reject missing, repeated and unrelated game data", async () => {
  for (const reply of [rows(["a"]), rows(["b","b"]), rows(["a","c"]),
    {...rows(["a","b"]), versions:[{game_id:"c"}]}, {...rows(["a","b"]), charts:[{game_id:"c"}]}]) {
    await assert.rejects(fixture(() => reply).read(["a","b"]), /matched/);
  }
});
