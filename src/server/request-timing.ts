import "server-only";

import { cache } from "react";

import { runAfterResponse } from "@/server/after-response";

/**
 * Timing of the blocking data waves in dashboard layouts and pages.
 *
 * Server Components cannot set response headers, so there is no `Server-Timing`
 * header. Instead every request that calls `timed` logs one line after the
 * response, for example:
 *
 *   {"event":"request_timing","dataMs":41,"responseMs":63,"spans":{"layout.auth":6,...}}
 *
 * - `spans`: how long each wave waited, in milliseconds.
 * - `dataMs`: from the first wave's start to the last wave's end.
 * - `responseMs`: from the first wave's start until the response finished.
 *
 * Search Vercel runtime logs for `request_timing`. See "Page load budget" in
 * `docs/architecture/backend.md`.
 */
type RequestTiming = {
  startedAt: number;
  lastEndedAt: number;
  spans: Record<string, number>;
  flushScheduled: boolean;
};

const getRequestTiming = cache((): RequestTiming => {
  const now = performance.now();
  return { startedAt: now, lastEndedAt: now, spans: {}, flushScheduled: false };
});

/** Runs one blocking wave and records how long it took. */
export async function timed<T>(span: string, load: () => Promise<T>): Promise<T> {
  const timing = getRequestTiming();
  const startedAt = performance.now();
  try {
    return await load();
  } finally {
    const endedAt = performance.now();
    timing.spans[span] = Math.round(endedAt - startedAt);
    timing.lastEndedAt = Math.max(timing.lastEndedAt, endedAt);
    scheduleFlush(timing);
  }
}

function scheduleFlush(timing: RequestTiming): void {
  if (timing.flushScheduled) {
    return;
  }
  timing.flushScheduled = true;

  runAfterResponse("request_timing", async () => {
    console.log(
      JSON.stringify({
        event: "request_timing",
        dataMs: Math.round(timing.lastEndedAt - timing.startedAt),
        responseMs: Math.round(performance.now() - timing.startedAt),
        spans: timing.spans,
      }),
    );
  });
}
