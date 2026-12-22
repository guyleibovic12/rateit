import type { CartonsByLevel, Level } from "./levels";

export type Role = "admin" | "rater" | "store";

export interface User {
  id: string;
  name: string;
  name_key: string | null;
  role: "admin" | "rater";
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

/** A catalog item (one model-color). The same row is rated, decided on and ordered. */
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
  decision_level: Level | null;
  rec_cartons: number | null;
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

export type Stage = "rating" | "decision" | "ordering" | "closed";

export interface Season {
  name: string;
  stage: Stage;
  /** Last ordering day (YYYY-MM-DD, Israel time), or null. */
  deadline: string | null;
  cartons: CartonsByLevel;
  ratingOpen: boolean;
  orderingOpen: boolean;
}

export interface SessionInfo {
  role: Role;
  id: string;
  name: string;
  lastModelId?: string | null;
}
