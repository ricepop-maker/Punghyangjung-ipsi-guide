"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { MAP_VIEWBOX, REGION_LABEL_POINTS, REGION_MAP_PATHS } from "@/lib/region-map-paths.generated";
import { REGION_GROUPS, REGION_GROUP_MAP, type Region } from "@/lib/regions";
import { addVisitedTrip, markTripVisited, softDeleteTrip, type TripEntry } from "@/lib/trips";
import { useActiveRegions } from "@/lib/use-active-regions";
import { useTrips } from "@/lib/use-trips";
import styles from "./page.module.css";

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#26301e" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8a9576" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </svg>
  );
}

// 지도 라벨은 좁은 공간에 넣어야 해서 "OO시/군/구/특별시/광역시" 접미사를 떼고 짧게 표시합니다.
function shortRegionName(name: string): string {
  return name.replace(/(특별자치시|특별자치도|특별시|광역시|시|군|구)$/, "");
}

function formatDate(ts: TripEntry["visitedAt"] | TripEntry["confirmedAt"]): string {
  if (!ts) return "";
  const d = ts.toDate();
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function latestByVisitedAt(trips: TripEntry[]): TripEntry {
  return trips.reduce((latest, t) => ((t.visitedAt?.toMillis() ?? 0) > (latest.visitedAt?.toMillis() ?? 0) ? t : latest));
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

type Point = { x: number; y: number };

export default function MapPage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const trips = useTrips(user);
  const { regions } = useActiveRegions();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ mode: "pan" | "pinch" | null; startPan: Point; startPoint: Point; startDist: number; startZoom: number }>({
    mode: null,
    startPan: { x: 0, y: 0 },
    startPoint: { x: 0, y: 0 },
    startDist: 0,
    startZoom: 1,
  });
  const draggedRef = useRef(false);

  function clampPan(next: Point, z: number): Point {
    const el = viewportRef.current;
    if (!el) return next;
    const rect = el.getBoundingClientRect();
    const maxX = Math.max(0, (rect.width * z - rect.width) / 2);
    const maxY = Math.max(0, (rect.height * z - rect.height) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { mode: "pan", startPan: pan, startPoint: { x: e.clientX, y: e.clientY }, startDist: 0, startZoom: zoom };
    } else if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gesture.current = { mode: "pinch", startPan: pan, startPoint: { x: 0, y: 0 }, startDist: dist, startZoom: zoom };
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g.mode === "pan" && pointers.current.size === 1) {
      const dx = e.clientX - g.startPoint.x;
      const dy = e.clientY - g.startPoint.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) draggedRef.current = true;
      if (zoom > 1) setPan(clampPan({ x: g.startPan.x + dx, y: g.startPan.y + dy }, zoom));
    } else if (g.mode === "pinch" && pointers.current.size === 2) {
      draggedRef.current = true;
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const nextZoom = clampZoom(g.startZoom * (dist / (g.startDist || 1)));
      setZoom(nextZoom);
      setPan((p) => clampPan(p, nextZoom));
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      gesture.current.mode = null;
    } else if (pointers.current.size === 1) {
      const [[, p]] = pointers.current;
      gesture.current = { mode: "pan", startPan: pan, startPoint: p, startDist: 0, startZoom: zoom };
    }
  }

  function zoomBy(factor: number) {
    setZoom((z) => {
      const nz = clampZoom(z * factor);
      setPan((p) => clampPan(nz === 1 ? { x: 0, y: 0 } : p, nz));
      return nz;
    });
  }

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handleRegionTap(regionId: string) {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    handleRegionClick(regionId);
  }

  const upcoming = useMemo(() => trips.filter((t) => t.status === "confirmed"), [trips]);
  const visited = useMemo(() => trips.filter((t) => t.status === "visited"), [trips]);
  const pendingDeleteTrip = trips.find((t) => t.id === pendingDeleteId) ?? null;

  const tripsByRegion = useMemo(() => {
    const map = new Map<string, TripEntry[]>();
    for (const t of trips) {
      if (!map.has(t.regionId)) map.set(t.regionId, []);
      map.get(t.regionId)?.push(t);
    }
    return map;
  }, [trips]);

  const regionById = useMemo(() => {
    const map = new Map<string, Region>();
    regions?.forEach((r) => map.set(r.id, r));
    return map;
  }, [regions]);

  async function handleMarkVisited(trip: TripEntry) {
    if (!user || busyKey) return;
    setBusyKey(trip.id);
    setError(null);
    try {
      await markTripVisited(user.uid, trip.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "처리에 실패했어요. 다시 시도해주세요.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddVisit(region: Region) {
    if (!user || busyKey) return;
    setBusyKey(region.id);
    setError(null);
    try {
      await addVisitedTrip(user.uid, region);
    } catch (err) {
      setError(err instanceof Error ? err.message : "추가에 실패했어요. 다시 시도해주세요.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirmDelete() {
    if (!user || !pendingDeleteId) return;
    const id = pendingDeleteId;
    setBusyKey(id);
    setPendingDeleteId(null);
    setError(null);
    try {
      await softDeleteTrip(user.uid, id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제에 실패했어요. 다시 시도해주세요.");
    } finally {
      setBusyKey(null);
    }
  }

  function handleRegionClick(regionId: string) {
    if (!user || busyKey) return;
    const regionTrips = tripsByRegion.get(regionId) ?? [];
    const visitedTrips = regionTrips.filter((t) => t.status === "visited");
    if (visitedTrips.length > 0) {
      setPendingDeleteId(latestByVisitedAt(visitedTrips).id);
      return;
    }
    const upcomingTrips = regionTrips.filter((t) => t.status === "confirmed");
    if (upcomingTrips.length > 0) {
      void handleMarkVisited(upcomingTrips[0]);
      return;
    }
    const region = regionById.get(regionId);
    if (region) void handleAddVisit(region);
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
            다녀온 곳 기록은 로그인해야
            <br />
            볼 수 있어요.
          </p>
          <button className={styles.primaryButton} onClick={() => void signInWithGoogle()}>
            Google로 로그인
          </button>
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
        <span className={styles.title}>다녀온 곳</span>
        <span className={styles.countBadge}>{visited.length}곳</span>
      </div>

      {error && <div className={styles.errorBanner}>{error}</div>}

      <div className={styles.body}>
        <div className={styles.mapCard}>
          <div
            className={styles.mapViewport}
            ref={viewportRef}
            style={{ aspectRatio: `${MAP_VIEWBOX.width} / ${MAP_VIEWBOX.height}` }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <svg
              viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
              className={styles.mapSvg}
              role="img"
              aria-label="다녀온 곳 지도"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              {Object.entries(REGION_MAP_PATHS).map(([regionId, d]) => {
                const regionTrips = tripsByRegion.get(regionId) ?? [];
                const region = regionById.get(regionId);
                const groupColor = region ? REGION_GROUP_MAP[region.regionGroup].color : (regionTrips[0]?.regionGroupColor ?? "#8a9576");
                const isVisited = regionTrips.some((t) => t.status === "visited");
                const isUpcoming = !isVisited && regionTrips.some((t) => t.status === "confirmed");
                return (
                  <path
                    key={regionId}
                    d={d}
                    className={styles.regionPath}
                    fill={isVisited || isUpcoming ? groupColor : "var(--surface-2)"}
                    fillOpacity={isUpcoming ? 0.45 : 1}
                    onClick={() => handleRegionTap(regionId)}
                  >
                    <title>{region?.name ?? regionId}</title>
                  </path>
                );
              })}
              {Object.entries(REGION_LABEL_POINTS).map(([regionId, [x, y]]) => {
                const region = regionById.get(regionId);
                if (!region) return null;
                return (
                  <text key={regionId} x={x} y={y} className={styles.regionLabel}>
                    {shortRegionName(region.name)}
                  </text>
                );
              })}
            </svg>

            <div className={styles.zoomControls}>
              <button type="button" className={styles.zoomButton} aria-label="확대" onClick={() => zoomBy(1.5)}>
                +
              </button>
              <button type="button" className={styles.zoomButton} aria-label="축소" onClick={() => zoomBy(1 / 1.5)}>
                −
              </button>
              {zoom > 1 && (
                <button type="button" className={styles.zoomResetButton} aria-label="원래 크기로" onClick={resetZoom}>
                  ⟲
                </button>
              )}
            </div>
          </div>
          <p className={styles.mapCaption}>+/− 로 확대·축소, 손가락(핀치)으로도 확대돼요 · 지역을 탭해서 다녀온 곳으로 표시하거나 지워보세요</p>
        </div>

        <div className={styles.legendRow}>
          {REGION_GROUPS.map((g) => (
            <span key={g.id} className={styles.legendChip}>
              <span className={styles.dot} style={{ background: g.color }} />
              {g.name}
            </span>
          ))}
        </div>

        {trips.length === 0 ? (
          <div className={styles.emptyState}>
            아직 다녀온 곳이 없어요.
            <br />
            지도를 탭하거나, 여행을 확정하고 다녀오면 여기에 쌓여요.
          </div>
        ) : (
          <>
            {upcoming.length > 0 && (
              <div className={styles.section}>
                <div className={styles.sectionTitle}>다녀올 곳 · {upcoming.length}</div>
                <div className={styles.list}>
                  {upcoming.map((trip) => (
                    <div key={trip.id} className={styles.row}>
                      <span className={styles.dot} style={{ background: trip.regionGroupColor }} />
                      <div className={styles.rowInfo}>
                        <span className={styles.rowName}>{trip.regionName}</span>
                        <span className={styles.rowMeta}>예정 · {formatDate(trip.confirmedAt)} 확정</span>
                      </div>
                      <button
                        type="button"
                        className={styles.visitButton}
                        disabled={busyKey === trip.id}
                        onClick={() => handleMarkVisited(trip)}
                      >
                        다녀왔어요
                      </button>
                      <button
                        type="button"
                        className={styles.deleteButton}
                        aria-label={`${trip.regionName} 기록 삭제`}
                        onClick={() => setPendingDeleteId(trip.id)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.section}>
              <div className={styles.sectionTitle}>다녀온 곳 · {visited.length}</div>
              {visited.length === 0 ? (
                <div className={styles.emptyState}>아직 &ldquo;다녀왔어요&rdquo;를 누른 곳이 없어요.</div>
              ) : (
                <div className={styles.list}>
                  {visited.map((trip) => (
                    <div key={trip.id} className={styles.row}>
                      <span className={styles.dot} style={{ background: trip.regionGroupColor }} />
                      <div className={styles.rowInfo}>
                        <span className={styles.rowName}>{trip.regionName}</span>
                        <span className={styles.rowMeta}>{formatDate(trip.visitedAt)} 다녀옴</span>
                      </div>
                      <button
                        type="button"
                        className={styles.deleteButton}
                        aria-label={`${trip.regionName} 기록 삭제`}
                        onClick={() => setPendingDeleteId(trip.id)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {pendingDeleteTrip && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalScrim} onClick={() => setPendingDeleteId(null)} />
          <div className={styles.modalCard}>
            <p className={styles.modalTitle}>{pendingDeleteTrip.regionName} 기록을 삭제할까요?</p>
            <p className={styles.modalSubtext}>정말 삭제할까요? 삭제한 기록은 목록에서 사라져요.</p>
            <div className={styles.modalActions}>
              <button type="button" className={styles.modalCancelButton} onClick={() => setPendingDeleteId(null)}>
                취소
              </button>
              <button type="button" className={styles.modalDeleteButton} onClick={() => void handleConfirmDelete()}>
                삭제할게요
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
