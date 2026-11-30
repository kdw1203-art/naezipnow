import { scoreBand, SCORE_BAND_CLASS } from "@/lib/format/score-band";

/* [1219 · 2] 점수 배지 한 모양 — 색은 점수 구간(80↑ 성공 · 60↑ 중립 · 60↓ 주의, lib/format/score-band).
 * 서버 컴포넌트(훅 없음 · JS 0). 토큰 클래스만 — 다크 모드는 토큰이 받는다.
 *   <ScoreBadge score={82} />            82점
 *   <ScoreBadge score={null} />          (아무것도 그리지 않음)
 */
export function ScoreBadge({
  score,
  suffix = "점",
  className = "",
}: {
  score: number | null | undefined;
  suffix?: string;
  className?: string;
}) {
  if (score == null || !Number.isFinite(score)) return null;
  const v = Math.round(score);
  const band = scoreBand(v);
  return (
    <span
      data-band={band}
      className={`score-badge t-num inline-flex shrink-0 items-center rounded-full chip-pad t-caption font-bold ${SCORE_BAND_CLASS[band]} ${className}`.trim()}
    >
      {v}
      {suffix}
    </span>
  );
}

export default ScoreBadge;
