import type { User } from "firebase/auth";

// firestore.rules의 isAdminEmail() 화이트리스트와 동일하게 유지합니다(Q14).
// 여기서는 UI 노출 여부만 결정 — 실제 쓰기 권한은 Firestore 보안 규칙이 강제합니다.
const ADMIN_EMAILS = ["ricepop@gmail.com"];

export function isAdminUser(user: User | null): boolean {
  return !!user?.email && ADMIN_EMAILS.includes(user.email);
}
