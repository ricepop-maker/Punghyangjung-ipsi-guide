// "다녀온 곳 지도"용 SVG 지역 경계 데이터를 생성합니다.
//
// southkorea/southkorea-maps의 시/군/구 GeoJSON을 받아, seed-regions.mjs와 동일한 규칙으로
// 특별시·광역시(도시 하나) / 일반 시 산하 자치구(도시 하나)를 병합해 Firestore regions 컬렉션의
// id와 1:1 대응하는 SVG path(d 속성) 데이터를 만듭니다.
//
// 좌표는 위도 보정(cos(중위도))을 적용한 평면 투영 후, Douglas-Peucker로 단순화해서
// 모바일 화면 크기(수백 px)에 맞는 용량으로 줄입니다. 지역 데이터가 바뀌지 않는 한 다시 실행할
// 필요는 없습니다(정적 생성 파일이라 런타임에는 네트워크 호출이 없습니다).
//
// 사용법: node scripts/generate-map-paths.mjs

import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.join(__dirname, "..", "src", "lib", "region-map-paths.generated.ts");

const MUNICIPALITIES_URL =
  "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json";

const METRO_MERGE_CODES = ["11", "21", "22", "23", "24", "25", "26"];
const ORDINARY_CITY_GU_PATTERN = /^(.+시)(.+구)$/;

const VIEWBOX_W = 340;
const VIEWBOX_H = 430;
const PADDING = 4;
const SIMPLIFY_EPSILON = 0.6; // 출력 좌표계(px) 기준
const MIN_RING_AREA = 0.4; // 이보다 작은 링(단순화 후)은 노이즈로 보고 버림

function ringsOf(geometry) {
  return geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
}

function douglasPeucker(points, epsilon) {
  if (points.length < 3) return points;
  let maxDist = 0;
  let index = 0;
  const [x1, y1] = points[0];
  const [x2, y2] = points[points.length - 1];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  // GeoJSON 링은 첫 점과 끝 점이 같은 폐곡선이라 시작-끝을 잇는 기준선의 길이가 0이 되고,
  // 그러면 수선의 발 거리 공식이 모든 점에서 0을 반환해버려 전체가 곧바로 2점으로 뭉개집니다.
  // 이 경우엔 시작점까지의 직선 거리로 대신 가장 먼 점을 찾아 둘로 쪼갭니다.
  for (let i = 1; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const dist = len < 1e-9 ? Math.hypot(x0 - x1, y0 - y1) : Math.abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / len;
    if (dist > maxDist) {
      maxDist = dist;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = douglasPeucker(points.slice(0, index + 1), epsilon);
    const right = douglasPeucker(points.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[points.length - 1]];
}

function ringArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2);
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

async function main() {
  console.log("시/군/구 경계 데이터를 내려받는 중...");
  const res = await fetch(MUNICIPALITIES_URL);
  if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
  const geojson = await res.json();

  let lngMin = Infinity, lngMax = -Infinity, latMin = Infinity, latMax = -Infinity;
  for (const f of geojson.features) {
    for (const ring of ringsOf(f.geometry)) {
      for (const [lng, lat] of ring) {
        if (lng < lngMin) lngMin = lng;
        if (lng > lngMax) lngMax = lng;
        if (lat < latMin) latMin = lat;
        if (lat > latMax) latMax = lat;
      }
    }
  }
  const cosLat = Math.cos(((latMin + latMax) / 2) * (Math.PI / 180));
  const xMin = lngMin * cosLat;
  const xMax = lngMax * cosLat;
  const availW = VIEWBOX_W - PADDING * 2;
  const availH = VIEWBOX_H - PADDING * 2;
  const scale = Math.min(availW / (xMax - xMin), availH / (latMax - latMin));
  const usedW = (xMax - xMin) * scale;
  const usedH = (latMax - latMin) * scale;
  const padX = PADDING + (availW - usedW) / 2;
  const padY = PADDING + (availH - usedH) / 2;

  function project(lng, lat) {
    const x = (lng * cosLat - xMin) * scale + padX;
    const y = (latMax - lat) * scale + padY;
    return [round1(x), round1(y)];
  }

  // seed-regions.mjs와 동일한 그룹핑 규칙: 특별시·광역시는 시/도 코드로, 일반 시 산하
  // 자치구는 "OO시" 이름으로, 나머지는 개별 코드로 묶습니다.
  const groups = new Map(); // regionId -> feature[]
  const cityGuBuckets = new Map(); // "수원시" -> feature[]

  for (const f of geojson.features) {
    const code = f.properties.code;
    const provinceCode = code.slice(0, 2);
    if (METRO_MERGE_CODES.includes(provinceCode)) {
      if (!groups.has(provinceCode)) groups.set(provinceCode, []);
      groups.get(provinceCode).push(f);
      continue;
    }
    const match = f.properties.name.match(ORDINARY_CITY_GU_PATTERN);
    if (match) {
      const cityName = match[1];
      if (!cityGuBuckets.has(cityName)) cityGuBuckets.set(cityName, []);
      cityGuBuckets.get(cityName).push(f);
      continue;
    }
    groups.set(code, [f]);
  }
  for (const features of cityGuBuckets.values()) {
    const id = `${features[0].properties.code.slice(0, 4)}0`;
    groups.set(id, features);
  }

  console.log(`${groups.size}개 지역으로 병합, 투영 + 단순화 중...`);
  const paths = {};
  const labelPoints = {}; // regionId -> [x, y] — 라벨을 찍을 위치(병합된 도형 전체의 평균 중심)
  for (const [regionId, features] of groups.entries()) {
    const subpaths = [];
    let sx = 0, sy = 0, count = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const f of features) {
      for (const ring of ringsOf(f.geometry)) {
        const projected = ring.map(([lng, lat]) => project(lng, lat));
        for (const [x, y] of projected) {
          sx += x;
          sy += y;
          count++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const simplified = douglasPeucker(projected, SIMPLIFY_EPSILON);
        if (simplified.length < 3 || ringArea(simplified) < MIN_RING_AREA) continue;
        subpaths.push(`M${simplified.map(([x, y]) => `${x},${y}`).join("L")}Z`);
      }
    }
    if (subpaths.length > 0) {
      paths[regionId] = subpaths.join("");
      // 평균 중심이 도형 밖(오목한 모양 등)으로 나갈 수 있어, bbox 중심과 섞어 안전한 위치로 보정.
      const meanX = sx / count, meanY = sy / count;
      const bboxCx = (minX + maxX) / 2, bboxCy = (minY + maxY) / 2;
      labelPoints[regionId] = [round1(meanX * 0.5 + bboxCx * 0.5), round1(meanY * 0.5 + bboxCy * 0.5)];
    }
  }

  const totalChars = Object.values(paths).reduce((s, p) => s + p.length, 0);
  console.log(`${Object.keys(paths).length}개 지역 path 생성, 총 ${(totalChars / 1024).toFixed(1)}KB`);

  const out = `// scripts/generate-map-paths.mjs로 자동 생성된 파일입니다. 직접 수정하지 마세요.
// 지역 데이터(seed-regions.mjs)가 바뀌면 이 스크립트를 다시 실행해 갱신하세요.

export const MAP_VIEWBOX = { width: ${VIEWBOX_W}, height: ${VIEWBOX_H} };

export const REGION_MAP_PATHS: Record<string, string> = ${JSON.stringify(paths)};

export const REGION_LABEL_POINTS: Record<string, [number, number]> = ${JSON.stringify(labelPoints)};
`;
  writeFileSync(OUT_PATH, out, "utf8");
  console.log(`작성 완료: ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
