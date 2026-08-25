"use client";

import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import type { FilterState } from "./filter-context";
import { deleteFilterPreset, saveFilterPreset, subscribeSavedFilters, type SavedFilterEntry } from "./saved-filters";

export function useSavedFilters(user: User | null) {
  const [presets, setPresets] = useState<SavedFilterEntry[]>([]);

  useEffect(() => {
    if (!user) return;
    return subscribeSavedFilters(user.uid, setPresets);
  }, [user]);

  async function savePreset(label: string, filter: FilterState) {
    if (!user) return;
    await saveFilterPreset(user.uid, label, filter);
  }

  async function deletePreset(presetId: string) {
    if (!user) return;
    await deleteFilterPreset(user.uid, presetId);
  }

  return { presets: user ? presets : [], savePreset, deletePreset };
}
