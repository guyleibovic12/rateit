import { route } from "@/lib/api-utils";
import { getSession } from "@/lib/auth";
import { getSeason } from "@/lib/season";
import type { SessionInfo } from "@/lib/types";

export const GET = route(async () => {
  const s = await getSession();
  const session: SessionInfo | null = s?.user
    ? { role: s.user.role, id: s.user.id, name: s.user.name, lastModelId: s.user.last_model_id }
    : s?.store
      ? { role: "store", id: s.store.id, name: s.store.name }
      : null;
  return { session, season: getSeason() };
});
