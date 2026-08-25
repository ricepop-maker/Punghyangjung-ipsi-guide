"use client";

import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { REGION_GROUP_MAP, type Region } from "./regions";
import { logSpin, subscribeSpinHistory, type SpinHistoryEntry } from "./spin-log";

const MAX_HISTORY = 5;

// 로그인 상태면 Firestore(users/{uid}/spinLog)를 실시간 구독해 기기·세션을 넘어 계속 누적,
// 비로그인이면 이번 세션(페이지 새로고침 전까지)에 한정된 로컬 상태만 사용합니다(설계문서 Q10).
export function useSpinHistory(user: User | null) {
  const [firestoreHistory, setFirestoreHistory] = useState<SpinHistoryEntry[]>([]);
  const [guestHistory, setGuestHistory] = useState<SpinHistoryEntry[]>([]);

  useEffect(() => {
    if (!user) return;
    return subscribeSpinHistory(user.uid, MAX_HISTORY, setFirestoreHistory);
  }, [user]);

  function recordSpin(region: Region) {
    if (user) {
      void logSpin(user.uid, region);
      return;
    }
    setGuestHistory((prev) =>
      [
        {
          id: `${region.id}-${Date.now()}`,
          regionId: region.id,
          regionName: region.name,
          regionGroupColor: REGION_GROUP_MAP[region.regionGroup].color,
        },
        ...prev,
      ].slice(0, MAX_HISTORY)
    );
  }

  return { history: user ? firestoreHistory : guestHistory, recordSpin };
}
