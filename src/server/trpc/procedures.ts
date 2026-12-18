import { TRPCError } from "@trpc/server";

import { baseProcedure, middleware } from "@/server/trpc/init";
import {
  EntitlementError,
  PermissionError,
  WorkspaceError,
} from "@/server/permissions/errors";

/**
 * Transport-level error mapping.
 *
 * This is the ONLY domain awareness allowed in the tRPC layer: it translates
 * domain errors thrown by the service layer into tRPC error codes. It does not
 * contain business logic.
 *
 * `next()` does not throw: tRPC returns a failed result whose `error.cause` is
 * the original error.
 */
const mapDomainErrors = middleware(async ({ next }) => {
  const result = await next();
  if (result.ok) {
    return result;
  }

  const { cause } = result.error;
  if (cause instanceof PermissionError) {
    throw new TRPCError({ code: "FORBIDDEN", message: cause.message, cause });
  }
  if (cause instanceof EntitlementError) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: cause.message, cause });
  }
  if (cause instanceof WorkspaceError) {
    throw new TRPCError({ code: "NOT_FOUND", message: cause.message, cause });
  }
  return result;
});

const requireUser = middleware(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const publicProcedure = baseProcedure.use(mapDomainErrors);

export const protectedProcedure = publicProcedure.use(requireUser);
