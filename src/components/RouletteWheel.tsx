"use client";

import { useMemo } from "react";
import type { Region } from "@/lib/regions";
import { WHEEL_CX, WHEEL_CY, WHEEL_HUB, buildWheel } from "@/lib/wheel-geometry";
import styles from "./RouletteWheel.module.css";

type Props = {
  regions: Region[];
  rotation: number;
  spinning: boolean;
  onTransitionEnd?: () => void;
};

// 슬라이스가 너무 많아지면 라벨 글자가 겹쳐 오히려 안 보이므로, 이 개수를 넘으면
// 라벨 없이 색상 쐐기 + 테두리만 그립니다(결과는 스핀 후 별도 화면에서 보여줌).
// 70은 현재 휠 반지름(WHEEL_R=160)·폰트 크기(10) 기준으로 320px 폭 화면에서도
// 라벨이 안 겹치는 실측 상한선입니다 — 더 키우려면 휠 자체를 훨씬 크게 그려야 합니다.
const LABEL_VISIBLE_THRESHOLD = 70;

export function RouletteWheel({ regions, rotation, spinning, onTransitionEnd }: Props) {
  const { slices, pegs, groupBoundaries } = useMemo(() => buildWheel(regions), [regions]);
  const showLabels = regions.length <= LABEL_VISIBLE_THRESHOLD;
  // 슬라이스가 많아질수록 한 칸의 각도가 좁아지므로, 테두리 굵기가 고정이면
  // 칸이 좁을 때 색상이 흰 테두리에 거의 다 가려집니다. 개수에 맞춰 얇게 조정합니다.
  const wedgeStroke = regions.length > LABEL_VISIBLE_THRESHOLD ? 0.3 : 1.4;
  const showPegs = regions.length <= LABEL_VISIBLE_THRESHOLD;

  return (
    <svg viewBox="0 0 344 364" className={styles.svg} role="img" aria-label="지역 룰렛">
      <defs>
        <filter id="wheelShadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="6" stdDeviation="9" floodColor="#26301e" floodOpacity="0.2" />
        </filter>
      </defs>

      <g
        className={styles.disc}
        style={{
          transform: `rotate(${rotation}deg)`,
          transformOrigin: `${WHEEL_CX}px ${WHEEL_CY}px`,
          transitionDuration: spinning ? "4s" : "0s",
        }}
        onTransitionEnd={onTransitionEnd}
      >
        <g filter="url(#wheelShadow)">
          {slices.map((s) => (
            <path key={s.region.id} d={s.path} fill={s.color} stroke="#fffefa" strokeWidth={wedgeStroke} />
          ))}
        </g>

        {groupBoundaries.map((b, i) => (
          <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="#fffefa" strokeWidth={2.5} />
        ))}

        {showLabels &&
          slices.map((s) => (
            <text
              key={s.region.id}
              x={s.labelX}
              y={s.labelY}
              transform={s.labelTransform}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={10}
              fontWeight={700}
              fill="#fffefa"
              stroke="#26301e"
              strokeWidth={2.2}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {s.region.name}
            </text>
          ))}

        {showPegs &&
          pegs.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={3.2} fill="#fffefa" stroke="#c8b998" strokeWidth={1} />
          ))}

        <circle cx={WHEEL_CX} cy={WHEEL_CY} r={WHEEL_HUB} fill="#fffefa" stroke="#dae5c9" strokeWidth={2} />
        <g transform={`translate(${WHEEL_CX} ${WHEEL_CY - 18})`}>
          <path d="M0,-11 L3.6,0 L0,11 L-3.6,0 Z" fill="#5cae34" />
          <path d="M-11,0 L0,3.6 L11,0 L0,-3.6 Z" fill="#c99a3c" />
          <circle r={2.2} fill="#26301e" />
        </g>
        <text x={WHEEL_CX} y={WHEEL_CY + 9} textAnchor="middle" fontWeight={700} fontSize={12.5} fill="#26301e">
          풍향중
        </text>
        <text x={WHEEL_CX} y={WHEEL_CY + 22} textAnchor="middle" fontSize={6.5} letterSpacing={0.06} fill="#8a9576">
          IPSI GUIDE
        </text>
      </g>

      {/* 포인터 — 고정, 회전 그룹 밖 */}
      <rect x={WHEEL_CX - 4} y={8} width={8} height={14} rx={3} fill="#26301e" />
      <path
        d={`M${WHEEL_CX - 13},22 L${WHEEL_CX + 13},22 L${WHEEL_CX},39 Z`}
        fill="#5cae34"
        stroke="#fffefa"
        strokeWidth={1.6}
      />
    </svg>
  );
}
