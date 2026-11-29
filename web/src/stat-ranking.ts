import { boxFigures, type StatLine } from "./box-score.ts";

export const averageMetrics = ["PRA", "PTS", "REB", "AST", "STL", "BLK", "TOV", "OREB", "DREB", "PF", "CHG"] as const;

export function withPra(figures: ReturnType<typeof boxFigures>) {
  const { PTS, REB, AST } = figures;
  const pra = PTS == null || REB == null || AST == null ? null : PTS + REB + AST;
  return { ...figures, PRA: Number.isSafeInteger(pra) ? pra : null };
}

export function playerAverages(lines: StatLine[]) {
  const figures = lines.map(line => withPra(boxFigures([line])));
  return Object.fromEntries(averageMetrics.map(metric => {
    const values = figures.flatMap(line => line[metric] == null ? [] : [line[metric]]);
    return [metric, {
      value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
      count: values.length,
    }];
  })) as Record<typeof averageMetrics[number], { value: number | null; count: number }>;
}

export type Sort = { key: string; ascending: boolean };
export const defaultRanking: Sort = { key: "PRA", ascending: false };

export function nextRanking(sort: Sort, key: string): Sort {
  return { key, ascending: sort.key === key ? !sort.ascending : key === "Player" };
}

// Shooting pairs rank by makes; a missing make count stays unknown.
export function rankedRows<R extends { id: string; name: string; didNotPlay?: boolean }>(
  rows: R[], sort: Sort, metric: (row: R) => string | number | null,
) {
  const value = (row: R) => Number.parseFloat(String(metric(row)));
  return [...rows].sort((a, b) => {
    const byName = a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
    if (!!a.didNotPlay !== !!b.didNotPlay) return a.didNotPlay ? 1 : -1;
    if (sort.key === "Player") return sort.ascending ? byName : -byName;
    const left = value(a), right = value(b);
    if (Number.isNaN(left) !== Number.isNaN(right)) return Number.isNaN(left) ? 1 : -1;
    return (sort.ascending ? left - right : right - left) || byName;
  });
}
