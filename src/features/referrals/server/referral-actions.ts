"use server";

import { revalidatePath } from "next/cache";

import {
  claimReferralForWorkspace,
  ReferralClaimError,
} from "@/features/referrals/server/referral-claim-service";
import { getClaimIpAddress } from "@/features/referrals/server/referral-cookie-claim";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import { WorkspaceError } from "@/server/permissions/errors";

type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; code?: string };

export async function claimReferralAction(
  input: {
    workspaceId: string;
    workspaceSlug: string;
    emailOrCode: string;
  },
  locale: Locale = "pl",
): Promise<ActionResult<{ referralId: string }>> {
  try {
    const user = await requireAuth(locale);
    const workspace = await import("@/db/client").then(({ prisma }) =>
      prisma.workspace.findUnique({
        where: { id: input.workspaceId },
        select: { ownerId: true, slug: true },
      }),
    );

    if (!workspace || workspace.ownerId !== user.id) {
      throw new WorkspaceError("Only the workspace owner can claim a referral.");
    }

    const result = await claimReferralForWorkspace({
      referredWorkspaceId: input.workspaceId,
      referredOwnerId: user.id,
      emailOrCode: input.emailOrCode,
      claimIpAddress: await getClaimIpAddress(),
    });

    if (!result) {
      return { success: false, error: "Referrer not found.", code: "NOT_FOUND" };
    }

    revalidatePath(`/${locale}/dashboard/${input.workspaceSlug}/referrals`);
    revalidatePath(`/${locale}/dashboard/${input.workspaceSlug}/settings`);

    return { success: true, data: result };
  } catch (error) {
    if (error instanceof ReferralClaimError) {
      return { success: false, error: error.message, code: error.code };
    }
    if (error instanceof WorkspaceError) {
      return { success: false, error: error.message };
    }
    console.error(error);
    return { success: false, error: "Something went wrong." };
  }
}
