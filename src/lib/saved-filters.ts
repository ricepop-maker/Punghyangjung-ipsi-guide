import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import type { FilterState } from "./filter-context";

// 설계문서 13번 섹션 users/{uid}/savedFilters 스키마. 자주 쓰는 조건 프리셋 —
// origin(위치)은 순간의 값이라 저장하지 않고, 나머지 조건만 저장합니다.
export type SavedFilterEntry = {
  id: string;
  label: string;
  selectedGroups: FilterState["selectedGroups"];
  distanceBand: FilterState["distanceBand"];
  excludedRegionIds: FilterState["excludedRegionIds"];
  tripLength: FilterState["tripLength"];
  excludeVisited: FilterState["excludeVisited"];
};

export async function saveFilterPreset(uid: string, label: string, filter: FilterState): Promise<void> {
  await addDoc(collection(db, "users", uid, "savedFilters"), {
    label,
    selectedGroups: filter.selectedGroups,
    distanceBand: filter.distanceBand,
    excludedRegionIds: filter.excludedRegionIds,
    tripLength: filter.tripLength,
    excludeVisited: filter.excludeVisited,
    createdAt: serverTimestamp(),
  });
}

export async function deleteFilterPreset(uid: string, presetId: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid, "savedFilters", presetId));
}

export function subscribeSavedFilters(uid: string, onChange: (presets: SavedFilterEntry[]) => void): Unsubscribe {
  const q = query(collection(db, "users", uid, "savedFilters"), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    onChange(
      snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          label: data.label as string,
          selectedGroups: data.selectedGroups as FilterState["selectedGroups"],
          distanceBand: data.distanceBand as FilterState["distanceBand"],
          excludedRegionIds: data.excludedRegionIds as FilterState["excludedRegionIds"],
          tripLength: data.tripLength as FilterState["tripLength"],
          excludeVisited: (data.excludeVisited as boolean) ?? false,
        };
      })
    );
  });
}
