import { ApiError, readJson, route } from "@/lib/api-utils";
import {
  attemptKey,
  clearFailures,
  isLocked,
  leaveStore,
  recordFailure,
  signIn,
  verifyCode,
} from "@/lib/auth";
import { db } from "@/lib/db";

/** Active stores, for the sign-in list. */
export const GET = route(async () => ({
  stores: db.prepare(`SELECT id, name FROM stores WHERE active = 1 ORDER BY name`).all(),
}));

/** Choose the store to order for, with the code the manager set for it. */
export const POST = route(async (req: Request) => {
  const { storeId, code } = await readJson<{ storeId?: unknown; code?: unknown }>(req);
  if (typeof storeId !== "string" || typeof code !== "string" || code.length > 100)
    throw new ApiError(401, "קוד הכניסה שגוי");
  const key = await attemptKey(`store:${storeId.slice(0, 80)}`);
  if (isLocked(key)) throw new ApiError(429, "יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.");

  const store = db
    .prepare(`SELECT id, salt, hash FROM stores WHERE id = ? AND active = 1`)
    .get(storeId) as { id: string; salt: string; hash: string } | undefined;
  if (!store || !verifyCode(code, store.salt, store.hash)) {
    recordFailure(key);
    throw new ApiError(401, "קוד הכניסה שגוי");
  }
  clearFailures(key);
  await signIn({ storeId: store.id });
});

/** Change store. */
export const DELETE = route(leaveStore);
