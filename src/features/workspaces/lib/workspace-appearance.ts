// Read by client components (sidebar, theme picker): keep it free of Node and Prisma runtime imports.
import type { WorkspaceAppearanceTheme } from "@prisma/client";

export type WorkspaceAppearanceConfig = {
  theme: WorkspaceAppearanceTheme;
  imageSrc: string;
  accent: string;
  accentMuted: string;
  dotColor: string;
};

export const WORKSPACE_APPEARANCE_THEMES: WorkspaceAppearanceTheme[] = [
  "OCEAN_BREEZE",
  "FOREST_MIST",
  "SUNRISE_PEAK",
  "GREEN_VALLEY",
];

const APPEARANCE_CONFIG: Record<WorkspaceAppearanceTheme, WorkspaceAppearanceConfig> = {
  OCEAN_BREEZE: {
    theme: "OCEAN_BREEZE",
    imageSrc: "/workspace-themes/ocean-breeze.webp",
    accent: "#1d4ed8",
    accentMuted: "rgba(29, 78, 216, 0.2)",
    dotColor: "#2563eb",
  },
  FOREST_MIST: {
    theme: "FOREST_MIST",
    imageSrc: "/workspace-themes/forest-mist.webp",
    accent: "#166534",
    accentMuted: "rgba(22, 101, 52, 0.2)",
    dotColor: "#15803d",
  },
  SUNRISE_PEAK: {
    theme: "SUNRISE_PEAK",
    imageSrc: "/workspace-themes/sunrise-peak.webp",
    accent: "#9a3412",
    accentMuted: "rgba(154, 52, 18, 0.2)",
    dotColor: "#c2410c",
  },
  GREEN_VALLEY: {
    theme: "GREEN_VALLEY",
    imageSrc: "/workspace-themes/green-valley.webp",
    accent: "#15803d",
    accentMuted: "rgba(21, 128, 61, 0.2)",
    dotColor: "#16a34a",
  },
};

export function getAppearanceConfig(
  theme: WorkspaceAppearanceTheme | null | undefined,
): WorkspaceAppearanceConfig {
  if (theme && theme in APPEARANCE_CONFIG) {
    return APPEARANCE_CONFIG[theme];
  }
  return APPEARANCE_CONFIG.OCEAN_BREEZE;
}
