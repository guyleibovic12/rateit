import type { ProposalRules } from "./proposal";

export interface User {
  id: string;
  name: string;
  name_key: string | null;
  is_anonymous: number;
  last_model_id: string | null;
  created_at: string;
  last_seen_at: string;
}

export interface Store {
  id: string;
  name: string;
  active: number;
}

/** A catalog item (one model-color). The same row is rated and ordered. */
export interface Model {
  id: string;
  sku: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  notes: string | null;
  gender: string | null;
  sizes: string | null;
  pairs: number | null;
  series: string | null;
  skus: string | null;
  param22: string | null;
  active: number;
  created_at: string;
}

export interface ModelImage {
  id: string;
  model_id: string | null;
  original_name: string | null;
  filename: string;
  sort_order: number;
  created_at: string;
}

export interface Season {
  name: string;
  /** The manager's switch: when off, nobody can rate or order. */
  open: boolean;
  /** Last ordering day (YYYY-MM-DD, Israel time), or null. */
  deadline: string | null;
  rules: ProposalRules;
  /** Only items with this value in Priority parameter 22 are offered. Null offers all. */
  param22: string | null;
  orderingOpen: boolean;
}

/** Who is signed in. One person can rate by name and also order for a store. */
export interface SessionInfo {
  user: { id: string; name: string; lastModelId: string | null } | null;
  store: { id: string; name: string } | null;
  admin: boolean;
}
