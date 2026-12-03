import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BoxEntry } from "../src/BoxEntry.tsx";
import { demoLedger } from "../src/domain.ts";
import { encodeRecords } from "../src/server.ts";
import "../src/styles.css";

const game = demoLedger().sessions.find((s) => s.kind === "game")!;
game.manual.box[game.players[1].id] = {
  points: "2",
  twosMade: "1",
  twosMissed: "0",
};

function Fixture() {
  const [manual, setManual] = useState(game.manual);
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
        onChange={setManual}
        shared
        onOpenChart={() => {}}
        quickGame={{
          key: game.id,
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
