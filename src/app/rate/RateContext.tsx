"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Loading } from "@/components/ui";
import { api, errorText, useLoad, useSession } from "@/lib/client";
import type { Season, SessionInfo } from "@/lib/types";
import type { Level } from "@/lib/levels";

export interface RateModel {
  id: string;
  sku: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  gender: string | null;
  sizes: string | null;
  notes: string | null;
  images: string[];
  myRating: Level | null;
}

interface RateState {
  session: SessionInfo;
  season: Season;
  models: RateModel[];
  rated: number;
  lastId: string | null;
  setLastId: (id: string) => void;
  /** Save a score, or clear it with null. Returns false when it was not saved. */
  rate: (id: string, score: Level | null) => Promise<boolean>;
  error: string;
}

const Ctx = createContext<RateState | null>(null);
export const useRate = () => useContext(Ctx)!;

/** Holds the catalog for all rating screens, so moving between models is instant. */
export function RateProvider({ children }: { children: ReactNode }) {
  const { session, season, error: sessionError } = useSession();
  const router = useRouter();
  const signedOut = !!session && !session.user;
  const { data, setData, error: loadError } = useLoad<{ models: RateModel[] }>("/api/models");
  const [lastId, setLastId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (signedOut) router.replace("/");
  }, [signedOut, router]);

  useEffect(() => {
    if (lastId) api("/api/state", "POST", { modelId: lastId }).catch(() => {});
  }, [lastId]);

  if (!session?.user || !season || !data) return <Loading error={sessionError || (session?.user ? loadError : "")} />;

  async function rate(id: string, score: Level | null) {
    try {
      if (score === null) await api("/api/ratings", "DELETE", { modelId: id });
      else await api("/api/ratings", "POST", { modelId: id, score });
      setData((d) => d && { models: d.models.map((m) => (m.id === id ? { ...m, myRating: score } : m)) });
      setError("");
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  }

  const value: RateState = {
    session, season, models: data.models, rated: data.models.filter((m) => m.myRating !== null).length,
    lastId: lastId ?? session.user.lastModelId, setLastId, rate, error,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
