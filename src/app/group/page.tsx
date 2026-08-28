"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import {
  createGroup,
  createInviteCode,
  getActiveInviteCode,
  joinGroupByCode,
  subscribeGroupMembers,
  type GroupMember,
  type InviteCodeInfo,
} from "@/lib/groups";
import { useMyGroups } from "@/lib/use-groups";
import styles from "./page.module.css";

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#26301e" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fbfdf5" strokeWidth={2.4} strokeLinecap="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  );
}

function formatExpiry(ts: InviteCodeInfo["expiresAt"]): string {
  const d = ts.toDate();
  return `${d.getMonth() + 1}월 ${d.getDate()}일까지`;
}

export default function GroupPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const groups = useMyGroups(user);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinNotice, setJoinNotice] = useState<string | null>(null);

  const [members, setMembers] = useState<GroupMember[]>([]);
  // 그룹 id별로 따로 보관(값 없음 = 아직 안 불러옴) — 그룹을 옮겨 다닐 때 이전 그룹의 초대 코드가 잠깐 보이는 걸 방지.
  const [inviteInfoByGroup, setInviteInfoByGroup] = useState<Record<string, InviteCodeInfo | null>>({});
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code");
    // URL의 ?code= 값을 한 번만 읽어와 입력창에 채워주는 것 — window는 마운트 후에만 있어 effect 밖에서 계산 불가.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (code) setJoinCode(code.toUpperCase());
  }, []);

  const selectedGroup = useMemo(() => groups.find((g) => g.id === selectedGroupId) ?? null, [groups, selectedGroupId]);
  const isOwner = !!(selectedGroup && user && selectedGroup.ownerId === user.uid);

  useEffect(() => {
    if (!selectedGroupId) return;
    return subscribeGroupMembers(selectedGroupId, setMembers);
  }, [selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId || !isOwner || selectedGroupId in inviteInfoByGroup) return;
    const groupId = selectedGroupId;
    getActiveInviteCode(groupId)
      .then((info) => setInviteInfoByGroup((prev) => ({ ...prev, [groupId]: info })))
      .catch(() => setInviteError("초대 코드를 불러오지 못했어요."));
  }, [selectedGroupId, isOwner, inviteInfoByGroup]);

  const inviteInfo = selectedGroupId ? (inviteInfoByGroup[selectedGroupId] ?? null) : null;

  async function handleCreateGroup() {
    if (!user || creating) return;
    const name = createName.trim();
    if (!name) return;
    setCreating(true);
    setCreateError(null);
    try {
      const groupId = await createGroup(user, name);
      setCreateName("");
      setCreateOpen(false);
      setSelectedGroupId(groupId);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "그룹 생성에 실패했어요.");
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin() {
    if (!user || joining) return;
    setJoining(true);
    setJoinError(null);
    setJoinNotice(null);
    try {
      const { groupId, groupName } = await joinGroupByCode(user, joinCode);
      setJoinCode("");
      setJoinNotice(`${groupName} 그룹에 참여했어요!`);
      setSelectedGroupId(groupId);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "참여에 실패했어요.");
    } finally {
      setJoining(false);
    }
  }

  async function handleCreateInvite() {
    if (!selectedGroupId || creatingInvite) return;
    const groupId = selectedGroupId;
    setCreatingInvite(true);
    setInviteError(null);
    try {
      const info = await createInviteCode(groupId);
      setInviteInfoByGroup((prev) => ({ ...prev, [groupId]: info }));
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "초대 코드 발급에 실패했어요.");
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleShareInvite() {
    if (!inviteInfo) return;
    const url = `${window.location.origin}/group?code=${inviteInfo.code}`;
    const text = `${selectedGroup?.name ?? "그룹"}에 초대할게요! 코드: ${inviteInfo.code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "그룹 초대", text, url });
        return;
      } catch {
        return; // 공유 취소는 조용히 무시
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopyNotice("초대 링크를 복사했어요");
      setTimeout(() => setCopyNotice(null), 2000);
    } catch {
      setCopyNotice(null);
    }
  }

  if (loading) {
    return (
      <main className={styles.shell}>
        <div className={styles.centerState}>
          <p className={styles.centerStateText}>확인하는 중...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className={styles.shell}>
        <div className={styles.centerState}>
          <p className={styles.centerStateText}>
            그룹은 로그인해야
            <br />
            만들거나 참여할 수 있어요.
          </p>
          <button className={styles.primaryButton} onClick={() => void signInWithGoogle()}>
            Google로 로그인
          </button>
          <Link href="/">홈으로</Link>
        </div>
      </main>
    );
  }

  if (selectedGroup) {
    return (
      <main className={styles.shell}>
        <div className={styles.header}>
          <button className={styles.iconButton} aria-label="뒤로" onClick={() => setSelectedGroupId(null)}>
            <BackIcon />
          </button>
          <span className={styles.title}>{selectedGroup.name}</span>
          <span className={styles.countBadge}>{selectedGroup.memberCount}/30</span>
        </div>

        <div className={styles.body}>
          <div className={styles.section}>
            <div className={styles.sectionTitle}>멤버</div>
            <div className={styles.list}>
              {members.map((m) => (
                <div key={m.uid} className={styles.memberRow}>
                  <span className={styles.memberAvatar} style={{ background: m.mapColor }}>
                    {m.photoURL ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.photoURL} alt="" className={styles.memberAvatarImg} />
                    ) : (
                      <PersonIcon />
                    )}
                  </span>
                  <span className={styles.memberName}>{m.displayName}</span>
                  {m.role === "owner" && <span className={styles.ownerBadge}>그룹장</span>}
                </div>
              ))}
            </div>
          </div>

          {isOwner && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>초대하기</div>
              {inviteError && <p className={styles.errorText}>{inviteError}</p>}
              {inviteInfo ? (
                <div className={styles.inviteCard}>
                  <div className={styles.inviteCode}>{inviteInfo.code}</div>
                  <div className={styles.inviteMeta}>
                    {formatExpiry(inviteInfo.expiresAt)} · {inviteInfo.useCount}/{inviteInfo.maxUses}명 사용
                  </div>
                  <div className={styles.inviteActions}>
                    <button type="button" className={styles.primaryButtonSmall} onClick={() => void handleShareInvite()}>
                      {copyNotice ?? "초대 링크 공유"}
                    </button>
                    <button type="button" className={styles.ghostButtonSmall} disabled={creatingInvite} onClick={() => void handleCreateInvite()}>
                      재발급
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className={styles.primaryButtonSmall} disabled={creatingInvite} onClick={() => void handleCreateInvite()}>
                  {creatingInvite ? "만드는 중..." : "초대 코드 만들기"}
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className={styles.shell}>
      <div className={styles.header}>
        <Link href="/" className={styles.iconButton} aria-label="뒤로">
          <BackIcon />
        </Link>
        <span className={styles.title}>그룹</span>
        <span className={styles.headerSpacer} />
      </div>

      <div className={styles.body}>
        <div className={styles.section}>
          <div className={styles.sectionTitle}>그룹 참여하기</div>
          {joinError && <p className={styles.errorText}>{joinError}</p>}
          {joinNotice && <p className={styles.noticeText}>{joinNotice}</p>}
          <div className={styles.joinRow}>
            <input
              className={styles.joinInput}
              placeholder="초대 코드 입력"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              maxLength={6}
            />
            <button type="button" className={styles.primaryButtonSmall} disabled={!joinCode.trim() || joining} onClick={() => void handleJoin()}>
              {joining ? "참여하는 중..." : "참여하기"}
            </button>
          </div>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionTitleRow}>
            <div className={styles.sectionTitle}>내 그룹 · {groups.length}</div>
            <button type="button" className={styles.linkButton} onClick={() => setCreateOpen((v) => !v)}>
              + 새 그룹
            </button>
          </div>

          {createOpen && (
            <>
              {createError && <p className={styles.errorText}>{createError}</p>}
              <div className={styles.joinRow}>
                <input
                  className={styles.joinInput}
                  placeholder="그룹 이름 (예: 우리 가족 여행)"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  maxLength={30}
                  autoFocus
                />
                <button type="button" className={styles.primaryButtonSmall} disabled={!createName.trim() || creating} onClick={() => void handleCreateGroup()}>
                  {creating ? "만드는 중..." : "만들기"}
                </button>
              </div>
            </>
          )}

          {groups.length === 0 ? (
            <div className={styles.emptyState}>
              아직 속한 그룹이 없어요.
              <br />
              그룹을 만들거나 초대 코드로 참여해보세요.
            </div>
          ) : (
            <div className={styles.list}>
              {groups.map((g) => (
                <button key={g.id} type="button" className={styles.groupRow} onClick={() => setSelectedGroupId(g.id)}>
                  <div className={styles.groupRowInfo}>
                    <span className={styles.groupRowName}>{g.name}</span>
                    <span className={styles.groupRowMeta}>{g.memberCount}/30명</span>
                  </div>
                  {g.ownerId === user.uid && <span className={styles.ownerBadge}>그룹장</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
