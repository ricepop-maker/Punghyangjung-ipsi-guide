// 두 좌표 사이의 직선거리(km)를 하버사인 공식으로 계산합니다.
// 실제 이동 거리/시간이 아니라 "가까운/중간/먼 거리" 구간을 나누기 위한 근사치입니다.
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export type DistanceBand = "all" | "near" | "mid" | "far";

const NEAR_MAX_KM = 50;
const MID_MAX_KM = 150;

export function matchesDistanceBand(km: number, band: DistanceBand): boolean {
  if (band === "all") return true;
  if (band === "near") return km <= NEAR_MAX_KM;
  if (band === "mid") return km > NEAR_MAX_KM && km <= MID_MAX_KM;
  return km > MID_MAX_KM;
}
