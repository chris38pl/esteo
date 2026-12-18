import { spawnSync } from "node:child_process";

import { runPrismaMigrateDeploy } from "./prisma-migrate-deploy.mjs";

const vercelEnv = process.env.VERCEL_ENV;

// Sheets and dialogs must keep fields above the on-screen keyboard (scripts/check-mobile-overlays.mjs).
// Blocks Preview (staging) builds; on Production it only warns, so a hotfix is never stuck on it.
const overlayCheck = spawnSync("node", ["scripts/check-mobile-overlays.mjs"], { stdio: "inherit" });
if (overlayCheck.status !== 0) {
  if (vercelEnv === "production") {
    console.warn("Mobile overlay check failed: fix it on staging before the next release.");
  } else {
    process.exit(overlayCheck.status ?? 1);
  }
}

// Client components only get the translation messages their layout sends
// (src/i18n/client-message-scopes.ts); a missing scope shows raw keys. Same policy as above.
const messagesCheck = spawnSync(
  "node",
  ["--experimental-strip-types", "--no-warnings", "scripts/check-client-messages.ts"],
  { stdio: "inherit" },
);
if (messagesCheck.status !== 0) {
  if (vercelEnv === "production") {
    console.warn("Client message scope check failed: fix it on staging before the next release.");
  } else {
    process.exit(messagesCheck.status ?? 1);
  }
}

if (vercelEnv === "preview") {
  console.log("Vercel Preview: applying database migrations before build…");

  const databaseUrl = process.env.DATABASE_URL;
  const directUrl = process.env.DIRECT_URL;

  if (!databaseUrl || !directUrl) {
    console.error(
      "Preview build requires DATABASE_URL and DIRECT_URL (Neon staging) in Vercel Preview environment variables.",
    );
    process.exit(1);
  }

  runPrismaMigrateDeploy({
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
  });
} else if (vercelEnv === "production") {
  console.log(
    "Vercel Production: skipping migrate deploy until production launch (see docs/dev/database-migrations.md).",
  );
} else {
  console.log("Non-Vercel build: skipping migrate deploy.");
}

const build = spawnSync("npx", ["next", "build"], {
  stdio: "inherit",
  shell: true,
});

process.exit(build.status ?? 1);
