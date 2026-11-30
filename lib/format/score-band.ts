/**
 * [1219 · 2] 점수 배지 색 구간 — 80 이상 좋음(성공 톤) · 60 이상 보통(중립) · 60 미만 낮음(주의 톤).
 * 순수 함수. 배지 모양은 app/components/ScoreBadge.tsx 가 그린다(토큰 클래스만).
 * (노트 표 막대의 75/50 구간은 lib/notes/score-band 가 따로 가진다 — 막대는 주색 농담이라 기준이 다르다.)
 */
export const SCORE_BAND_GOOD = 80;
export const SCORE_BAND_MID = 60;

export type ScoreBand = "good" | "mid" | "low";

export function scoreBand(score: number): ScoreBand {
  if (!Number.isFinite(score)) return "mid";
  if (score >= SCORE_BAND_GOOD) return "good";
  if (score >= SCORE_BAND_MID) return "mid";
  return "low";
}

/** 배지 면·글자 토큰 클래스 */
export const SCORE_BAND_CLASS: Record<ScoreBand, string> = {
  good: "bg-success-soft text-success",
  mid: "bg-bg text-text-2",
  low: "bg-warning-soft text-warning",
};

export function scoreBandClass(score: number): string {
  return SCORE_BAND_CLASS[scoreBand(score)];
}

/** [1229 · 테마] 소유자 "테마 정리정돈" — 썸네일 위 점수 칩은 구간 색(초록 · 노랑 · 주황)이 커버 그림과 겹쳐 어지러웠다.
    썸네일 위는 한 꼴(흰 면 · 잉크 글자). 구간 색은 목록 · 상세의 ScoreBadge 가 그대로 쓴다 */
export const THUMB_SCORE_CLASS = "bg-surface text-ink ring-1 ring-line";
