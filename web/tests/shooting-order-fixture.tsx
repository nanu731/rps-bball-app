import { createRoot } from "react-dom/client";
import { useState } from "react";
import { SpotShooting } from "../src/SpotShooting";
import { type Session, demoLedger, longShootingDrill, spotShootingDrill } from "../src/domain";
import { shootingOccurrence } from "../src/practice-shooting";

function Fixture() {
  const params = new URLSearchParams(location.search);
  const [session, setSession] = useState<Session>(() => {
    const saved = sessionStorage.getItem("fixture");
    if (saved) return JSON.parse(saved);
    const sample = demoLedger().sessions[0];
    const template = params.get("minutes") === "25" ? longShootingDrill : spotShootingDrill;
    const row = { ...sample.plan[0], template, name: template.name };
    return {
      ...sample,
      plan: [row, { ...row, id: "00000000-0000-4000-8000-000000000001" }],
      observations: [],
      players: ["Avery", "Jordan", "Bryce", "Alexandria Washington-Montgomery"]
        .slice(0, Number(params.get("size")))
        .map((name, i) => ({
          id: String(i),
          name,
          number: String(i),
          version: 1,
        })),
    };
  });
  return (
    <SpotShooting
      session={session}
      occurrence={shootingOccurrence(session.plan[1])}
      phoneSaveStatus="Held in this test tab"
      onChange={(next) => {
        sessionStorage.setItem("fixture", JSON.stringify(next));
        setSession(next);
      }}
    />
  );
}
createRoot(document.querySelector("main")!).render(<Fixture />);
