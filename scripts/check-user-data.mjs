// 관리자 계정(ricepop@gmail.com)의 실제 로그인 후 Firestore 누적 상태를 확인합니다.
// users/{uid}/spinLog, savedFilters, trips 서브컬렉션을 조회해 개수와 최근 항목을 출력합니다.
//
// 사용법: node scripts/check-user-data.mjs [email]
// (email 생략 시 ricepop@gmail.com)

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const keyPath = path.join(__dirname, "..", "serviceAccountKey.json");

if (!existsSync(keyPath)) {
  console.error(`serviceAccountKey.json을 찾을 수 없습니다: ${keyPath}`);
  process.exit(1);
}

initializeApp({ credential: cert(keyPath) });
const auth = getAuth();
const db = getFirestore();

const email = process.argv[2] ?? "ricepop@gmail.com";

const user = await auth.getUserByEmail(email).catch(() => null);
if (!user) {
  console.error(`이 이메일로 로그인한 기록이 없습니다(Firebase Auth에 사용자 없음): ${email}`);
  process.exit(1);
}

console.log(`사용자: ${email} (uid: ${user.uid})`);
console.log(`마지막 로그인: ${user.metadata.lastSignInTime}`);
console.log("");

async function dump(name, orderField) {
  const snap = await db.collection("users").doc(user.uid).collection(name).orderBy(orderField, "desc").get();
  console.log(`--- ${name}: ${snap.size}개 ---`);
  for (const doc of snap.docs.slice(0, 5)) {
    console.log(JSON.stringify({ id: doc.id, ...doc.data() }, null, 2));
  }
  console.log("");
}

await dump("spinLog", "createdAt");
await dump("savedFilters", "createdAt");
await dump("trips", "confirmedAt");
