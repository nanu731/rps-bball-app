export type RosterImportRow = { first: string; last: string; number: string };

export function parseRosterCsv(text: string): RosterImportRow[] {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trimEnd().split("\n");
  if (lines.shift() !== "first_name,last_name,jersey_number" || !lines.length || lines.length > 40)
    throw Error("Use the header first_name,last_name,jersey_number and include 1–40 players.");
  return lines.map((line, index) => {
    const fields = [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^",]*))(?=,|$)/g)];
    if (fields.length !== 3 || fields.map((field) => field[0]).join("") !== line)
      throw Error(`Check CSV row ${index + 2} for an extra field or unmatched quote.`);
    const [first, last, number] = fields.map((field) => (field[1]?.replaceAll('""', '"') ?? field[2]).trim());
    if (!first || first.length > 49 || !last || last.length > 50 || /[\x00-\x1f\x7f\ufffd]/.test(first + last) || !/^[0-9]{1,10}$/.test(number))
      throw Error(`Enter valid names and a jersey number on CSV row ${index + 2}.`);
    return { first, last, number };
  });
}

export function rosterDuplicate(row: RosterImportRow, players: { display_name: string; number: string }[]) {
  const name = `${row.first.trim()} ${row.last.trim()}`.toLowerCase();
  return players.some((p) => p.display_name.trim().toLowerCase() === name || (!!row.number.trim() && p.number === row.number.trim()));
}
