"use client";

import type { User } from "firebase/auth";
import { useState } from "react";
import type { FilterState } from "@/lib/filter-context";
import { REGION_GROUP_MAP, type Region } from "@/lib/regions";
import { confirmTrip } from "@/lib/trips";
import styles from "./ResultOverlay.module.css";

type Stage = "result" | "login" | "confirming" | "confirmed" | "error" | "respin-confirm";

type Props = {
  region: Region;
  user: User | null;
  filter: FilterState;
  onSignIn: () => Promise<User>;
  onDismiss: () => void;
  onRespin: () => void;
};

function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#26301e" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#d95a2b" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.4 0 6.5 1.2 8.9 3.5l6.6-6.6C35.4 2.5 30 0 24 0 14.6 0 6.5 5.4 2.5 13.2l7.7 6C12.1 13 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.5 3-2.2 5.5-4.6 7.2l7.2 5.6c4.2-3.9 6.6-9.6 6.6-17.3z" />
      <path fill="#FBBC05" d="M10.2 19.2c-.5 1.4-.7 3-.7 4.8s.3 3.4.7 4.8l-7.7 6C.9 31.6 0 27.9 0 24s.9-7.6 2.5-10.8l7.7 6z" />
      <path fill="#34A853" d="M24 48c6 0 11.4-2 15.2-5.4l-7.2-5.6c-2 1.4-4.7 2.2-8 2.2-6.4 0-11.9-3.5-13.8-8.7l-7.7 6C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

export function ResultOverlay({ region, user, filter, onSignIn, onDismiss, onRespin }: Props) {
  const [stage, setStage] = useState<Stage>("result");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const group = REGION_GROUP_MAP[region.regionGroup];

  async function runConfirm(uid: string) {
    setStage("confirming");
    setErrorMessage(null);
    try {
      await confirmTrip(uid, region, filter);
      setStage("confirmed");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "여행 확정에 실패했어요. 다시 시도해주세요.");
      setStage("error");
    }
  }

  function handleConfirmClick() {
    if (user) {
      void runConfirm(user.uid);
    } else {
      setStage("login");
    }
  }

  async function handleGoogleClick() {
    try {
      const signedInUser = await onSignIn();
      await runConfirm(signedInUser.uid);
    } catch {
      // 팝업을 닫는 등 취소는 조용히 무시 — 시트에 남아 다시 시도할 수 있음
    }
  }

  function handleRespinConfirmed() {
    setStage("result");
    onRespin();
  }

  const isConfirmed = stage === "confirmed" || stage === "respin-confirm";

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true">
      <div className={styles.shell}>
        <div className={styles.header}>
          <button className={styles.iconButton} onClick={onDismiss} aria-label="뒤로">
            <BackIcon />
          </button>
          <span className={styles.headerTitle}>당첨 결과</span>
          <span className={styles.headerSpacer} />
        </div>

        <div className={styles.celebration}>
          <p className={styles.celebrationTitle}>{isConfirmed ? "여행이 확정됐어요!" : "축하해요!"}</p>
          <p className={styles.celebrationSubtext}>
            {isConfirmed ? "AI 일정 추천은 곧 추가될 예정이에요" : "이번 여행지가 정해졌어요"}
          </p>
        </div>

        <div className={styles.cardArea}>
          <div className={styles.card}>
            <div className={styles.cardBanner}>
              <PinIcon />
            </div>
            <div className={styles.cardBody}>
              <div className={styles.cardGroup}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: group.color, flex: "none", display: "inline-block" }} />
                <span className={styles.cardGroupLabel}>{group.name}</span>
              </div>
              <div className={styles.cardName}>{region.name}</div>
            </div>
          </div>
        </div>

        <div className={styles.actions}>
          {isConfirmed ? (
            <>
              <button className={styles.primaryButton} onClick={onDismiss}>
                홈으로 돌아가기
              </button>
              <button className={styles.secondaryButton} onClick={() => setStage("respin-confirm")}>
                다시 돌리기
              </button>
            </>
          ) : (
            <>
              {errorMessage && <p className={styles.errorText}>{errorMessage}</p>}
              <button className={styles.primaryButton} onClick={handleConfirmClick} disabled={stage === "confirming"}>
                {stage === "confirming" ? "확정하는 중..." : "여행 확정하기"}
              </button>
              <button className={styles.secondaryButton} onClick={onRespin} disabled={stage === "confirming"}>
                다시 돌리기
              </button>
              <p className={styles.actionHint}>확정하면 이동수단 · 추천 코스 · 맛집이 열려요</p>
            </>
          )}
        </div>

        {stage === "login" && (
          <>
            <div className={styles.scrim} onClick={() => setStage("result")} />
            <div className={styles.sheet}>
              <div className={styles.sheetHandle} />
              <div className={styles.sheetRegionChip}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: group.color, flex: "none" }} />
                <div className={styles.sheetRegionText}>
                  <span className={styles.sheetRegionLabel}>이번에 당첨된 곳</span>
                  <span className={styles.sheetRegionName}>{region.name}</span>
                </div>
              </div>
              <div>
                <h2 className={styles.sheetHeading}>
                  로그인하면 이 지역
                  <br />
                  일정을 바로 볼 수 있어요
                </h2>
                <p className={styles.sheetSubtext}>
                  구글 계정으로 30초면 가입 완료.
                  <br />
                  스핀 기록도 계속 저장돼요.
                </p>
              </div>
              <button className={styles.googleButton} onClick={handleGoogleClick}>
                <GoogleIcon />
                Google로 계속하기
              </button>
              <button className={styles.laterButton} onClick={() => setStage("result")}>
                나중에 할게요
              </button>
              <p className={styles.legalText}>
                계속 진행하면 이용약관 및 개인정보처리방침에
                <br />
                동의하게 됩니다
              </p>
            </div>
          </>
        )}

        {stage === "respin-confirm" && (
          <>
            <div className={styles.scrim} onClick={() => setStage("confirmed")} />
            <div className={styles.sheet}>
              <div className={styles.sheetHandle} />
              <div className={styles.sheetRegionChip}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: group.color, flex: "none" }} />
                <div className={styles.sheetRegionText}>
                  <span className={styles.sheetRegionLabel}>이미 확정한 여행</span>
                  <span className={styles.sheetRegionName}>{region.name}</span>
                </div>
              </div>
              <div>
                <h2 className={styles.sheetHeading}>
                  잠깐, {region.name}은
                  <br />
                  두고 가시게요?
                </h2>
                <p className={styles.sheetSubtext}>
                  다시 돌리면 새로운 곳이 당첨돼요. {region.name} 확정 기록은 스핀 기록에 그대로 남으니 걱정 마세요.
                </p>
              </div>
              <button className={styles.primaryButton} onClick={handleRespinConfirmed}>
                그래도 다시 돌릴래요
              </button>
              <button className={styles.laterButton} onClick={() => setStage("confirmed")}>
                아니요, {region.name} 갈래요
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
