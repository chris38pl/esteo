/**
 * Translation messages sent to the browser, by part of the app.
 *
 * Server components read every message from the request config; client components only see
 * what a `NextIntlClientProvider` above them received. The root layout sends `root`; other
 * layouts and pages add scopes with `<ClientMessages scope="...">`, merged into the parent's.
 *
 * Entries are dotted message paths (`"workspaces.settings"`); `"*"` means all messages.
 * `npm run i18n:check` fails when a client component uses a key that no scope above it sends.
 * This file has no imports so that the check script can load it with plain Node.
 */
export const CLIENT_MESSAGE_SCOPES = {
  /** [locale]/layout.tsx - every page: auth screens, locale toggle, shared errors. */
  root: ["auth", "common"],

  /** Dashboard sidebar, navbar, search, notifications, inbox prompts and their dialogs. */
  dashboardShell: [
    "billing.workspace.planHero.planName",
    "customerAcquisition",
    "estimates.list.hero.form",
    "navbar",
    "notifications",
    "search",
    "sidebar",
    "workspaceAdminBrowser",
    "workspaces.invitations",
    "workspaces.settings.users",
    "workspaces.switcher",
    "workspaces.transfer",
  ],
  /** Report-issue dialog and issue tracker pages; sent only while the issue tracker is on. */
  issueReport: ["estimateRequests", "estimates.create", "issues"],

  account: ["billing.accountInvoices", "billing.paidWorkspaces", "billing.soon"],
  admin: [
    "activation",
    "admin",
    "estimateRequests",
    "estimates",
    "issues.form",
    "ops-cases",
    "tips",
    "voiceIntake",
    "workspaces.appearance",
    "workspaces.industries",
    "workspaces.settings.company",
    "workspaces.settings.logo",
  ],
  /** Onboarding and new workspace form. */
  workspaceCreate: [
    "workspaces.companyDescription",
    "workspaces.createForm",
    "workspaces.errors",
    "workspaces.industries",
    "workspaces.new",
    "workspaces.onboarding",
    "workspaces.shell",
  ],

  /** Screen shown instead of a workspace while the member's access there is suspended. */
  suspendedAccess: ["workspaces.suspendedAccess"],

  workspaceOverview: ["dashboard.overview"],
  billing: ["billing.workspace"],
  configuration: [
    "estimates.confirmDelete",
    "estimates.editor.addItem",
    "estimates.editor.addingItem",
    "estimates.editor.collapseSection",
    "estimates.editor.deleteItem",
    "estimates.editor.deleteSection",
    "estimates.editor.dragHandle",
    "estimates.editor.expandSection",
    "estimates.editor.mobile",
    "estimates.editor.newSection",
    "issues.form",
    "workspaces.configuration",
    "workspaces.industries",
    "workspaces.settings.aiSetup",
    "workspaces.settings.rules",
  ],
  /** Estimates list and estimate editor (one layout, so moving between them sends nothing). */
  estimates: [
    "activation",
    "estimateRequests",
    "estimates",
    "issues.form",
    "tips",
    "voiceIntake",
    "workspaces.settings.company",
    "workspaces.settings.logo",
  ],
  payments: ["payments"],
  referrals: [
    "referrals.benefits",
    "referrals.bonus",
    "referrals.claim",
    "referrals.description",
    "referrals.hero",
    "referrals.howItWorks",
    "referrals.invitations",
    "referrals.inviteCard",
    "referrals.payoutStatus",
    "referrals.planBanner",
    "referrals.referralLink",
    "referrals.share",
    "referrals.title",
  ],
  requests: ["estimates.context", "estimates.list.hero", "estimates.list.planLimitBanner", "requests"],
  workspaceSettings: [
    "referrals.claim",
    "workspaces.companyDescription",
    "workspaces.createForm",
    "workspaces.errors",
    "workspaces.industries",
    "workspaces.settings",
  ],
  tips: ["tips"],
  workspaceUsage: ["billing.workspace.memberUsage", "billing.workspace.usage", "workspaceUsage"],

  /** Public estimate request form (/estimate-request, /wycena). */
  publicEstimateRequest: [
    "estimateRequests",
    "estimates.create",
    "issues.form",
    "navbar.userMenu",
    "sidebar.meta",
    "voiceIntake",
  ],
  /** Landing page product demos. */
  marketingHome: ["estimateRequests.attachments", "estimateRequests.form", "estimates"],
  styleguide: ["styleguide"],
} as const satisfies Record<string, readonly string[]>;

export type ClientMessageScope = keyof typeof CLIENT_MESSAGE_SCOPES;
