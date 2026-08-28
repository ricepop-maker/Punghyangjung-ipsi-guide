import type { User } from "firebase/auth";
import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

// 9번 섹션 그룹. groups/{groupId} + groups/{groupId}/members/{uid} + inviteCodes/{code}
// (설계문서 13번 섹션). members 문서엔 설계문서 원안(role/mapColor/joinedAt)에 더해
// displayName·photoURL도 같이 저장합니다 — 그룹 멤버 목록에서 이름을 보여주려면 다른
// 사용자의 users/{uid} 문서를 읽을 권한이 없어도 되게, 가입 시점에 본인이 자기 값을 적어두는 방식입니다.
const MEMBER_COLORS = ["#3c6d8c", "#4f8f82", "#c99a3c", "#d95a2b", "#b3432f", "#e07a3f"];
const INVITE_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 0/O, 1/I 제외
const INVITE_TTL_DAYS = 7;
const INVITE_MAX_USES = 30;
const MAX_MEMBERS = 30;

export type GroupSummary = {
  id: string;
  name: string;
  ownerId: string;
  memberCount: number;
};

export type GroupMember = {
  uid: string;
  role: "owner" | "member";
  mapColor: string;
  displayName: string;
  photoURL: string | null;
  joinedAt: Timestamp | null;
};

export type InviteCodeInfo = {
  code: string;
  expiresAt: Timestamp;
  maxUses: number;
  useCount: number;
};

export async function createGroup(user: User, name: string): Promise<string> {
  const trimmed = name.trim().slice(0, 30);
  const groupRef = doc(collection(db, "groups"));
  const batch = writeBatch(db);
  batch.set(groupRef, {
    name: trimmed,
    ownerId: user.uid,
    memberIds: [user.uid],
    memberCount: 1,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "groups", groupRef.id, "members", user.uid), {
    role: "owner",
    mapColor: MEMBER_COLORS[0],
    displayName: user.displayName ?? "이름 없음",
    photoURL: user.photoURL ?? null,
    joinedAt: serverTimestamp(),
  });
  await batch.commit();
  return groupRef.id;
}

export function subscribeMyGroups(uid: string, onChange: (groups: GroupSummary[]) => void): Unsubscribe {
  const q = query(collection(db, "groups"), where("memberIds", "array-contains", uid));
  return onSnapshot(q, (snap) => {
    onChange(
      snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: data.name as string,
          ownerId: data.ownerId as string,
          memberCount: data.memberCount as number,
        };
      })
    );
  });
}

export function subscribeGroupMembers(groupId: string, onChange: (members: GroupMember[]) => void): Unsubscribe {
  const q = query(collection(db, "groups", groupId, "members"), orderBy("joinedAt", "asc"));
  return onSnapshot(q, (snap) => {
    onChange(
      snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          role: data.role as GroupMember["role"],
          mapColor: data.mapColor as string,
          displayName: data.displayName as string,
          photoURL: (data.photoURL as string) ?? null,
          joinedAt: (data.joinedAt as Timestamp) ?? null,
        };
      })
    );
  });
}

function randomCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += INVITE_CODE_CHARS[Math.floor(Math.random() * INVITE_CODE_CHARS.length)];
  return code;
}

// Q13-2 결정: 재발급 시 이전 코드는 자동 무효화. 코드는 6자리 랜덤 문자열이고 문서 id로 씁니다
// (충돌 시 permission-denied로 실패하므로 새 코드로 재시도).
export async function createInviteCode(groupId: string): Promise<InviteCodeInfo> {
  const existingActive = await getDocs(
    query(collection(db, "inviteCodes"), where("groupId", "==", groupId), where("active", "==", true))
  );
  const deactivateBatch = writeBatch(db);
  existingActive.docs.forEach((d) => deactivateBatch.update(d.ref, { active: false }));
  if (!existingActive.empty) await deactivateBatch.commit();

  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode();
    const ref = doc(db, "inviteCodes", code);
    try {
      const batch = writeBatch(db);
      batch.set(ref, { groupId, expiresAt, maxUses: INVITE_MAX_USES, useCount: 0, active: true, createdAt: serverTimestamp() });
      await batch.commit();
      return { code, expiresAt, maxUses: INVITE_MAX_USES, useCount: 0 };
    } catch {
      // 코드 충돌(극히 드묾) — 다른 코드로 재시도
    }
  }
  throw new Error("초대 코드 생성에 실패했어요. 다시 시도해주세요.");
}

export async function getActiveInviteCode(groupId: string): Promise<InviteCodeInfo | null> {
  const snap = await getDocs(
    query(collection(db, "inviteCodes"), where("groupId", "==", groupId), where("active", "==", true))
  );
  const found = snap.docs.find((d) => (d.data().expiresAt as Timestamp).toMillis() > Date.now());
  if (!found) return null;
  const data = found.data();
  return { code: found.id, expiresAt: data.expiresAt as Timestamp, maxUses: data.maxUses as number, useCount: data.useCount as number };
}

export async function joinGroupByCode(user: User, rawCode: string): Promise<{ groupId: string; groupName: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!code) throw new Error("초대 코드를 입력해주세요.");

  const codeSnap = await getDoc(doc(db, "inviteCodes", code));
  if (!codeSnap.exists()) throw new Error("존재하지 않는 초대 코드예요.");
  const codeData = codeSnap.data();
  if (codeData.active !== true) throw new Error("더 이상 사용할 수 없는 초대 코드예요.");
  if ((codeData.expiresAt as Timestamp).toMillis() <= Date.now()) throw new Error("만료된 초대 코드예요.");
  if ((codeData.useCount as number) >= (codeData.maxUses as number)) throw new Error("이 초대 코드는 사용 횟수를 다 썼어요.");

  const groupId = codeData.groupId as string;
  const groupRef = doc(db, "groups", groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error("그룹을 찾을 수 없어요.");
  const groupData = groupSnap.data();
  const groupName = groupData.name as string;
  const memberIds = groupData.memberIds as string[];

  if (memberIds.includes(user.uid)) return { groupId, groupName }; // 이미 멤버 — 조용히 성공 처리

  if (memberIds.length >= MAX_MEMBERS) throw new Error("이 그룹은 이미 정원(30명)이 찼어요.");

  const batch = writeBatch(db);
  batch.update(doc(db, "inviteCodes", code), { useCount: increment(1) });
  batch.update(groupRef, { memberIds: arrayUnion(user.uid), memberCount: increment(1) });
  batch.set(doc(db, "groups", groupId, "members", user.uid), {
    role: "member",
    mapColor: MEMBER_COLORS[memberIds.length % MEMBER_COLORS.length],
    displayName: user.displayName ?? "이름 없음",
    photoURL: user.photoURL ?? null,
    joinedAt: serverTimestamp(),
  });
  await batch.commit();

  return { groupId, groupName };
}
