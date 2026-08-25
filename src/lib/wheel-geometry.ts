import { REGION_GROUP_MAP, type Region } from "./regions";

export const WHEEL_CX = 172;
export const WHEEL_CY = 192;
export const WHEEL_R = 160;
export const WHEEL_HUB = 53;
const PEG_R = WHEEL_R + 9;

export type Slice = {
  region: Region;
  path: string;
  color: string;
  labelX: number;
  labelY: number;
  labelTransform: string;
  midAngle: number;
};

export type Peg = { x: number; y: number };
export type Boundary = { x1: number; y1: number; x2: number; y2: number };

// 2자리로 반올림 — 그렇지 않으면 서버(Node)와 클라이언트(브라우저) V8의 부동소수점
// 문자열 변환이 마지막 자리에서 미세하게 달라져 하이드레이션 경고가 발생합니다.
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function toXY(r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [round(WHEEL_CX + r * Math.cos(rad)), round(WHEEL_CY + r * Math.sin(rad))];
}

function wedgePath(rOuter: number, rInner: number, a0: number, a1: number): string {
  const [ox1, oy1] = toXY(rOuter, a1);
  const [ox2, oy2] = toXY(rOuter, a0);
  const [ix1, iy1] = toXY(rInner, a0);
  const [ix2, iy2] = toXY(rInner, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${ox1} ${oy1} A ${rOuter} ${rOuter} 0 ${large} 0 ${ox2} ${oy2} L ${ix1} ${iy1} A ${rInner} ${rInner} 0 ${large} 1 ${ix2} ${iy2} Z`;
}

export function buildWheel(regions: Region[]) {
  const total = regions.length;
  const step = 360 / total;

  const slices: Slice[] = regions.map((region, i) => {
    const a0 = i * step;
    const a1 = a0 + step;
    const mid = a0 + step / 2;
    const color = REGION_GROUP_MAP[region.regionGroup].color;
    const path = wedgePath(WHEEL_R, WHEEL_HUB, a0, a1);
    const labelR = WHEEL_HUB + (WHEEL_R - WHEEL_HUB) * 0.7;
    const [lx, ly] = toXY(labelR, mid);
    // mid + 90: 접선(원둘레) 방향이 아니라 반지름을 따라 바깥을 향하는 세로 방향으로 정렬.
    let rot = round(mid + 90);
    if (rot > 90 && rot < 270) rot -= 180;
    return {
      region,
      path,
      color,
      labelX: lx,
      labelY: ly,
      labelTransform: `rotate(${rot} ${lx} ${ly})`,
      midAngle: mid,
    };
  });

  const pegs: Peg[] = regions.map((_, i) => {
    const [x, y] = toXY(PEG_R, i * step);
    return { x, y };
  });

  const groupBoundaries: Boundary[] = [];
  let lastGroup: string | null = null;
  regions.forEach((region, i) => {
    if (region.regionGroup !== lastGroup) {
      const a0 = i * step;
      const [x1, y1] = toXY(WHEEL_HUB, a0);
      const [x2, y2] = toXY(WHEEL_R, a0);
      groupBoundaries.push({ x1, y1, x2, y2 });
      lastGroup = region.regionGroup;
    }
  });

  return { slices, pegs, groupBoundaries, step };
}

/** 특정 슬라이스가 12시 방향(포인터) 아래로 오도록 하는 목표 회전각을 계산합니다. */
export function computeSpinRotation(currentRotation: number, targetIndex: number, sliceCount: number, extraSpins = 5) {
  const step = 360 / sliceCount;
  const targetMid = targetIndex * step + step / 2;
  const jitter = (Math.random() - 0.5) * (step * 0.6);
  const desiredMod = (((360 - targetMid + jitter) % 360) + 360) % 360;
  const prevMod = ((currentRotation % 360) + 360) % 360;
  let delta = desiredMod - prevMod;
  if (delta <= 0) delta += 360;
  return currentRotation + extraSpins * 360 + delta;
}
