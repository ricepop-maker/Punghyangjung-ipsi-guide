"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { DEFAULT_FILTER, type FilterState, type TripLength, useFilter } from "@/lib/filter-context";
import type { DistanceBand } from "@/lib/geo";
import { REGION_GROUPS, type RegionGroupId } from "@/lib/regions";
import type { SavedFilterEntry } from "@/lib/saved-filters";
import { useActiveRegions } from "@/lib/use-active-regions";
import { useSavedFilters } from "@/lib/use-saved-filters";
import { useTrips } from "@/lib/use-trips";
import styles from "./page.module.css";

const DISTANCE_OPTIONS: { id: DistanceBand; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "near", label: "가까운" },
  { id: "mid", label: "중간" },
  { id: "far", label: "먼 거리" },
];

const TRIP_OPTIONS: { id: TripLength; label: string }[] = [
  { id: "day", label: "당일치기" },
  { id: "1n2d", label: "1박 2일" },
  { id: "2n_plus", label: "2박 이상" },
];

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#26301e" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#9a8d7c" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#5cae34" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function SpinIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fbfdf5" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-3-6.7" />
      <path d="M21 3v5h-5" />
    </svg>
  );
}

export default function FilterPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { filter, setFilter } = useFilter();
  const { regions } = useActiveRegions();
  const { presets, savePreset, deletePreset } = useSavedFilters(user);
  const trips = useTrips(user);
  const visitedCount = useMemo(() => new Set(trips.filter((t) => t.status === "visited").map((t) => t.regionId)).size, [trips]);
  const [draft, setDraft] = useState<FilterState>(filter);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [manualPickerOpen, setManualPickerOpen] = useState(false);
  const [excludeQuery, setExcludeQuery] = useState("");
  const [presetSaveOpen, setPresetSaveOpen] = useState(false);
  const [presetLabel, setPresetLabel] = useState("");
  const [presetSaving, setPresetSaving] = useState(false);

  const regionById = useMemo(() => {
    const map = new Map<string, string>();
    regions?.forEach((r) => map.set(r.id, r.name));
    return map;
  }, [regions]);

  const excludeSuggestions = useMemo(() => {
    const q = excludeQuery.trim();
    if (!regions || q.length === 0) return [];
    return regions.filter((r) => r.name.includes(q) && !draft.excludedRegionIds.includes(r.id)).slice(0, 8);
  }, [regions, excludeQuery, draft.excludedRegionIds]);

  function toggleGroup(id: RegionGroupId) {
    setDraft((d) => {
      const isSelected = d.selectedGroups.includes(id);
      if (isSelected && d.selectedGroups.length === 1) return d; // 최소 1개는 남겨둠
      return {
        ...d,
        selectedGroups: isSelected ? d.selectedGroups.filter((g) => g !== id) : [...d.selectedGroups, id],
      };
    });
  }

  function requestGeolocation() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setLocationError("이 브라우저에서는 위치를 확인할 수 없어요. 출발지를 직접 선택해주세요.");
      setManualPickerOpen(true);
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setDraft((d) => ({
          ...d,
          origin: { lat: pos.coords.latitude, lng: pos.coords.longitude, label: "현재 위치" },
        }));
      },
      () => {
        setLocating(false);
        setLocationError("위치 확인에 실패했어요. 출발지를 직접 선택해주세요.");
        setManualPickerOpen(true);
      },
      { timeout: 8000 }
    );
  }

  function handleSelectBand(band: DistanceBand) {
    setDraft((d) => ({ ...d, distanceBand: band }));
    if (band !== "all" && !draft.origin && !locating) {
      requestGeolocation();
    }
  }

  function handleManualOriginSelect(regionId: string) {
    if (!regionId) return;
    const region = regions?.find((r) => r.id === regionId);
    if (!region) return;
    setDraft((d) => ({ ...d, origin: { lat: region.lat, lng: region.lng, label: region.name } }));
    setManualPickerOpen(false);
    setLocationError(null);
  }

  function addExclude(id: string) {
    setDraft((d) => ({ ...d, excludedRegionIds: [...d.excludedRegionIds, id] }));
    setExcludeQuery("");
  }

  function removeExclude(id: string) {
    setDraft((d) => ({ ...d, excludedRegionIds: d.excludedRegionIds.filter((x) => x !== id) }));
  }

  function applyPreset(preset: SavedFilterEntry) {
    setDraft((d) => ({
      ...d,
      selectedGroups: preset.selectedGroups,
      distanceBand: preset.distanceBand,
      excludedRegionIds: preset.excludedRegionIds,
      tripLength: preset.tripLength,
      excludeVisited: preset.excludeVisited,
    }));
    if (preset.distanceBand !== "all" && !draft.origin && !locating) {
      requestGeolocation();
    }
  }

  async function handleSavePreset() {
    const label = presetLabel.trim();
    if (!label || presetSaving) return;
    setPresetSaving(true);
    try {
      await savePreset(label, draft);
      setPresetLabel("");
      setPresetSaveOpen(false);
    } finally {
      setPresetSaving(false);
    }
  }

  function applyAndGo() {
    setFilter(draft);
    router.push("/");
  }

  function skipAndGo() {
    setFilter(DEFAULT_FILTER);
    router.push("/");
  }

  return (
    <main className={styles.shell}>
      <div className={styles.header}>
        <Link href="/" prefetch={false} className={styles.iconButton} aria-label="뒤로">
          <BackIcon />
        </Link>
        <div className={styles.title}>조건 설정</div>
        <button className={styles.resetButton} onClick={() => setDraft(DEFAULT_FILTER)}>
          초기화
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>저장된 조건</div>
            <div className={styles.sectionSubtitle}>
              {user ? "자주 쓰는 조건을 저장하고 바로 적용하세요" : "로그인하면 자주 쓰는 조건을 저장하고 관리할 수 있어요"}
            </div>
          </div>
          {user && (
            <>
              {presets.length > 0 && (
                <div className={styles.chipRow}>
                  {presets.map((preset) => (
                    <span key={preset.id} className={styles.presetChip}>
                      <button type="button" className={styles.presetChipLabel} onClick={() => applyPreset(preset)}>
                        {preset.label}
                      </button>
                      <button
                        type="button"
                        className={styles.presetDeleteButton}
                        aria-label={`${preset.label} 삭제`}
                        onClick={() => void deletePreset(preset.id)}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#5b6a4d" strokeWidth={2.6} strokeLinecap="round">
                          <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {presetSaveOpen ? (
                <div className={styles.presetSaveRow}>
                  <input
                    className={styles.presetInput}
                    placeholder="예: 주말 당일치기 · 수도권"
                    value={presetLabel}
                    onChange={(e) => setPresetLabel(e.target.value)}
                    autoFocus
                  />
                  <button type="button" className={styles.presetSaveButton} onClick={() => void handleSavePreset()} disabled={!presetLabel.trim() || presetSaving}>
                    저장
                  </button>
                  <button type="button" className={styles.presetCancelButton} onClick={() => setPresetSaveOpen(false)}>
                    취소
                  </button>
                </div>
              ) : (
                <button type="button" className={styles.presetAddButton} onClick={() => setPresetSaveOpen(true)}>
                  + 현재 조건 저장
                </button>
              )}
            </>
          )}
        </div>

        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>권역 선택</div>
            <div className={styles.sectionSubtitle}>여러 권역을 함께 선택할 수 있어요</div>
          </div>
          <div className={styles.groupGrid}>
            {REGION_GROUPS.map((g) => {
              const selected = draft.selectedGroups.includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`${styles.groupChip} ${selected ? styles.groupChipSelected : ""}`}
                  onClick={() => toggleGroup(g.id)}
                >
                  <span className={styles.groupDot} style={{ background: g.color }} />
                  <span className={styles.groupLabel}>{g.name}</span>
                  {selected && <ChevronIcon />}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>거리 필터</div>
            <div className={styles.sectionSubtitle}>출발지 기준으로 룰렛 대상을 좁혀요</div>
          </div>
          <div className={styles.segmentRow}>
            {DISTANCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`${styles.segment} ${draft.distanceBand === opt.id ? styles.segmentSelected : ""}`}
                onClick={() => handleSelectBand(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {draft.distanceBand !== "all" && (
            <>
              <div className={styles.originRow}>
                <LocationIcon />
                <div className={styles.originText}>
                  <div className={styles.originLabel}>{draft.origin ? draft.origin.label : locating ? "위치 확인 중..." : "출발지 미설정"}</div>
                  <div className={styles.originMeta}>
                    {draft.origin ? `${draft.origin.lat.toFixed(3)}, ${draft.origin.lng.toFixed(3)}` : "현재 위치 자동 감지 또는 직접 선택"}
                  </div>
                </div>
              </div>
              {locationError && <p className={styles.errorText}>{locationError}</p>}
              <button type="button" className={styles.linkButton} onClick={() => setManualPickerOpen((v) => !v)}>
                <span className={styles.linkButtonText}>출발지 직접 선택하기</span>
                <ChevronIcon />
              </button>
              {manualPickerOpen && (
                <select className={styles.manualSelect} defaultValue="" onChange={(e) => handleManualOriginSelect(e.target.value)}>
                  <option value="" disabled>
                    지역을 선택하세요
                  </option>
                  {regions?.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>제외 지역</div>
            <div className={styles.sectionSubtitle}>룰렛에서 빼고 싶은 지역을 선택하세요</div>
          </div>
          <div className={styles.chipRow}>
            {draft.excludedRegionIds.map((id) => (
              <span key={id} className={styles.excludeChip}>
                {regionById.get(id) ?? id}
                <button type="button" onClick={() => removeExclude(id)} aria-label="제외 해제">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#b3432f" strokeWidth={2.6} strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
          <div className={styles.addBox}>
            <input
              className={styles.addInput}
              placeholder="지역 이름으로 검색해서 추가"
              value={excludeQuery}
              onChange={(e) => setExcludeQuery(e.target.value)}
            />
            {excludeSuggestions.length > 0 && (
              <div className={styles.suggestList}>
                {excludeSuggestions.map((r) => (
                  <button key={r.id} type="button" className={styles.suggestItem} onClick={() => addExclude(r.id)}>
                    {r.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>다녀온 곳</div>
            <div className={styles.sectionSubtitle}>
              {user ? "이미 다녀온 지역은 룰렛에서 빼요" : "로그인하면 다녀온 곳을 룰렛에서 뺄 수 있어요"}
            </div>
          </div>
          <button
            type="button"
            className={`${styles.toggleRow} ${draft.excludeVisited ? styles.toggleRowOn : ""}`}
            role="switch"
            aria-checked={draft.excludeVisited}
            disabled={!user}
            onClick={() => setDraft((d) => ({ ...d, excludeVisited: !d.excludeVisited }))}
          >
            <span className={styles.toggleRowLabel}>다녀온 곳 제외{user && visitedCount > 0 ? ` · ${visitedCount}곳` : ""}</span>
            <span className={`${styles.switch} ${draft.excludeVisited ? styles.switchOn : ""}`}>
              <span className={styles.switchKnob} />
            </span>
          </button>
        </div>

        <div className={styles.section}>
          <div>
            <div className={styles.sectionTitle}>여행 성격</div>
            <div className={styles.sectionSubtitle}>AI 일정 추천에 활용돼요</div>
          </div>
          <div className={styles.tripGrid}>
            {TRIP_OPTIONS.map((opt) => {
              const selected = draft.tripLength === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`${styles.tripOption} ${selected ? styles.tripOptionSelected : ""}`}
                  onClick={() => setDraft((d) => ({ ...d, tripLength: opt.id }))}
                >
                  <span className={selected ? styles.tripOptionLabelSelected : styles.tripOptionLabel}>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={styles.footer}>
        <button className={styles.primaryButton} onClick={applyAndGo}>
          <SpinIcon />이 조건으로 룰렛 돌리기
        </button>
        <button className={styles.ghostButton} onClick={skipAndGo}>
          조건 없이 전체 돌리기
        </button>
      </div>
    </main>
  );
}
