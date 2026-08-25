// 전국 시/군/구(약 250개) 마스터 데이터를 Firestore `regions` 컬렉션에 시딩합니다.
//
// 데이터 출처: southkorea/southkorea-maps (통계청 2018년 행정구역 경계, MIT 유사 공개 데이터)
// 좌표는 각 시/군/구 폴리곤의 중심점(centroid)으로 근사 계산합니다.
//
// 사용법:
//   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/seed-regions.mjs
//   (또는 이 파일과 같은 위치에 serviceAccountKey.json을 두면 자동으로 찾습니다)

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MUNICIPALITIES_URL =
  "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json";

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

function centroid(geometry) {
  const ring = largestRing(geometry);
  let sx = 0, sy = 0;
  for (const [x, y] of ring) {
    sx += x;
    sy += y;
  }
  return { lng: sx / ring.length, lat: sy / ring.length };
}

async function loadMunicipalities() {
  const res = await fetch(MUNICIPALITIES_URL);
  if (!res.ok) throw new Error(`municipalities fetch failed: ${res.status}`);
  const geojson = await res.json();
  return geojson.features.map((f) => {
    const code = f.properties.code;
    const provinceCode = code.slice(0, 2);
    const group = PROVINCE_CODE_TO_GROUP[provinceCode];
    if (!group) throw new Error(`알 수 없는 시/도 코드: ${provinceCode} (${f.properties.name})`);
    const { lat, lng } = centroid(f.geometry);
    return {
      id: code,
      name: f.properties.name,
      regionGroup: group,
      sido: PROVINCE_CODE_TO_SIDO[provinceCode],
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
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

async function main() {
  const credential = resolveCredential();
  initializeApp({ credential });
  const db = getFirestore();

  console.log("시/군/구 데이터를 내려받는 중...");
  const regions = await loadMunicipalities();
  console.log(`총 ${regions.length}개 지역. Firestore에 쓰는 중...`);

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
