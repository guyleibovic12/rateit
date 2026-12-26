/**
 * The same code runs as two sites on the same data: the app, and the manager's
 * site (ADMIN_SITE=1). Nothing in a request can turn one into the other.
 */
export const isAdminSite = async () => process.env.ADMIN_SITE === "1";
