import "server-only";

import { after } from "next/server";

/**
 * Runs `task` after the response has been sent, so it never delays the page.
 * Use it for maintenance writes that a read path used to await.
 *
 * Request-only: outside a request scope (scripts, Trigger.dev tasks) `after`
 * throws, and the task runs immediately instead.
 */
export function runAfterResponse(label: string, task: () => Promise<unknown>): void {
  const run = async () => {
    try {
      await task();
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "after_response_failed",
          label,
          errorName: error instanceof Error ? error.name : undefined,
          message: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  try {
    after(run);
  } catch {
    void run();
  }
}
