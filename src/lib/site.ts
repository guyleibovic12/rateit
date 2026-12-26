/** True only in the manager's application. Fixed when it is built (next.config.ts), not by any request. */
export const isAdminSite = async () => process.env.SITE === "admin";
