import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRosterCsv, rosterDuplicate } from "./roster-import.ts";

test("roster preview preserves quoted names and jersey zeroes", () => {
  assert.deepEqual(parseRosterCsv('\uFEFFfirst_name,last_name,jersey_number\r\n"Sam, Jr.","O""Brien",00\r\n'),
    [{ first: "Sam, Jr.", last: 'O"Brien', number: "00" }]);
  assert.equal(rosterDuplicate({ first: "Sam", last: "Doe", number: "0" }, [{ display_name: "SAM DOE", number: "00" }]), true);
  assert.equal(rosterDuplicate({ first: "Ann", last: "Doe", number: "0" }, [{ display_name: "Sam Doe", number: "00" }]), false);
});

test("malformed records never make it to roster preview", () => {
  for (const row of ['Sam,"Broken,00', 'Sam,,00', 'Sam,Doe,-1', 'Sam,Doe,2,extra', 'Sam,Doe,2\n\nJill,Doe,3'])
    assert.throws(() => parseRosterCsv("first_name,last_name,jersey_number\n" + row));
});
