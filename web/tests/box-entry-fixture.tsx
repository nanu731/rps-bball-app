import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BoxEntry } from "../src/BoxEntry.tsx";
import { demoLedger } from "../src/domain.ts";
import { encodeRecords } from "../src/server.ts";
import "../src/styles.css";

const rail = location.pathname === "/quick-rail-fixture";
const game = demoLedger().sessions.find((s) => s.kind === "game")!;
if (rail) {
  game.id = "test-only-rail-game";
  game.players.forEach((player, index) => { player.id = `test-only-rail-player-${index}`; });
}
game.manual.box[game.players[1].id] = { points: "2", twosMade: "1", twosMissed: "0" };
if (rail && new URLSearchParams(location.search).has("partial")) {
  game.manual.box[game.players[1].id] = { points: "4", twosMade: "2", assists: "0" };
}

function Fixture() {
  const [manual, setManual] = useState(() => {
    const saved = rail ? sessionStorage.getItem("test-only-rail-draft") : null;
    return saved ? JSON.parse(saved) as typeof game.manual : game.manual;
  });
  const [available, setAvailable] = useState(true);
  const players = available ? game.players : game.players.slice(0, 1);
  const records = encodeRecords(manual, "box_scores", game.id, players);
  return (
    <>
      <button onClick={() => setAvailable(!available)}>
        {available ? "Make second player unavailable" : "Restore second player"}
      </button>
      <output aria-label="Box score points to save">
        {records.reduce(
          (sum, row) => sum + ("values" in row ? (row.values?.points ?? 0) : 0),
          0,
        )}
      </output>
      <BoxEntry
        manual={manual}
        players={players}
        onChange={next => {
          if (rail) sessionStorage.setItem("test-only-rail-draft", JSON.stringify(next));
          setManual(next);
        }}
        shared
        onOpenChart={() => {}}
        quickGame={{
          key: game.id,
          opponentEntry: rail,
          title: game.title,
          date: game.date,
          venue: game.venue,
          saveStatus: "Synthetic test",
        }}
      />
    </>
  );
}
createRoot(document.querySelector("main")!).render(<Fixture />);
