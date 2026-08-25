// 전국 시/군/구 마스터 데이터를 Firestore `regions` 컬렉션에 시딩합니다.
//
// 특별시·광역시(서울/부산/대구/인천/광주/대전/울산)는 자치구·군으로 나누지 않고
// 도시 하나를 지역 하나로 취급합니다. 수원·성남·안양·안산·고양·용인·청주·천안·전주·
// 포항·창원처럼 일반 "시"인데 인구가 많아 자치구로 나뉜 도시들도 마찬가지로 구
// 없이 도시 하나로 합칩니다(이름이 "OO시XX구" 형태인 항목을 자동으로 묶음).
// 그 외(강원·충청·전라·경상 등 "도"의 일반 시/군, 제주특별자치도의 제주시/서귀포시)는
// 기존대로 유지합니다.
//
// 데이터 출처: southkorea/southkorea-maps (통계청 2018년 행정구역 경계, MIT 유사 공개 데이터)
// 좌표는 각 폴리곤의 중심점(centroid)으로 근사 계산합니다.
//
// 사용법:
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/seed-regions.mjs
//   (또는 이 파일과 같은 위치에 serviceAccountKey.json을 두면 자동으로 찾습니다)
//
// 실행할 때마다 기존 regions 컬렉션을 전부 지우고 다시 씁니다(전체 재시딩).

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MUNICIPALITIES_URL =
  "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json";
const PROVINCES_URL =
  "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-provinces-2018-geo.json";

// 자치구·군으로 쪼개지 않고 도시 하나로 합칠 특별시·광역시(시/도 코드 2자리).
// 세종특별자치시(29)는 원본 데이터에 이미 산하 구분 없이 1개 지역으로만 들어있어 해당 없음.
// 제주특별자치도(39)는 "도"이고 제주시/서귀포시 2개 시로만 나뉘어 있어 지금처럼 유지.
const METRO_MERGE_CODES = ["11", "21", "22", "23", "24", "25", "26"];

// "수원시장안구", "포항시남구"처럼 일반 시 산하 자치구 이름 패턴 — 앞부분(OO시)으로 묶어서 병합.
const ORDINARY_CITY_GU_PATTERN = /^(.+시)(.+구)$/;

// 시/도 코드(행정구역 코드 앞 2자리) → 권역 그룹. Main.dc.html 목업 및 설계문서와 동일한 6개 그룹입니다.
const PROVINCE_CODE_TO_GROUP = {
  "11": "sudogwon", // 서울특별시
  "23": "sudogwon", // 인천광역시
  "31": "sudogwon", // 경기도
  "32": "gangwon", // 강원도
  "25": "chungcheong", // 대전광역시
  "29": "chungcheong", // 세종특별자치시
  "33": "chungcheong", // 충청북도
  "34": "chungcheong", // 충청남도
  "24": "jeolla", // 광주광역시
  "35": "jeolla", // 전라북도
  "36": "jeolla", // 전라남도
  "21": "gyeongsang", // 부산광역시
  "22": "gyeongsang", // 대구광역시
  "26": "gyeongsang", // 울산광역시
  "37": "gyeongsang", // 경상북도
  "38": "gyeongsang", // 경상남도
  "39": "jeju", // 제주특별자치도
};

const PROVINCE_CODE_TO_SIDO = {
  "11": "서울특별시",
  "23": "인천광역시",
  "31": "경기도",
  "32": "강원도",
  "25": "대전광역시",
  "29": "세종특별자치시",
  "33": "충청북도",
  "34": "충청남도",
  "24": "광주광역시",
  "35": "전라북도",
  "36": "전라남도",
  "21": "부산광역시",
  "22": "대구광역시",
  "26": "울산광역시",
  "37": "경상북도",
  "38": "경상남도",
  "39": "제주특별자치도",
};

function largestRing(geometry) {
  const rings = geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
  let best = rings[0];
  let bestArea = 0;
  for (const ring of rings) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const area = (maxX - minX) * (maxY - minY);
    if (area > bestArea) {
      bestArea = area;
      best = ring;
    }
  }
  return best;
}

function centroidFromPoints(points) {
  let sx = 0, sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  return { lng: sx / points.length, lat: sy / points.length };
}

function centroid(geometry) {
  return centroidFromPoints(largestRing(geometry));
}

function roundCoord(n) {
  return Math.round(n * 1e6) / 1e6;
}

async function loadMunicipalities() {
  const res = await fetch(MUNICIPALITIES_URL);
  if (!res.ok) throw new Error(`municipalities fetch failed: ${res.status}`);
  const geojson = await res.json();

  const singles = [];
  const cityGuGroups = new Map(); // "수원시" 등 -> 해당 시의 구 feature 목록

  for (const f of geojson.features) {
    const code = f.properties.code;
    const provinceCode = code.slice(0, 2);
    if (METRO_MERGE_CODES.includes(provinceCode)) continue; // 특별시·광역시는 loadMetroCities()가 처리

    const match = f.properties.name.match(ORDINARY_CITY_GU_PATTERN);
    if (match) {
      const cityName = match[1];
      if (!cityGuGroups.has(cityName)) cityGuGroups.set(cityName, []);
      cityGuGroups.get(cityName).push(f);
      continue;
    }

    const group = PROVINCE_CODE_TO_GROUP[provinceCode];
    if (!group) throw new Error(`알 수 없는 시/도 코드: ${provinceCode} (${f.properties.name})`);
    const { lat, lng } = centroid(f.geometry);
    singles.push({
      id: code,
      name: f.properties.name,
      regionGroup: group,
      sido: PROVINCE_CODE_TO_SIDO[provinceCode],
      lat: roundCoord(lat),
      lng: roundCoord(lng),
    });
  }

  const merged = [...cityGuGroups.entries()].map(([cityName, features]) => {
    const provinceCode = features[0].properties.code.slice(0, 2);
    const group = PROVINCE_CODE_TO_GROUP[provinceCode];
    if (!group) throw new Error(`알 수 없는 시/도 코드: ${provinceCode} (${cityName})`);
    const points = features.flatMap((f) => largestRing(f.geometry));
    const { lat, lng } = centroidFromPoints(points);
    // 구 코드들의 공통 앞자리(예: 31011~31014 → "3101")에 0을 붙여 도시 전체를 가리키는 id로 사용.
    // 원본 데이터에는 이 값을 쓰는 단독 항목이 없어 충돌하지 않습니다.
    const id = `${features[0].properties.code.slice(0, 4)}0`;
    return {
      id,
      name: cityName,
      regionGroup: group,
      sido: PROVINCE_CODE_TO_SIDO[provinceCode],
      lat: roundCoord(lat),
      lng: roundCoord(lng),
    };
  });

  return [...singles, ...merged];
}

// 특별시·광역시는 자치구·군 대신 도시 전체 폴리곤(시/도 레벨 데이터) 하나로 시딩합니다.
async function loadMetroCities() {
  const res = await fetch(PROVINCES_URL);
  if (!res.ok) throw new Error(`provinces fetch failed: ${res.status}`);
  const geojson = await res.json();
  return geojson.features
    .filter((f) => METRO_MERGE_CODES.includes(f.properties.code))
    .map((f) => {
      const code = f.properties.code;
      const group = PROVINCE_CODE_TO_GROUP[code];
      const { lat, lng } = centroid(f.geometry);
      return {
        id: code,
        name: PROVINCE_CODE_TO_SIDO[code],
        regionGroup: group,
        sido: PROVINCE_CODE_TO_SIDO[code],
        lat: roundCoord(lat),
        lng: roundCoord(lng),
      };
    });
}

function resolveCredential() {
  const envPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const candidates = [envPath, path.join(__dirname, "..", "serviceAccountKey.json"), path.join(__dirname, "serviceAccountKey.json")].filter(
    Boolean
  );
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const key = JSON.parse(readFileSync(candidate, "utf8"));
      return cert(key);
    }
  }
  throw new Error(
    "서비스 계정 키를 찾을 수 없습니다. serviceAccountKey.json을 프로젝트 루트에 두거나 GOOGLE_APPLICATION_CREDENTIALS 환경변수를 설정하세요."
  );
}

async function clearExistingRegions(db) {
  const snap = await db.collection("regions").get();
  if (snap.empty) return;
  const chunkSize = 400;
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += chunkSize) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + chunkSize)) batch.delete(d.ref);
    await batch.commit();
  }
  console.log(`  기존 ${docs.length}개 지역 삭제 완료`);
}

async function main() {
  const credential = resolveCredential();
  initializeApp({ credential });
  const db = getFirestore();

  console.log("시/군/구 + 특별시·광역시 데이터를 내려받는 중...");
  const [municipalities, metroCities] = await Promise.all([loadMunicipalities(), loadMetroCities()]);
  const regions = [...municipalities, ...metroCities];
  console.log(`총 ${regions.length}개 지역 (일반 시/군/구 ${municipalities.length}개 + 특별시·광역시 ${metroCities.length}개)`);

  console.log("기존 regions 컬렉션을 지우는 중...");
  await clearExistingRegions(db);

  console.log("Firestore에 쓰는 중...");
  const chunkSize = 400; // Firestore batch limit(500)보다 여유 있게
  for (let i = 0; i < regions.length; i += chunkSize) {
    const batch = db.batch();
    for (const region of regions.slice(i, i + chunkSize)) {
      const ref = db.collection("regions").doc(region.id);
      batch.set(ref, {
        name: region.name,
        regionGroup: region.regionGroup,
        sido: region.sido,
        lat: region.lat,
        lng: region.lng,
        imageUrl: "",
        intro: "",
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    console.log(`  ${Math.min(i + chunkSize, regions.length)}/${regions.length} 완료`);
  }

  console.log("완료!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
