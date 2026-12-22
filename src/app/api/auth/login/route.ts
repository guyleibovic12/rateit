import { ApiError, readJson, route } from "@/lib/api-utils";
import {
  attemptKey,
  clearFailures,
  findOrCreateUser,
  isAdminName,
  isLocked,
  normalizeName,
  recordFailure,
  sameSecret,
  startSession,
} from "@/lib/auth";

/** Team sign-in: raters by name (or anonymously), admins by name and admin code. */
export const POST = route(async (req: Request) => {
  const { name: rawName, code } = await readJson<{ name?: unknown; code?: unknown }>(req);
  const name = typeof rawName === "string" ? rawName.trim().slice(0, 80) : "";

  if (isAdminName(name)) {
    const adminCode = process.env.ADMIN_CODE;
    if (!adminCode) {
      // Without a code anyone who knows the name could manage the season.
      if (process.env.NODE_ENV === "production")
        throw new ApiError(503, "כניסת מנהל חסומה: יש להגדיר ADMIN_CODE בשרת");
    } else {
      if (typeof code !== "string" || !code)
        throw new ApiError(401, "הזינו את קוד המנהל", { needsCode: true });
      const key = await attemptKey(`admin:${normalizeName(name)}`);
      if (isLocked(key)) throw new ApiError(429, "יותר מדי ניסיונות. נסו שוב בעוד 15 דקות.");
      if (!sameSecret(code, adminCode)) {
        recordFailure(key);
        throw new ApiError(401, "קוד המנהל שגוי", { needsCode: true });
      }
      clearFailures(key);
    }
  }

  const user = findOrCreateUser(name);
  await startSession({ userId: user.id });
  return { role: user.role };
});
