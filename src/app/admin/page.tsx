"use client";

import { collection, doc, getDocs, serverTimestamp, updateDoc } from "firebase/firestore";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { isAdminUser } from "@/lib/admin";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { REGION_GROUPS, REGION_GROUP_MAP, type RegionGroupId } from "@/lib/regions";
import styles from "./page.module.css";

type AdminRegion = {
  id: string;
  name: string;
  regionGroup: RegionGroupId;
  sido: string;
  active: boolean;
};

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#26301e" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

async function loadRegions(): Promise<AdminRegion[]> {
  const snap = await getDocs(collection(db, "regions"));
  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name as string,
        regionGroup: data.regionGroup as RegionGroupId,
        sido: (data.sido as string) ?? "",
        active: data.active !== false,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export default function AdminPage() {
  const { user, loading: authLoading, signInWithGoogle } = useAuth();
  const [regions, setRegions] = useState<AdminRegion[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<RegionGroupId | "all">("all");

  const authorized = isAdminUser(user);

  useEffect(() => {
    if (!authorized) return;
    let cancelled = false;
    loadRegions()
      .then((r) => {
        if (!cancelled) setRegions(r);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "지역 데이터를 불러오지 못했어요");
      });
    return () => {
      cancelled = true;
    };
  }, [authorized]);

  const filtered = useMemo(() => {
    if (!regions) return [];
    const q = query.trim();
    return regions.filter((r) => {
      if (groupFilter !== "all" && r.regionGroup !== groupFilter) return false;
      if (q.length > 0 && !r.name.includes(q)) return false;
      return true;
    });
  }, [regions, query, groupFilter]);

  const activeCount = useMemo(() => regions?.filter((r) => r.active).length ?? 0, [regions]);

  async function toggleActive(region: AdminRegion) {
    const nextActive = !region.active;
    setTogglingIds((s) => new Set(s).add(region.id));
    setToggleError(null);
    setRegions((prev) => prev && prev.map((r) => (r.id === region.id ? { ...r, active: nextActive } : r)));
    try {
      await updateDoc(doc(db, "regions", region.id), { active: nextActive, updatedAt: serverTimestamp() });
    } catch (err) {
      setRegions((prev) => prev && prev.map((r) => (r.id === region.id ? { ...r, active: region.active } : r)));
      setToggleError(err instanceof Error ? err.message : "변경에 실패했어요. 다시 시도해주세요.");
    } finally {
      setTogglingIds((s) => {
        const next = new Set(s);
        next.delete(region.id);
        return next;
      });
    }
  }

  if (authLoading) {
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
            관리자 화면은 로그인이 필요해요.
            <br />
            태호님 계정으로 로그인해주세요.
          </p>
          <button className={styles.primaryButton} onClick={() => void signInWithGoogle()}>
            Google로 로그인
          </button>
          <Link href="/">홈으로</Link>
        </div>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className={styles.shell}>
        <div className={styles.centerState}>
          <p className={styles.centerStateText}>
            이 화면은 관리자 계정만 접근할 수 있어요.
            <br />({user.email})
          </p>
          <Link href="/">홈으로</Link>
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
        <span className={styles.title}>지역 데이터 관리</span>
        {regions && (
          <span className={styles.countBadge}>
            {activeCount}/{regions.length} 활성
          </span>
        )}
      </div>

      {loadError && <div className={styles.errorBanner}>{loadError}</div>}
      {toggleError && <div className={styles.errorBanner}>{toggleError}</div>}

      <div className={styles.controls}>
        <input
          className={styles.searchInput}
          placeholder="지역 이름으로 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className={styles.groupRow}>
          <button
            type="button"
            className={`${styles.groupChip} ${groupFilter === "all" ? styles.groupChipSelected : ""}`}
            onClick={() => setGroupFilter("all")}
          >
            전체
          </button>
          {REGION_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`${styles.groupChip} ${groupFilter === g.id ? styles.groupChipSelected : ""}`}
              onClick={() => setGroupFilter(g.id)}
            >
              <span className={styles.dot} style={{ background: g.color }} />
              {g.name}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.list}>
        {!regions ? (
          <div className={styles.emptyState}>지역 데이터를 불러오는 중...</div>
        ) : filtered.length === 0 ? (
          <div className={styles.emptyState}>조건에 맞는 지역이 없어요</div>
        ) : (
          filtered.map((r) => (
            <div key={r.id} className={`${styles.row} ${!r.active ? styles.rowInactive : ""}`}>
              <span className={styles.dot} style={{ background: REGION_GROUP_MAP[r.regionGroup].color }} />
              <div className={styles.rowInfo}>
                <span className={styles.rowName}>{r.name}</span>
                <span className={styles.rowMeta}>{r.sido || REGION_GROUP_MAP[r.regionGroup].name}</span>
              </div>
              <button
                type="button"
                className={`${styles.switch} ${r.active ? styles.switchOn : ""}`}
                role="switch"
                aria-checked={r.active}
                aria-label={`${r.name} ${r.active ? "비활성화" : "활성화"}`}
                disabled={togglingIds.has(r.id)}
                onClick={() => toggleActive(r)}
              >
                <span className={styles.switchKnob} />
              </button>
            </div>
          ))
        )}
      </div>
    </main>
  );
}
