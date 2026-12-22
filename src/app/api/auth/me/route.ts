import { route } from "@/lib/api-utils";
import { getSession } from "@/lib/auth";
import { getSeason } from "@/lib/season";
import type { SessionInfo } from "@/lib/types";

export const GET = route(async () => {
  const s = await getSession();
  const session: SessionInfo = {
    user: s?.user ? { id: s.user.id, name: s.user.name, lastModelId: s.user.last_model_id } : null,
    store: s?.store ? { id: s.store.id, name: s.store.name } : null,
    admin: s?.admin ?? false,
  };
  return { session, season: getSeason() };
});
