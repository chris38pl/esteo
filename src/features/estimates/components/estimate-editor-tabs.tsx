"use client";

import { Ellipsis, Maximize2, Minimize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  estimateEditorTabsDesktopClass,
  estimateEditorTabsExpandDesktopClass,
  estimateEditorTabsMobileClass,
} from "@/features/estimates/lib/estimate-layout-config";
import { cn } from "@/lib/utils";

export type EstimateEditorTabId =
  | "items"
  | "summary"
  | "documents"
  | "attachments"
  | "history"
  | "payments"
  | "notes";

interface EstimateEditorTabsProps {
  activeTab: EstimateEditorTabId;
  onTabChange: (tab: EstimateEditorTabId) => void;
  attachmentsCount?: number;
  overduePaymentsCount?: number;
  topPanelHidden?: boolean;
  onToggleTopPanel?: () => void;
}

// Money comes right after the summary; history is read least often, so it goes last.
const TAB_IDS: EstimateEditorTabId[] = [
  "items",
  "summary",
  "payments",
  "documents",
  "attachments",
  "notes",
  "history",
];

type TabListOverflow = { start: boolean; end: boolean };

/** Fades the edge that has more tabs behind it: the list scrolls without a visible scrollbar. */
function tabListFadeMask({ start, end }: TabListOverflow): string | undefined {
  if (!start && !end) return undefined;
  const left = start ? "transparent, #000 2.5rem" : "#000, #000";
  const right = end ? "#000 calc(100% - 2.5rem), transparent" : "#000, #000";
  return `linear-gradient(to right, ${left}, ${right})`;
}

const MOBILE_PINNED_TAB_IDS: EstimateEditorTabId[] = ["items", "summary"];

/** Phones show three tabs. Overdue payments take the third slot so they are never hidden. */
function getMobileDefaultThirdTab(overduePaymentsCount: number): EstimateEditorTabId {
  return overduePaymentsCount > 0 ? "payments" : "attachments";
}

function getMobileVisibleTabIds(
  activeTab: EstimateEditorTabId,
  overduePaymentsCount: number,
): EstimateEditorTabId[] {
  const third = MOBILE_PINNED_TAB_IDS.includes(activeTab)
    ? getMobileDefaultThirdTab(overduePaymentsCount)
    : activeTab;
  return [...MOBILE_PINNED_TAB_IDS, third];
}

function getMobileOverflowMenuTabIds(visibleTabIds: EstimateEditorTabId[]): EstimateEditorTabId[] {
  return TAB_IDS.filter((id) => !visibleTabIds.includes(id));
}

function TabButton({
  tabId,
  isActive,
  label,
  onSelect,
  compact = false,
}: {
  tabId: EstimateEditorTabId;
  isActive: boolean;
  label: string;
  onSelect: (tabId: EstimateEditorTabId) => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      onClick={() => onSelect(tabId)}
      className={cn(
        "relative min-w-0 transition-colors",
        compact
          ? "flex-1 px-2 py-3 text-xs font-medium"
          : "shrink-0 px-2.5 py-3 text-sm font-medium @min-[46rem]/tabs:px-4",
        isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <span className="block truncate">{label}</span>
      {isActive ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" aria-hidden />
      ) : null}
    </button>
  );
}

export function EstimateEditorTabs({
  activeTab,
  onTabChange,
  attachmentsCount = 0,
  overduePaymentsCount = 0,
  topPanelHidden = false,
  onToggleTopPanel,
}: EstimateEditorTabsProps) {
  const t = useTranslations("estimates");
  const tTopPanel = useTranslations("estimates.editor.topPanel");
  const mobileVisibleTabIds = getMobileVisibleTabIds(activeTab, overduePaymentsCount);
  const mobileOverflowMenuTabIds = getMobileOverflowMenuTabIds(mobileVisibleTabIds);
  const tabListRef = useRef<HTMLDivElement>(null);
  const [tabListOverflow, setTabListOverflow] = useState<TabListOverflow>({
    start: false,
    end: false,
  });

  useEffect(() => {
    const el = tabListRef.current;
    if (!el) return;
    const update = () => {
      const maxScroll = el.scrollWidth - el.clientWidth;
      const next = { start: el.scrollLeft > 1, end: el.scrollLeft < maxScroll - 1 };
      setTabListOverflow((prev) =>
        prev.start === next.start && prev.end === next.end ? prev : next,
      );
    };
    // The observer also reports the first size, so no direct call is needed here.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    tabListRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab]);

  const tabListMask = tabListFadeMask(tabListOverflow);

  function tabLabel(tabId: EstimateEditorTabId): string {
    if (tabId === "attachments") {
      return t("editor.tabs.attachments", { count: attachmentsCount });
    }

    if (tabId === "payments" && overduePaymentsCount > 0) {
      return t("editor.tabs.paymentsWithCount", { count: overduePaymentsCount });
    }

    return t(`editor.tabs.${tabId}` as "editor.tabs.items");
  }

  return (
    <div className="flex items-stretch border-b border-border/60">
      <div className={cn(estimateEditorTabsDesktopClass, "@container/tabs")}>
        <div
          ref={tabListRef}
          className="flex min-w-0 flex-1 gap-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={tabListMask ? { maskImage: tabListMask, WebkitMaskImage: tabListMask } : undefined}
          role="tablist"
          aria-label={t("editor.tabs.ariaLabel")}
        >
          {TAB_IDS.map((tabId) => {
            const label = tabLabel(tabId);
            return (
              <TabButton
                key={tabId}
                tabId={tabId}
                isActive={activeTab === tabId}
                label={label}
                onSelect={onTabChange}
              />
            );
          })}
        </div>
      </div>

      <div
        className={cn(estimateEditorTabsMobileClass, "flex min-w-0 flex-1 items-stretch")}
        role="tablist"
        aria-label={t("editor.tabs.ariaLabel")}
      >
        {mobileVisibleTabIds.map((tabId) => {
          const label = tabLabel(tabId);
          return (
            <TabButton
              key={tabId}
              tabId={tabId}
              isActive={activeTab === tabId}
              label={label}
              onSelect={onTabChange}
              compact
            />
          );
        })}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="relative flex shrink-0 items-center justify-center px-3 py-3 text-muted-foreground transition-colors hover:text-foreground"
              aria-label={t("editor.tabs.more")}
            >
              <Ellipsis className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {mobileOverflowMenuTabIds.map((tabId) => {
              const label = tabLabel(tabId);
              return (
                <DropdownMenuItem
                  key={tabId}
                  onClick={() => onTabChange(tabId)}
                  className={cn(activeTab === tabId && "font-medium text-primary")}
                >
                  {label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {onToggleTopPanel ? (
        <div
          className={cn(
            estimateEditorTabsExpandDesktopClass,
            "flex shrink-0 items-center border-l border-border/60 px-2",
          )}
        >
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={onToggleTopPanel}
                  aria-pressed={topPanelHidden}
                  aria-label={topPanelHidden ? tTopPanel("show") : tTopPanel("hide")}
                >
                  {topPanelHidden ? (
                    <Minimize2 className="size-4" />
                  ) : (
                    <Maximize2 className="size-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {topPanelHidden ? tTopPanel("show") : tTopPanel("hide")}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      ) : null}
    </div>
  );
}
