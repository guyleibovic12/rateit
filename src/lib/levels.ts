// The 1-4 rating scale. A person's own ratings become their draft order (lib/proposal).

export type Level = 1 | 2 | 3 | 4;

export const LEVELS: { value: Level; label: string; detail: string; short: string }[] = [
  { value: 1, label: "לא להביא", detail: "לא נכנס לקולקציה", short: "לא להביא" },
  { value: 2, label: "להביא", detail: "בלי השלמות", short: "בלי השלמות" },
  { value: 3, label: "דגם טוב", detail: "2 קרטונים", short: "דגם טוב" },
  { value: 4, label: "דגם מצוין", detail: "להביא הרבה", short: "דגם מצוין" },
];

export const SCORE_LABELS: Record<number, string> = {
  1: "לא להביא",
  2: "בלי השלמות",
  3: "טוב - 2 קרטונים",
  4: "מצוין - הרבה",
};
export const SCORE_COLORS: Record<number, string> = {
  1: "lvl-1 lvl-solid",
  2: "lvl-2 lvl-solid",
  3: "lvl-3 lvl-solid",
  4: "lvl-4 lvl-solid",
};

export const isLevel = (v: unknown): v is Level => v === 1 || v === 2 || v === 3 || v === 4;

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

/** The level an average is closest to. */
export const averageLevel = ({ avg }: RatingStats): Level | null =>
  avg === null ? null : (Math.min(4, Math.max(1, Math.round(avg))) as Level);
