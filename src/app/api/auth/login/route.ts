import { readJson, route } from "@/lib/api-utils";
import { findOrCreateUser, signIn } from "@/lib/auth";

/** Sign in by name, or anonymously with an empty one. Never grants admin, whatever the name. */
export const POST = route(async (req: Request) => {
  const { name } = await readJson<{ name?: unknown }>(req);
  const user = findOrCreateUser(typeof name === "string" ? name.slice(0, 80) : "");
  await signIn({ userId: user.id });
});
