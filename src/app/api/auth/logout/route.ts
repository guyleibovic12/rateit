import { route } from "@/lib/api-utils";
import { endSession } from "@/lib/auth";

export const POST = route(async () => endSession());
