import { revalidatePath } from "next/cache";

import type { Locale } from "@/lib/locale";

export function revalidateEstimatePaths(
  locale: Locale,
  workspaceSlug: string,
  estimateId: string,
): void {
  const base = `/${locale}/dashboard/${workspaceSlug}`;
  revalidatePath(`${base}/estimates/${estimateId}`);
  revalidatePath(`${base}/estimates`);
  // Installments also make up the receivables list.
  revalidatePath(`${base}/payments`);
}
