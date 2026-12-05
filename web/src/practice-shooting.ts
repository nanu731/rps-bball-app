import { longShootingDrill, spotShootingDrill, type PlanItem } from "./domain.ts";

export type ShootingOccurrence = { id: string; format: 12 | 25; version?: 2 };

const midrange = [
  ["Right elbow", "Right short corner"],
  ["Left elbow", "Right elbow"],
  ["Left short corner", "Left elbow"],
];
const perimeter = ["Left corner three", "Left wing three", "Top of key three", "Right wing three", "Right corner three"];
const legacyLong = {
  title: longShootingDrill.name,
  rotations: [...midrange,
    ["Right corner three", "Right elbow three"],
    ["Right elbow three", "Top of key three"],
    ["Top of key three", "Left elbow three"],
    ["Left elbow three", "Left corner three"],
  ],
  starts: ["Right elbow", "Right elbow", "Left elbow", "Right corner three",
    "Right elbow three", "Top of key three", "Left elbow three"],
};
export const shootingFormats = {
  12: {
    title: spotShootingDrill.name,
    rotations: [...midrange, ["Top of the key"]],
    starts: ["Right elbow", "Right elbow", "Left elbow", "Top of the key"],
  },
  25: {
    title: longShootingDrill.name,
    rotations: [...midrange, ...perimeter.map(spot => [spot])],
    starts: ["Right elbow", "Right elbow", "Left elbow", ...perimeter],
  },
};

export type StartingSide = "left" | "right";

function mirrorLocation(spot: string) {
  return spot.replace(/^Left|^Right/, side => side === "Left" ? "Right" : "Left");
}

function mirrorProtocol(protocol: typeof shootingFormats[12]) {
  return { ...protocol, rotations: protocol.rotations.map(row => row.map(mirrorLocation)), starts: protocol.starts.map(mirrorLocation) };
}
const leftFormats = { 12: mirrorProtocol(shootingFormats[12]), 25: mirrorProtocol(shootingFormats[25]) };

export function shootingProtocol(drill?: ShootingOccurrence, side: StartingSide = "right") {
  if (drill && side === "left" && (drill.format === 12 || drill.version === 2)) return leftFormats[drill.format];
  return drill?.format === 25 && !drill.version ? legacyLong : shootingFormats[drill?.format ?? 12];
}

export function shootingOccurrence(row: Pick<PlanItem, "id" | "template">): ShootingOccurrence | undefined {
  if (row.template?.id === spotShootingDrill.id) return { id: row.id, format: 12 };
  if (row.template?.id === longShootingDrill.id) return { id: row.id, format: 25, ...(row.template.version === 2 ? { version: 2 as const } : {}) };
}

export function parseShootingHoop(note: string) {
  const key = note.split(" · ", 1)[0];
  const match = /^(Hoop [1-9]\d?)(?: \/ Run ([1-9]\d{0,15})| \/ Drill ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}) \/ (12|25|25v2)( \/ Left)?)?$/.exec(key);
  if (!match || (match[5] && match[4] === "25")) return undefined;
  const drill: ShootingOccurrence | undefined = match[3]
    ? { id: match[3], format: match[4] === "12" ? 12 : 25, ...(match[4] === "25v2" ? { version: 2 as const } : {}) }
    : undefined;
  const run = Number(match[2] ?? 1);
  if (!Number.isSafeInteger(run)) return undefined;
  const side: StartingSide = match[5] ? "left" : "right";
  return { key, side, hoop: match[1], run, drill, scope: drill ? drill.id : "run-" + run };
}

export function shootingHoop(hoop: string, run: number, drill?: ShootingOccurrence, side: StartingSide = "right") {
  return drill ? `${hoop} / Drill ${drill.id} / ${drill.format}${drill.version === 2 ? "v2" : ""}${side === "left" && (drill.format === 12 || drill.version === 2) ? " / Left" : ""}` : run === 1 ? hoop : `${hoop} / Run ${run}`;
}

export function shootingHoopLabel(key: string) {
  const parsed = parseShootingHoop(key);
  return parsed?.drill ? parsed.hoop + " · " + shootingFormats[parsed.drill.format].title : key;
}

export function isShootingFinished(note: string, count: string | undefined) {
  const parsed = parseShootingHoop(note);
  return !!parsed && Number(count) === shootingProtocol(parsed.drill).rotations.length + 1;
}


export function shootingPlanName(row: Pick<PlanItem, "id" | "name" | "template">) {
  return row.name === "Spot shooting" && shootingOccurrence(row)?.format === 12 ? shootingFormats[12].title : row.name;
}
