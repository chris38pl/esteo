import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnvFiles } from "../../scripts/load-env.mjs";
import { runAssistantEngine } from "@evals/engine/run-assistant-engine";

loadEnvFiles();

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, "..", "..");

function parseArgs(argv: string[]) {
  const opts = {
    mode: "all" as "quick" | "all",
    id: undefined as string | undefined,
    models: undefined as string[] | undefined,
    concurrency: undefined as number | undefined,
  };

  for (const arg of argv) {
    if (arg === "--mode=quick") {
      opts.mode = "quick";
    } else if (arg.startsWith("--id=")) {
      opts.id = arg.slice("--id=".length);
    } else if (arg.startsWith("--models=")) {
      opts.models = arg
        .slice("--models=".length)
        .split(",")
        .map((model) => model.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--concurrency=")) {
      opts.concurrency = Number(arg.slice("--concurrency=".length)) || undefined;
    }
  }

  return opts;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const exitCode = await runAssistantEngine({
    repoRoot,
    mode: args.mode,
    id: args.id,
    models: args.models,
    concurrency: args.concurrency,
  });
  process.exit(exitCode);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
