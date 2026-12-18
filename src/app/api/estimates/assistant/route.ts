import "server-only";

import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import type { AssistantStreamEvent } from "@/features/estimates/lib/assistant/assistant-types";
import {
  runAssistantTurn,
  toAssistantErrorCode,
} from "@/features/estimates/server/assistant-service";
import { isLocale, type Locale } from "@/lib/locale";
import { syncUserFromClerk } from "@/server/auth/sync-user";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  workspaceId: z.string().min(1).max(64),
  versionId: z.string().min(1).max(64),
  message: z.string().min(1).max(2000),
  locale: z.string().optional(),
});

/**
 * Streams one assistant turn as NDJSON: status and partial events while the model works,
 * then a final event with the stored messages, or an error event.
 */
export async function POST(request: Request) {
  const user = await syncUserFromClerk();
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const { workspaceId, versionId, message } = parsed.data;
  const locale: Locale = parsed.data.locale && isLocale(parsed.data.locale) ? parsed.data.locale : "pl";
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: AssistantStreamEvent) => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      try {
        const result = await runAssistantTurn({
          user,
          workspaceId,
          versionId,
          message,
          locale,
          abortSignal: request.signal,
          onEvent: send,
        });
        send({ type: "final", ...result });
      } catch (error) {
        if (request.signal.aborted) {
          // Nothing reaches the client any more; leave a trace so a cut-off turn is visible in logs.
          console.warn("[estimate-assistant] turn aborted by the client", JSON.stringify({ workspaceId }));
        } else {
          const code = toAssistantErrorCode(error);
          if (code === "unknown") {
            console.error("[estimate assistant route]", error);
          }
          const t = await getTranslations({ locale, namespace: "estimates" });
          const clientCode =
            code === "proposal_not_pending" || code === "invalid_selection" ? "unknown" : code;
          send({ type: "error", code: clientCode, message: t(`ai.errors.${clientCode}`) });
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed by the client
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
