// 지역 관련 타입과 6개 권역 그룹 정의. 실제 시/군/구 데이터는 Firestore `regions`
// 컬렉션에서 읽어옵니다 (src/lib/use-active-regions.ts, 설계문서 13번 섹션 스키마 참고).

export type RegionGroupId = "sudogwon" | "gangwon" | "chungcheong" | "jeolla" | "gyeongsang" | "jeju";

export type RegionGroup = {
  id: RegionGroupId;
  name: string;
  color: string;
};

export type Region = {
  id: string;
  name: string;
  regionGroup: RegionGroupId;
  lat: number;
  lng: number;
};

export const REGION_GROUPS: RegionGroup[] = [
  { id: "sudogwon", name: "수도권", color: "#3c6d8c" },
  { id: "gangwon", name: "강원", color: "#4f8f82" },
  { id: "chungcheong", name: "충청", color: "#c99a3c" },
  { id: "jeolla", name: "전라", color: "#d95a2b" },
  { id: "gyeongsang", name: "경상", color: "#b3432f" },
  { id: "jeju", name: "제주", color: "#e07a3f" },
];

export const REGION_GROUP_MAP: Record<RegionGroupId, RegionGroup> = Object.fromEntries(
  REGION_GROUPS.map((g) => [g.id, g])
) as Record<RegionGroupId, RegionGroup>;
