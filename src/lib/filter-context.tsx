"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { DistanceBand } from "./geo";
import { REGION_GROUPS, type RegionGroupId } from "./regions";

export type TripLength = "day" | "1n2d" | "2n_plus";

export type Origin = { lat: number; lng: number; label: string };

export type FilterState = {
  selectedGroups: RegionGroupId[];
  distanceBand: DistanceBand;
  origin: Origin | null;
  excludedRegionIds: string[];
  tripLength: TripLength;
  excludeVisited: boolean;
};

const ALL_GROUP_IDS = REGION_GROUPS.map((g) => g.id);

export const DEFAULT_FILTER: FilterState = {
  selectedGroups: ALL_GROUP_IDS,
  distanceBand: "all",
  origin: null,
  excludedRegionIds: [],
  tripLength: "1n2d",
  excludeVisited: false,
};

export function isDefaultFilter(f: FilterState): boolean {
  return (
    f.selectedGroups.length === ALL_GROUP_IDS.length &&
    f.distanceBand === "all" &&
    f.excludedRegionIds.length === 0 &&
    !f.excludeVisited
  );
}

type FilterContextValue = {
  filter: FilterState;
  setFilter: (next: FilterState) => void;
  reset: () => void;
};

const FilterContext = createContext<FilterContextValue | undefined>(undefined);

export function FilterProvider({ children }: { children: React.ReactNode }) {
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);
  const reset = useCallback(() => setFilter(DEFAULT_FILTER), []);
  const value = useMemo(() => ({ filter, setFilter, reset }), [filter, reset]);
  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

export function useFilter() {
  const ctx = useContext(FilterContext);
  if (!ctx) throw new Error("useFilter must be used within FilterProvider");
  return ctx;
}
