/**
 * [1219 · AI 분석에도] 노트 기록 점수 · 축 레이더 재료 — 순수 함수(서버 · 클라이언트 · node:test 공용).
 *
 * 노트 상세(app/notes/[id]/(index)/page.tsx toView)와 같은 규칙:
 *  - 축 점수 1~5, 0 = 미입력. 입력된 축만 평균(lib/inspection/store-db inspectionAverageScore 와 같다)
 *  - 기록 점수 = 평균 × 20 반올림(0~100) · 축이 하나도 없으면 null
 *  - 레이더 = 축마다 ×20 · 미입력은 null(꼭짓점을 찍지 않는다 — ScoreRadar 규칙)
 * store-db 는 서버 의존(supabase)이 있어 클라이언트가 못 부른다 — 계산만 여기 둔다.
 */
import type { RadarItem } from "@/app/components/viz/ScoreRadar";

export type NoteAxisScores = {
  location?: number;
  school?: number;
  transport?: number;
  facility?: number;
  future?: number;
};

export const NOTE_AXES = [
  ["location", "입지"],
  ["school", "학군"],
  ["transport", "교통"],
  ["facility", "시설"],
  ["future", "미래가치"],
] as const;

export type NoteScoreView = {
  /** 0~100, 축이 하나도 없으면 null */
  total: number | null;
  /** 입력된 축 수 */
  scoredAxes: number;
  radar: RadarItem[];
  strongest: { label: string; score: number } | null;
  weakest: { label: string; score: number } | null;
};

function axis(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
}

export function noteScoreView(scores: NoteAxisScores | null | undefined): NoteScoreView {
  const s = scores ?? {};
  const entries = NOTE_AXES.map(([key, label]) => ({ key, label, v: axis(s[key]) }));
  const scored = entries.filter((e) => e.v > 0);
  const avg = scored.length ? scored.reduce((a, e) => a + e.v, 0) / scored.length : 0;
  const sorted = [...scored].sort((a, b) => b.v - a.v);
  return {
    total: scored.length ? Math.round(avg * 20) : null,
    scoredAxes: scored.length,
    radar: entries.map((e) => ({ key: e.key, label: e.label, score: e.v > 0 ? Math.round(e.v * 20) : null })),
    strongest: sorted.length ? { label: sorted[0].label, score: sorted[0].v } : null,
    weakest: sorted.length > 1 ? { label: sorted[sorted.length - 1].label, score: sorted[sorted.length - 1].v } : null,
  };
}
