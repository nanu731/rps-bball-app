export function recorderName(name: string, roster: readonly { name: string }[]) {
  const [first, ...rest] = name.trim().split(/\s+/);
  const matches = roster.filter(player =>
    player.name.trim().split(/\s+/)[0].toLowerCase() === first.toLowerCase()
  );
  const last = rest.at(-1);
  return matches.length > 1 && last ? first + " " + last[0] + "." : first;
}
