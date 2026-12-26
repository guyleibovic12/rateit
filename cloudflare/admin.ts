// The manager's application: a Worker of its own, on the data of the app's Worker. It has
// no sign-in, so whoever can reach its address is the manager.
import { serve, type Env } from "./site";

const worker = { fetch: (req: Request, env: Env) => serve(req, env, "admin") };
export default worker;
