/* [1219 · 9] 빈 화면 · 404 · 오류의 그림 한 가지 = 브랜드 심볼(처마 + 숨쉬는 온점). 404(NotFoundBody)에 있던 그림을 공용으로 올렸다.
 * 서버 컴포넌트(JS 0) · 색은 브랜드 토큰(--brand-symbol-ink · --brand-dot)이라 다크 모드에서 한지 획으로 바뀐다.
 * 온점 숨쉬기(.empty-dot-breathe)는 globals.css 가 prefers-reduced-motion 에서 멈춘다. */
export function EmptyMark({
  size = 64,
  breathe = true,
  className = "",
}: {
  /** 가로 px — 세로는 비율(120:110)로 */
  size?: number;
  /** 온점 숨쉬기 — 목록 안 작은 그림은 끈다 */
  breathe?: boolean;
  className?: string;
}) {
  return (
    <svg
      className={className || undefined}
      width={size}
      height={Math.round((size * 59) / 64)}
      viewBox="0 0 120 120"
      aria-hidden="true"
      data-empty-mark=""
    >
      <path d="M52 28 L68 28" fill="none" stroke="var(--brand-symbol-ink)" strokeWidth="7" strokeLinecap="round" />
      <path d="M14 46 C 38 64, 82 64, 106 46" fill="none" stroke="var(--brand-symbol-ink)" strokeWidth="7" strokeLinecap="round" />
      <circle
        className={breathe ? "empty-dot-breathe" : undefined}
        cx="60"
        cy="86"
        r="8.5"
        fill="var(--brand-dot)"
        style={{ transformOrigin: "60px 86px" }}
      />
    </svg>
  );
}

export default EmptyMark;
