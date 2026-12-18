"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { appToast } from "@/components/ui/app-toast";

import { PaginationControls } from "@/components/shared/pagination-controls";
import { useWorkspaceContext } from "@/components/layout/app-sidebar/workspace-context";
import { Button } from "@/components/ui/button";
import { estimateEditorMaxWidthClass } from "@/features/estimates/lib/estimate-layout-config";
import {
  EMPTY_ESTIMATE_LIST_DATE_RANGE,
  EMPTY_ESTIMATE_LIST_FILTER,
  estimateIsVisible,
  hasActiveDateRange,
  hasActiveListFilters,
} from "@/features/estimates/lib/estimate-list-filter";
import type { Locale } from "@/lib/locale";
import { useHasOpened } from "@/lib/use-has-opened";
import { cn } from "@/lib/utils";
import { EstimateEditorLayoutStyles } from "./estimate-editor-layout-styles";
import {
  ActivationEstimatesSection,
} from "@/features/activation/components/activation-estimates-section";
import { useActivationUiState } from "@/features/activation/hooks/use-activation-ui-state";
import { copyPublicFormLink } from "@/features/activation/lib/copy-public-form-link";
import { notifyFormLinkShared } from "@/features/activation/lib/notify-form-link-shared";
import type { ActivationProgressClient } from "@/features/activation/lib/activation-types";
import { EstimatesListHeroCards } from "./estimates-list-hero-cards";
import { EstimatesListPlanLimitBanner } from "./estimates-list-plan-limit-banner";
import { EstimatesListStatsCards } from "./estimates-list-stats-cards";
import { useEstimatesListPreferences } from "@/features/estimates/hooks/use-estimates-list-preferences";
import {
  buildEstimatesListCsv,
  downloadEstimatesListCsv,
} from "@/features/estimates/lib/estimate-list-export";
import { EstimatesListTable } from "./estimates-list-table";
import { EstimatesListToolbar } from "./estimates-list-toolbar";
import type { EstimateListPageItem } from "@/features/estimates/server/list-estimates-page-data";
import type { CreateEstimateGate } from "@/features/estimates/lib/create-estimate-gate";
import type { PublicEstimateRequestPageData } from "@/features/estimate-requests/server/public-service";

// Opened on demand: the create form (voice intake, request fields) and the mobile filter sheet.
const CreateEstimateModal = dynamic(() =>
  import("./create-estimate-modal").then((mod) => mod.CreateEstimateModal),
);
const EstimatesListFilterSheet = dynamic(() =>
  import("./estimates-list-filter-sheet").then((mod) => mod.EstimatesListFilterSheet),
);

interface EstimatesListPanelProps {
  estimates: EstimateListPageItem[];
  createFormData: PublicEstimateRequestPageData;
  createEstimateGate: CreateEstimateGate;
  billingHref: string | null;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
  activationProgress: ActivationProgressClient | null;
  /** False for workspace VIEWERs: the ways to create an estimate are hidden. */
  canEdit: boolean;
}

export function EstimatesListPanel({
  estimates,
  createFormData,
  createEstimateGate,
  billingHref,
  workspaceId,
  workspaceSlug,
  locale,
  activationProgress,
  canEdit,
}: EstimatesListPanelProps) {
  const t = useTranslations("estimates");
  const tFormBadge = useTranslations("activation.formBadge");
  const tInvites = useTranslations("workspaces.invitations");
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const inviteAcceptedHandledRef = useRef(false);
  const { currentUserId } = useWorkspaceContext();
  const activation = activationProgress ?? {
    eligible: false,
    industry: "OTHER" as const,
    latestEstimateId: null,
    hasPublicFormSubmission: false,
    steps: [],
    completedCount: 0,
    totalCount: 3,
  };
  const { refreshActivationUi } = useActivationUiState(
    activation,
    workspaceSlug,
    currentUserId,
  );
  const { preferences, toggleOptionalColumn, setPageSize } =
    useEstimatesListPreferences(workspaceSlug);
  const { visibleColumns, pageSize } = preferences;
  const [createOpen, setCreateOpen] = useState(false);
  const createModalMounted = useHasOpened(createOpen);
  const [searchQuery, setSearchQuery] = useState("");
  const [listFilter, setListFilter] = useState(EMPTY_ESTIMATE_LIST_FILTER);
  const [dateRange, setDateRange] = useState(EMPTY_ESTIMATE_LIST_DATE_RANGE);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const filterSheetMounted = useHasOpened(filterSheetOpen);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (searchParams.get("inviteAccepted") !== "1" || inviteAcceptedHandledRef.current) {
      return;
    }

    inviteAcceptedHandledRef.current = true;
    appToast.success(tInvites("actionAccepted"));
    router.replace(pathname, { scroll: false });
  }, [pathname, router, searchParams, tInvites]);

  const handlePageSizeChange = (nextPageSize: number) => {
    if (nextPageSize !== 10 && nextPageSize !== 20 && nextPageSize !== 50) {
      return;
    }
    setPageSize(nextPageSize);
    setPage(1);
  };

  const filterActive = hasActiveListFilters(listFilter);
  const dateRangeActive = hasActiveDateRange(dateRange);
  const hasActiveQuery =
    searchQuery.trim().length > 0 || filterActive || dateRangeActive;

  const filteredEstimates = useMemo(() => {
    const list = estimates.filter((estimate) =>
      estimateIsVisible(estimate, {
        searchQuery,
        filter: listFilter,
        dateRange,
      }),
    );

    list.sort((a, b) => {
      const aDate = a.latestVersion?.updatedAt ?? a.createdAt;
      const bDate = b.latestVersion?.updatedAt ?? b.createdAt;
      return bDate.getTime() - aDate.getTime();
    });

    return list;
  }, [estimates, searchQuery, listFilter, dateRange]);

  const totalCount = filteredEstimates.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageEstimates = filteredEstimates.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, listFilter, dateRange]);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const hasEstimates = estimates.length > 0;
  const hasFilteredResults = filteredEstimates.length > 0;

  const handleFormLinkShared = useCallback(() => {
    if (!activationProgress?.eligible) {
      return;
    }

    notifyFormLinkShared({
      workspaceSlug,
      title: tFormBadge("afterCopyTitle"),
      description: tFormBadge("afterCopyDescription"),
      onStateChange: refreshActivationUi,
    });
  }, [activationProgress?.eligible, refreshActivationUi, tFormBadge, workspaceSlug]);

  const handleCopyFormLinkForHero = useCallback(async () => {
    const copied = await copyPublicFormLink(
      locale,
      workspaceSlug,
      t("list.hero.form.copyFallback"),
    );

    if (!copied) {
      return;
    }

    if (activationProgress?.eligible) {
      notifyFormLinkShared({
        workspaceSlug,
        title: tFormBadge("afterCopyTitle"),
        description: tFormBadge("afterCopyDescription"),
        onStateChange: refreshActivationUi,
      });
      return;
    }

    appToast.success(t("list.hero.form.copied"));
  }, [
    activationProgress?.eligible,
    locale,
    refreshActivationUi,
    t,
    tFormBadge,
    workspaceSlug,
  ]);

  const handleExportCsv = useCallback(() => {
    if (filteredEstimates.length === 0) {
      return;
    }

    const csv = buildEstimatesListCsv(
      filteredEstimates,
      {
        estimateName: t("list.columns.estimateName"),
        inquiry: t("list.columns.inquiry"),
        investment: t("list.columns.investment"),
        client: t("list.columns.client"),
        updated: t("list.columns.updated"),
        value: t("list.columns.value"),
        status: t("list.columns.status"),
      },
      locale,
      (status) => t(`status.${status}`),
    );

    downloadEstimatesListCsv(csv, `wyceny-${workspaceSlug}`);
  }, [filteredEstimates, locale, t, workspaceSlug]);

  return (
    <div className={cn("mx-auto min-w-0 w-full space-y-6", estimateEditorMaxWidthClass)}>
      <EstimateEditorLayoutStyles />

      {activationProgress ? (
        <ActivationEstimatesSection
          activationProgress={activationProgress}
          workspaceSlug={workspaceSlug}
          locale={locale}
          onCreateClick={() => setCreateOpen(true)}
        />
      ) : null}

      <EstimatesListHeroCards
        workspaceSlug={workspaceSlug}
        locale={locale}
        onCreateClick={canEdit ? () => setCreateOpen(true) : undefined}
        onCopyFormLink={() => void handleCopyFormLinkForHero()}
        onFormLinkShared={
          activationProgress?.eligible ? handleFormLinkShared : undefined
        }
      />

      <EstimatesListPlanLimitBanner
        createEstimateGate={createEstimateGate}
        billingHref={billingHref}
      />

      <EstimatesListStatsCards estimates={estimates} locale={locale} />

      <div className="surface-card overflow-hidden p-0">
        <EstimatesListToolbar
          locale={locale}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filterActive={filterActive}
          onOpenFilter={() => setFilterSheetOpen(true)}
          onClearFilter={() => setListFilter(EMPTY_ESTIMATE_LIST_FILTER)}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          preferences={preferences}
          onToggleColumn={toggleOptionalColumn}
          onPageSizeChange={handlePageSizeChange}
          onExportCsv={handleExportCsv}
          canExportCsv={hasFilteredResults}
        />

        {!hasEstimates ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <p className="text-sm text-muted-foreground">{t("page.empty")}</p>
            {canEdit ? (
              <Button variant="outline" onClick={() => setCreateOpen(true)}>
                {t("page.createFirst")}
              </Button>
            ) : null}
          </div>
        ) : !hasFilteredResults ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="text-sm text-muted-foreground">
              {hasActiveQuery ? t("list.noSearchResults") : t("page.empty")}
            </p>
          </div>
        ) : (
          <EstimatesListTable
            estimates={pageEstimates}
            workspaceSlug={workspaceSlug}
            locale={locale}
            visibleColumns={visibleColumns}
            footer={
              <PaginationControls
                className="px-4 pb-4"
                page={safePage}
                pageSize={pageSize}
                totalCount={totalCount}
                totalPages={totalPages}
                hasPreviousPage={safePage > 1}
                hasNextPage={safePage < totalPages}
                onPageChange={setPage}
                onPageSizeChange={handlePageSizeChange}
              />
            }
          />
        )}
      </div>

      {filterSheetMounted ? (
        <EstimatesListFilterSheet
          open={filterSheetOpen}
          onOpenChange={setFilterSheetOpen}
          estimates={estimates}
          searchQuery={searchQuery}
          appliedDateRange={dateRange}
          appliedFilter={listFilter}
          onApply={setListFilter}
        />
      ) : null}

      {canEdit && createModalMounted ? (
        <CreateEstimateModal
          open={createOpen}
          onOpenChange={setCreateOpen}
          formData={createFormData}
          createEstimateGate={createEstimateGate}
          workspaceId={workspaceId}
          workspaceSlug={workspaceSlug}
          locale={locale}
        />
      ) : null}
    </div>
  );
}
