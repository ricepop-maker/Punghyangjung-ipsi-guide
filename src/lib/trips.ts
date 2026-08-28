import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import type { FilterState } from "./filter-context";
import { REGION_GROUP_MAP, type RegionGroupId, type Region } from "./regions";

// 설계문서 13번 섹션 users/{uid}/trips 스키마. "여행 확정하기" 시점에 한 번 생성되고,
// 이후 "다녀왔어요"(1.5단계)에서 status만 visited로 바뀝니다.
export async function confirmTrip(uid: string, region: Region, filter: FilterState): Promise<string> {
  const tripsRef = collection(db, "users", uid, "trips");
  const doc = await addDoc(tripsRef, {
    regionId: region.id,
    regionName: region.name,
    regionGroup: region.regionGroup,
    regionGroupColor: REGION_GROUP_MAP[region.regionGroup].color,
    status: "confirmed",
    favorited: false,
    filters: filter,
    itinerary: null,
    confirmedAt: serverTimestamp(),
    visitedAt: null,
    sharedGroupIds: [],
    deletedAt: null,
  });
  return doc.id;
}

export type TripEntry = {
  id: string;
  regionId: string;
  regionName: string;
  regionGroup: RegionGroupId;
  regionGroupColor: string;
  status: "confirmed" | "visited";
  confirmedAt: Timestamp | null;
  visitedAt: Timestamp | null;
};

// 8번 섹션 "다녀온 곳 지도" — status가 visited로 바뀐 여행을 지도/목록에 표시합니다.
export function subscribeTrips(uid: string, onChange: (trips: TripEntry[]) => void): Unsubscribe {
  const q = query(collection(db, "users", uid, "trips"), orderBy("confirmedAt", "desc"));
  return onSnapshot(q, (snap) => {
    const trips = snap.docs
      .filter((d) => (d.data().deletedAt ?? null) === null)
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          regionId: data.regionId as string,
          regionName: data.regionName as string,
          regionGroup: data.regionGroup as RegionGroupId,
          regionGroupColor: data.regionGroupColor as string,
          status: data.status as TripEntry["status"],
          confirmedAt: (data.confirmedAt as Timestamp) ?? null,
          visitedAt: (data.visitedAt as Timestamp) ?? null,
        };
      });
    onChange(trips);
  });
}

// 지도에서 방문 기록이 없는 지역을 탭했을 때 — 룰렛 확정 절차 없이 곧바로 "다녀온" 기록을 남깁니다.
export async function addVisitedTrip(uid: string, region: Region): Promise<string> {
  const tripsRef = collection(db, "users", uid, "trips");
  const docRef = await addDoc(tripsRef, {
    regionId: region.id,
    regionName: region.name,
    regionGroup: region.regionGroup,
    regionGroupColor: REGION_GROUP_MAP[region.regionGroup].color,
    status: "visited",
    favorited: false,
    filters: null,
    itinerary: null,
    confirmedAt: serverTimestamp(),
    visitedAt: serverTimestamp(),
    sharedGroupIds: [],
    deletedAt: null,
  });
  return docRef.id;
}

export async function markTripVisited(uid: string, tripId: string): Promise<void> {
  await updateDoc(doc(db, "users", uid, "trips", tripId), {
    status: "visited",
    visitedAt: serverTimestamp(),
  });
}

// 리스크 섹션의 "최근 삭제 기록 임시 보관" 대응 — 실제 삭제 대신 deletedAt만 세팅하는 소프트 삭제.
export async function softDeleteTrip(uid: string, tripId: string): Promise<void> {
  await updateDoc(doc(db, "users", uid, "trips", tripId), {
    deletedAt: serverTimestamp(),
  });
}
