import { randomInt } from "crypto";

import type { WorkspaceAppearanceTheme } from "@prisma/client";

import { WORKSPACE_APPEARANCE_THEMES } from "@/features/workspaces/lib/workspace-appearance";

export function pickRandomAppearanceTheme(): WorkspaceAppearanceTheme {
  const index = randomInt(WORKSPACE_APPEARANCE_THEMES.length);
  return WORKSPACE_APPEARANCE_THEMES[index]!;
}
