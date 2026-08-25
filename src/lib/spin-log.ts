import { addDoc, collection, limit, onSnapshot, orderBy, query, serverTimestamp, type Unsubscribe } from "firebase/firestore";
import { db } from "./firebase";
import { REGION_GROUP_MAP, type Region } from "./regions";

// 설계문서 13번 섹션 users/{uid}/spinLog 스키마. 스핀할 때마다(확정 여부 무관) 쌓이는
// 가벼운 로그 — 홈 화면 "최근 당첨 지역" 미니 프리뷰용입니다.
export type SpinHistoryEntry = {
  id: string;
  regionId: string;
  regionName: string;
  regionGroupColor: string;
};

export async function logSpin(uid: string, region: Region): Promise<void> {
  await addDoc(collection(db, "users", uid, "spinLog"), {
    regionId: region.id,
    regionName: region.name,
    regionGroupColor: REGION_GROUP_MAP[region.regionGroup].color,
    createdAt: serverTimestamp(),
  });
}

export function subscribeSpinHistory(uid: string, max: number, onChange: (entries: SpinHistoryEntry[]) => void): Unsubscribe {
  const q = query(collection(db, "users", uid, "spinLog"), orderBy("createdAt", "desc"), limit(max));
  return onSnapshot(q, (snap) => {
    onChange(
      snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          regionId: data.regionId as string,
          regionName: data.regionName as string,
          regionGroupColor: data.regionGroupColor as string,
        };
      })
    );
  });
}
