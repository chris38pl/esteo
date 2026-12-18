/**
 * Static URL segments directly under /dashboard that cannot be used as workspace slugs.
 * Any slug matching one of these would collide with a real route.
 *
 * Kept free of server imports: client navigation code (breadcrumbs) reads it too.
 */
export const RESERVED_DASHBOARD_SLUGS = new Set([
  "admin",
  "account",
  "billing",
  "onboarding",
  "invitations",
  "pending-access",
  "workspaces",
]);
