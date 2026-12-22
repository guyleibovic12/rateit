// The one scale the whole season runs on. Raters vote on it, the buyer decides on
// it, and the franchise stores see the result as a recommended carton quantity.

export type Level = 1 | 2 | 3 | 4;

export const LEVELS: { value: Level; label: string; detail: string; short: string }[] = [
  { value: 1, label: "לא להביא", detail: "לא נכנס לקולקציה", short: "לא להביא" },
  { value: 2, label: "להביא", detail: "בלי השלמות", short: "בלי השלמות" },
  { value: 3, label: "דגם טוב", detail: "2 קרטונים", short: "דגם טוב" },
  { value: 4, label: "דגם מצוין", detail: "להביא הרבה", short: "דגם מצוין" },
];

export const isLevel = (v: unknown): v is Level => v === 1 || v === 2 || v === 3 || v === 4;

/** Recommended cartons per store for each level that enters the collection. */
export type CartonsByLevel = Record<2 | 3 | 4, number>;
export const DEFAULT_CARTONS: CartonsByLevel = { 2: 1, 3: 2, 4: 4 };

export interface RatingStats {
  count: number;
  avg: number | null;
  /** Votes per level, index 0 = level 1. */
  votes: [number, number, number, number];
}

export function statsOf(scores: number[]): RatingStats {
  const votes: RatingStats["votes"] = [0, 0, 0, 0];
  for (const s of scores) votes[s - 1]++;
  const sum = scores.reduce((a, b) => a + b, 0);
  return { count: scores.length, avg: scores.length ? sum / scores.length : null, votes };
}

/** What the team's votes recommend: the average, rounded to the nearest level. */
export function recommendLevel(stats: RatingStats, minRaters = 1): Level | null {
  if (stats.avg === null || stats.count < Math.max(1, minRaters)) return null;
  return Math.min(4, Math.max(1, Math.round(stats.avg))) as Level;
}
