import { ApiError, readJson, route } from "@/lib/api-utils";
import { attemptKey, clearFailures, findOrCreateUser, isAdminName, isLocked, recordFailure, sameSecret, signIn } from "@/lib/auth";

/** The managers' own sign-in, at /admin. A wrong name and a wrong code look the same. */
export const POST = route(async (req: Request) => {
  const { name, code } = await readJson<{ name?: unknown; code?: unknown }>(req);
  const adminCode = process.env.ADMIN_CODE;
  if (!adminCode && process.env.NODE_ENV === "production")
    throw new ApiError(503, "כניסת מנהל חסומה: יש להגדיר ADMIN_CODE בשרת");
  const key = await attemptKey("admin");
  if (isLocked(key)) throw new ApiError(429, "יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.");
  const codeOk = !adminCode || (typeof code === "string" && sameSecret(code, adminCode));
  if (typeof name !== "string" || !isAdminName(name) || !codeOk) {
    recordFailure(key);
    throw new ApiError(401, "השם או הקוד שגויים");
  }
  clearFailures(key);
  await signIn({ userId: findOrCreateUser(name.slice(0, 80)).id, admin: true });
});
