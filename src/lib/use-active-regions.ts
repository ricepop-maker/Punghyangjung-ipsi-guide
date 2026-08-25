"use client";

import { collection, getDocs, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "./firebase";
import type { Region, RegionGroupId } from "./regions";

type State = { regions: Region[] | null; error: string | null };

export function useActiveRegions(): State {
  const [state, setState] = useState<State>({ regions: null, error: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const q = query(collection(db, "regions"), where("active", "==", true));
        const snap = await getDocs(q);
        if (cancelled) return;
        const regions: Region[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name as string,
              regionGroup: data.regionGroup as RegionGroupId,
              lat: data.lat as number,
              lng: data.lng as number,
            };
          })
          // 행정구역 코드(문서 id) 순 정렬 — 같은 시/도가 이어서 나오도록.
          .sort((a, b) => a.id.localeCompare(b.id));
        setState({ regions, error: null });
      } catch (err) {
        if (!cancelled) {
          setState({ regions: null, error: err instanceof Error ? err.message : "지역 데이터를 불러오지 못했어요" });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
