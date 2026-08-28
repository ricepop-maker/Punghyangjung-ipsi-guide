"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ResultOverlay } from "@/components/ResultOverlay";
import { RouletteWheel } from "@/components/RouletteWheel";
import { isAdminUser } from "@/lib/admin";
import { useAuth } from "@/lib/auth-context";
import { isDefaultFilter, useFilter, type FilterState } from "@/lib/filter-context";
import { distanceKm, matchesDistanceBand } from "@/lib/geo";
import { REGION_GROUPS, REGION_GROUP_MAP, type Region } from "@/lib/regions";
import { useActiveRegions } from "@/lib/use-active-regions";
import { useSpinHistory } from "@/lib/use-spin-history";
import { useTrips } from "@/lib/use-trips";
import { computeSpinRotation } from "@/lib/wheel-geometry";
import styles from "./page.module.css";

const DISTANCE_BAND_LABEL = { all: "거리 제한 없음", near: "가까운 거리", mid: "중간 거리", far: "먼 거리" } as const;

function describeFilter(filter: FilterState): string {
  if (isDefaultFilter(filter)) return "전국 전체 · 거리 제한 없음";
  const groupsLabel =
    filter.selectedGroups.length === REGION_GROUPS.length
      ? "전국 전체"
      : filter.selectedGroups.map((id) => REGION_GROUP_MAP[id].name).join(",");
  const parts = [groupsLabel, DISTANCE_BAND_LABEL[filter.distanceBand]];
  if (filter.excludedRegionIds.length > 0) parts.push(`제외 ${filter.excludedRegionIds.length}곳`);
  if (filter.excludeVisited) parts.push("다녀온 곳 제외");
  return parts.join(" · ");
}

function CompassMark() {
  return (
    <svg width="22" height="22" viewBox="-13 -13 26 26" aria-hidden>
      <path d="M0,-11 L3.6,0 L0,11 L-3.6,0 Z" fill="#5cae34" />
      <path d="M-11,0 L0,3.6 L11,0 L0,-3.6 Z" fill="#c99a3c" />
      <circle r="2.2" fill="#26301e" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#5b6a4d" strokeWidth={2} strokeLinecap="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5b6a4d" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function SpinIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fbfdf5" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-3-6.7" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

function MapPinIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5b6a4d" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function GroupIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5b6a4d" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export default function Home() {
  const { user, loading, signInWithGoogle, signOut } = useAuth();
  const { regions, error: regionsError } = useActiveRegions();
  const { filter } = useFilter();
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [resultRegion, setResultRegion] = useState<Region | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const { history, recordSpin } = useSpinHistory(user);
  const trips = useTrips(user);

  const visitedRegionIds = useMemo(
    () => new Set(trips.filter((t) => t.status === "visited").map((t) => t.regionId)),
    [trips]
  );

  const filteredRegions = useMemo(() => {
    if (!regions) return null;
    return regions.filter((r) => {
      if (!filter.selectedGroups.includes(r.regionGroup)) return false;
      if (filter.excludedRegionIds.includes(r.id)) return false;
      if (filter.excludeVisited && visitedRegionIds.has(r.id)) return false;
      if (filter.distanceBand !== "all" && filter.origin) {
        const km = distanceKm(filter.origin, r);
        if (!matchesDistanceBand(km, filter.distanceBand)) return false;
      }
      return true;
    });
  }, [regions, filter, visitedRegionIds]);

  function handleSpin() {
    if (spinning || !filteredRegions || filteredRegions.length === 0) return;
    const targetIndex = Math.floor(Math.random() * filteredRegions.length);
    const nextRotation = computeSpinRotation(rotation, targetIndex, filteredRegions.length);
    setPendingIndex(targetIndex);
    setResultRegion(null);
    setSpinning(true);
    setRotation(nextRotation);
  }

  function handleSpinEnd() {
    if (!spinning || pendingIndex === null || !filteredRegions) return;
    const region = filteredRegions[pendingIndex];
    setSpinning(false);
    setResultRegion(region);
    recordSpin(region);
    setPendingIndex(null);
  }

  function handleDismissResult() {
    setResultRegion(null);
  }

  function handleRespinFromResult() {
    setResultRegion(null);
    handleSpin();
  }

  function handleAvatarClick() {
    if (loading) return;
    if (user) {
      void signOut();
    } else {
      void signInWithGoogle();
    }
  }

  return (
    <main className={styles.shell}>
      <div className={styles.topbar}>
        <div className={styles.logo}>
          <CompassMark />
          <span className={styles.logoText}>풍향중 입시가이드</span>
        </div>
        <div className={styles.topbarActions}>
          {user && (
            <Link href="/group" className={styles.iconButton} aria-label="그룹">
              <GroupIcon />
            </Link>
          )}
          {user && (
            <Link href="/map" className={styles.iconButton} aria-label="다녀온 곳">
              <MapPinIcon />
            </Link>
          )}
          {isAdminUser(user) && (
            <Link href="/admin" className={styles.iconButton} aria-label="관리자">
              <GearIcon />
            </Link>
          )}
          <button className={styles.iconButton} onClick={handleAvatarClick} aria-label={user ? "로그아웃" : "로그인"}>
            {user?.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.avatarImg} src={user.photoURL} alt="" />
            ) : (
              <PersonIcon />
            )}
          </button>
        </div>
      </div>

      {!loading && !user && (
        <div className={styles.guestBanner} onClick={handleAvatarClick}>
          게스트 모드 · 로그인하면 기록이 계속 저장돼요
        </div>
      )}

      <div className={styles.hero}>
        <h1 className={styles.heading}>오늘은 어디로 떠나볼까요?</h1>
        <p className={styles.subtext}>룰렛을 돌리면 전국 시·군·구 중 한 곳이 무작위로 당첨돼요</p>
      </div>

      <Link href="/filter" prefetch={false} className={styles.filterChip}>
        <div style={{ flex: 1 }}>
          <div className={styles.filterChipLabel}>조건 설정</div>
          <div className={styles.filterChipMeta}>{describeFilter(filter)}</div>
        </div>
      </Link>

      <div className={styles.wheelArea}>
        {regionsError ? (
          <p className={styles.subtext}>{regionsError}</p>
        ) : !regions ? (
          <p className={styles.subtext}>지역 데이터를 불러오는 중...</p>
        ) : filteredRegions && filteredRegions.length === 0 ? (
          <p className={styles.subtext}>
            조건에 맞는 지역이 없어요.
            <br />
            <Link href="/filter" prefetch={false}>
              조건을 다시 설정해주세요
            </Link>
          </p>
        ) : (
          filteredRegions && (
            <RouletteWheel regions={filteredRegions} rotation={rotation} spinning={spinning} onTransitionEnd={handleSpinEnd} />
          )
        )}
      </div>

      <div className={styles.spinSection}>
        <button className={styles.spinButton} onClick={handleSpin} disabled={spinning || !filteredRegions || filteredRegions.length === 0}>
          <SpinIcon />
          {spinning ? "돌아가는 중..." : "돌리기"}
        </button>
      </div>

      <div className={styles.history}>
        <div className={styles.historyTitle}>최근 당첨 지역</div>
        {history.length === 0 ? (
          <div className={styles.historyEmpty}>아직 돌린 기록이 없어요</div>
        ) : (
          <div className={styles.historyList}>
            {history.map((r) => (
              <span key={r.id} className={styles.historyChip}>
                <span className={styles.dot} style={{ background: r.regionGroupColor }} />
                {r.regionName}
              </span>
            ))}
          </div>
        )}
      </div>

      {resultRegion && (
        <ResultOverlay
          region={resultRegion}
          user={user}
          filter={filter}
          onSignIn={signInWithGoogle}
          onDismiss={handleDismissResult}
          onRespin={handleRespinFromResult}
        />
      )}
    </main>
  );
}
