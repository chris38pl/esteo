"use client";

import { useState, type RefObject } from "react";
import { useTranslations } from "next-intl";

import { appToast } from "@/components/ui/app-toast";
import type { SectionData } from "@/features/estimates/components/estimate-items-table";
import { addSectionAction, deleteSectionAction } from "@/features/estimates/server/actions";
import type { Locale } from "@/lib/locale";

/** What the editor shares with the section and line item handlers. */
export interface EstimateEditingContext {
  activeVersionId: string | null;
  workspaceId: string;
  locale: Locale;
  isVersionReadOnly: boolean;
  sectionsRef: RefObject<SectionData[]>;
  commitSections: (updater: (prev: SectionData[]) => SectionData[]) => SectionData[];
  markDirty: () => void;
  triggerSave: () => void;
}

/** Adding, renaming and deleting sections of the open version. */
export function useEstimateSectionHandlers({
  activeVersionId,
  workspaceId,
  locale,
  isVersionReadOnly,
  sectionsRef,
  commitSections,
  markDirty,
  triggerSave,
}: EstimateEditingContext) {
  const t = useTranslations("estimates");
  const [isAddingSection, setIsAddingSection] = useState(false);

  const handleAddSection = async (): Promise<string | undefined> => {
    if (!activeVersionId || isVersionReadOnly || isAddingSection) return undefined;
    setIsAddingSection(true);
    try {
      const result = await addSectionAction({
        versionId: activeVersionId,
        workspaceId: workspaceId,
        title: t("editor.newSection"),
        locale,
      });
      if (result.success) {
        const sectionId = result.data.sectionId;
        commitSections((prev) => [
          ...prev,
          {
            id: sectionId,
            title: t("editor.newSection"),
            sortOrder: prev.length,
            items: [],
          },
        ]);
        return sectionId;
      }
      appToast.error(t("editor.addSectionError"));
      return undefined;
    } finally {
      setIsAddingSection(false);
    }
  };

  const handleUpdateSection = (sectionId: string, title: string) => {
    if (isVersionReadOnly) return;
    commitSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, title } : s)),
    );
    markDirty();
    triggerSave();
  };

  // The target stays set while the dialog animates closed, so its text does not flash.
  const [sectionPendingDelete, setSectionPendingDelete] = useState<SectionData | null>(null);
  const [sectionDeleteOpen, setSectionDeleteOpen] = useState(false);

  const deleteSectionNow = async (sectionId: string) => {
    if (isVersionReadOnly) return;
    const index = sectionsRef.current.findIndex((s) => s.id === sectionId);
    const removed = index >= 0 ? sectionsRef.current[index] : null;
    commitSections((prev) => prev.filter((s) => s.id !== sectionId));
    const result = await deleteSectionAction({
      sectionId,
      workspaceId: workspaceId,
      locale,
    });
    if (!result.success && removed) {
      // Put the section back where it was, so the screen matches what is saved.
      commitSections((prev) => {
        if (prev.some((s) => s.id === sectionId)) return prev;
        const next = [...prev];
        next.splice(Math.min(index, next.length), 0, removed);
        return next;
      });
      appToast.error(t("editor.deleteSectionError"));
    }
  };

  // An empty section goes at once; one with items asks first, because the delete is final.
  const handleDeleteSection = async (sectionId: string) => {
    if (isVersionReadOnly) return;
    const section = sectionsRef.current.find((s) => s.id === sectionId);
    if (!section) return;
    if (section.items.length === 0) {
      await deleteSectionNow(sectionId);
      return;
    }
    setSectionPendingDelete(section);
    setSectionDeleteOpen(true);
  };

  return {
    isAddingSection,
    handleAddSection,
    handleUpdateSection,
    handleDeleteSection,
    deleteSectionNow,
    sectionPendingDelete,
    sectionDeleteOpen,
    setSectionDeleteOpen,
  };
}
