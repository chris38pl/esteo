import "server-only";

import { cookies, headers } from "next/headers";

import {
  claimReferralForWorkspace,
  ReferralClaimError,
} from "@/features/referrals/server/referral-claim-service";
import { REFERRAL_COOKIE_NAME } from "@/features/referrals/lib/referral-cookie";

export async function getClaimIpAddress(): Promise<string | null> {
  const headerStore = await headers();
  return (
    headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headerStore.get("x-real-ip") ??
    null
  );
}

/**
 * Claims the referral stored in the visitor's cookie for a workspace that was just created.
 * Trusts `workspaceId` and `ownerUserId`, so it must not be exported from a "use server"
 * module, where a client could call it with any ids.
 */
export async function processReferralCookieForWorkspace(params: {
  workspaceId: string;
  ownerUserId: string;
  expectedPlan?: import("@prisma/client").SubscriptionPlan | null;
}): Promise<void> {
  const cookieStore = await cookies();
  const linkCode = cookieStore.get(REFERRAL_COOKIE_NAME)?.value ?? null;
  if (!linkCode) {
    return;
  }

  try {
    await claimReferralForWorkspace({
      referredWorkspaceId: params.workspaceId,
      referredOwnerId: params.ownerUserId,
      linkCode,
      claimIpAddress: await getClaimIpAddress(),
      expectedPlan: params.expectedPlan ?? null,
    });
  } catch (error) {
    if (error instanceof ReferralClaimError) {
      console.info("Referral cookie claim skipped:", error.code, error.message);
      return;
    }
    console.error("Referral cookie claim failed:", error);
  }
}
