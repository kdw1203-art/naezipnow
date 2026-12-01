"use client";

/* [1234] 소유자 "로딩 화면을 지도 띄우거나 할 때 다양하게" — 기다리는 몇 초를 화면마다 다른 장면 + 한 줄 사용 팁으로.
   장면(CSS 만 · globals .lstage-*): 지도 = 격자 위로 핀이 떨어진다 · 단지 = 막대가 차례로 오른다 · 분석 = 레이더가 돈다 ·
   노트 = 펜이 줄을 긋는다 · 기본 = 처마 아래 온점(브랜드 궤도).
   팁은 실제로 있는 기능만(지도 층 · 필터 · 목록 보기 · 임시저장 …) — 2.8초마다 바뀌고, 시작 칸은 마운트 뒤 무작위(서버 HTML 은 첫 칸 · 하이드레이션 일치).
   "동작 줄이기"면 장면은 멈춘 채로 보이고 팁만 바뀐다(글자 교체는 움직임이 아니다). */
import { useEffect, useState } from "react";
import { OrbitLoader } from "./BrandLoader";

export type LoadingKind = "map" | "complex" | "analysis" | "notes" | "generic";

export const LOADING_TIPS: Record<LoadingKind, readonly string[]> = {
  map: [
    "핀을 누르면 단지 실거래 · 임장노트",
    "필터로 가격 · 평형 고르기",
    "지도 층에서 재개발 구역 켜기",
    "일반 · 위성 · 지형도 바꾸기",
    "목록 보기로 단지 한 줄씩",
  ],
  complex: [
    "같은 평형 ±1.5㎡ 거래끼리 비교",
    "신고가 · 직전 거래 대비 함께",
    "이웃 임장노트도 같은 화면에",
  ],
  analysis: [
    "국토교통부 실거래로 계산",
    "같은 단지 · 같은 평형끼리 비교",
    "지역 평균과 나란히 보기",
  ],
  notes: [
    "사진 · 메모만 있어도 노트 완성",
    "현장 퀵 기록은 한 화면",
    "쓰던 내용은 이 기기에 임시저장",
  ],
  generic: ["다녀온 집을 기록으로", "실거래 · 임장노트 · 동네 소식"],
};

export const LOADING_TIP_MS = 2800;

const TITLE: Record<LoadingKind, string> = {
  map: "지도 불러오는 중",
  complex: "단지 정보 불러오는 중",
  analysis: "분석 중",
  notes: "노트 불러오는 중",
  generic: "불러오는 중",
};

function Scene({ kind, tone }: { kind: LoadingKind; tone: "light" | "plain" | "dark" }) {
  if (kind === "generic") return <OrbitLoader light={tone !== "dark"} size={44} />;
  return (
    <span className={`lstage lstage--${kind}`} aria-hidden="true">
      {kind === "map" && (
        <>
          <i className="lstage-grid" />
          <i className="lstage-pin" />
          <i className="lstage-shadow" />
        </>
      )}
      {kind === "complex" && (
        <>
          <i className="lstage-bar" />
          <i className="lstage-bar" />
          <i className="lstage-bar" />
          <i className="lstage-bar" />
        </>
      )}
      {kind === "analysis" && <i className="lstage-sweep" />}
      {kind === "notes" && (
        <>
          <i className="lstage-line" />
          <i className="lstage-line" />
          <i className="lstage-line" />
        </>
      )}
    </span>
  );
}

export function LoadingStage({
  kind = "generic",
  tone = "light",
  title,
  className = "",
}: {
  kind?: LoadingKind;
  /** light = 밝은 면 위 카드 · plain = 이미 카드 안(면 · 그림자 없음) · dark = 남색 덮개 위(지도 SDK 로딩) */
  tone?: "light" | "plain" | "dark";
  /** 머리 한 줄 — 없으면 종류별 기본("지도 불러오는 중" …) */
  title?: string;
  className?: string;
}) {
  const tips = LOADING_TIPS[kind];
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(Math.floor(Math.random() * tips.length));
    if (tips.length < 2) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % tips.length), LOADING_TIP_MS);
    return () => window.clearInterval(t);
  }, [tips]);
  const head = title ?? TITLE[kind];
  return (
    <div role="status" aria-label={head} className={`lstage-wrap lstage-wrap--${tone} ${className}`}>
      <Scene kind={kind} tone={tone} />
      <span className="lstage-title t-body font-bold">{head}</span>
      {/* 바뀌는 팁은 읽어 주지 않는다(머리 한 줄만) — 2.8초마다 낭독되면 시끄럽다 */}
      <span key={i} className="lstage-tip t-sub" aria-hidden="true">
        {tips[i]}
      </span>
    </div>
  );
}
