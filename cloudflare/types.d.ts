declare module "cloudflare:workers" {
  export class DurableObject {
    constructor(ctx: DurableObject["ctx"], env: unknown);
    ctx: {
      storage: {
        sql: { exec(query: string, ...values: unknown[]): { toArray(): Record<string, unknown>[] } };
        transactionSync<T>(fn: () => T): T;
      };
    };
  }
}
