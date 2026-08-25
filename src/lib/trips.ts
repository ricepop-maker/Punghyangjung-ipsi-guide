import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import type { FilterState } from "./filter-context";
import { REGION_GROUP_MAP, type Region } from "./regions";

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
