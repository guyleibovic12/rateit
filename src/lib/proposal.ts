// Turns one person's ratings into a first draft of an order. It is only ever a
// starting point: every quantity can be changed before the order is sent.
import { shoeKey } from "./item-codes";
import { isLevel, type Level } from "./levels";

export interface ProposalRules {
  /** Cartons for each rating that is worth bringing. */
  cartons: Record<2 | 3 | 4, number>;
  /** With more chosen items than this in one family, every item there loses a carton. */
  crowdedAbove: number;
  /** With at most this many chosen in a family, its excellent items gain a carton. */
  fewUpTo: number;
}
export const DEFAULT_RULES: ProposalRules = { cartons: { 2: 1, 3: 2, 4: 4 }, crowdedAbove: 10, fewUpTo: 3 };

export interface ProposalItem {
  id: string;
  sku: string | null;
  category: string | null;
  gender: string | null;
}
export interface Suggestion {
  score: Level;
  cartons: number;
  reason: string;
}

const RATED: Record<Level, string> = {
  1: "דירגת לא להביא",
  2: "דירגת להביא בלי השלמות",
  3: "דירגת דגם טוב",
  4: "דירגת דגם מצוין",
};

export const familyOf = (i: { category: string | null; gender: string | null }) =>
  [i.category, i.gender].filter(Boolean).join(" · ") || "שונות";

/** Colors of one shoe share the six-digit model number. Other codes stand on their own. */
const styleOf = (i: ProposalItem) => /^(\d{6})[-–—]?[a-zA-Z0-9]+$/.exec(i.sku ?? "")?.[1] ?? i.id;

/** Items that were not rated get no suggestion: the person decides on them. */
export function proposeOrder(
  items: ProposalItem[],
  scores: Map<string, number>,
  rules: ProposalRules
): Map<string, Suggestion> {
  const out = new Map<string, Suggestion>();
  const chosen: { item: ProposalItem; score: 2 | 3 | 4 }[] = [];
  for (const item of items) {
    const score = scores.get(item.id);
    if (!isLevel(score)) continue;
    if (score === 1) out.set(item.id, { score, cartons: 0, reason: RATED[1] });
    else chosen.push({ item, score });
  }

  // Size ranges of one shoe (B and S) count as one choice.
  const perFamily = new Map<string, Set<string>>();
  for (const { item } of chosen) perFamily.set(familyOf(item), (perFamily.get(familyOf(item)) ?? new Set()).add(shoeKey(item)));

  // Best rated first, so the favourite color of each shoe keeps the full quantity.
  chosen.sort((a, b) => b.score - a.score || (a.item.sku ?? "").localeCompare(b.item.sku ?? ""));
  const mainColor = new Map<string, string>();
  for (const { item, score } of chosen) {
    const family = familyOf(item);
    const inFamily = perFamily.get(family)!.size;
    const less: string[] = [];
    let cartons = rules.cartons[score];
    let more = "";
    const color = shoeKey(item);
    if (!mainColor.has(styleOf(item))) mainColor.set(styleOf(item), color);
    if (mainColor.get(styleOf(item)) !== color) {
      cartons--;
      less.push("בחרת כבר צבע אחר של הדגם");
    }
    if (inFamily > rules.crowdedAbove) {
      cartons--;
      less.push(`בחרת הרבה דגמים ב${family}`);
    } else if (score === 4 && inFamily <= rules.fewUpTo) {
      cartons++;
      more = `בחרת מעט דגמים ב${family}`;
    }
    const lowered = less.length && rules.cartons[score] > 1;
    out.set(item.id, {
      score,
      cartons: Math.max(1, cartons),
      reason: RATED[score] + (more ? `, ו${more}` : "") + (lowered ? `, אבל ${less.join(" וגם ")}` : ""),
    });
  }
  return out;
}
