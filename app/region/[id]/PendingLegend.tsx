/* [1213 · 문장 → 범례 하나] 신고 기한(계약 후 30일) 안인 달 — "…은 신고 기한 안이라 선에서 뺐어요" 문장 대신
   옅은 점 하나 + "신고 중" + 그 달 값(옅게). 선에서 빼는 규칙(region-overview.ts countsToTrend)은 그대로다. 서버 조각 · 상태 없음. */
export type PendingPoint = { label: string; value: string };

export function PendingLegend({ points, className = "" }: { points: readonly PendingPoint[]; className?: string }) {
  if (points.length === 0) return null;
  return (
    <p className={`m-0 flex flex-wrap items-center gap-x-2 t-caption text-text-3 ${className}`}>
      <span className="inline-flex items-center gap-1 font-bold">
        <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-primary opacity-40" />
        신고 중
      </span>
      {points.map((p) => (
        <span key={p.label} className="t-num opacity-60">
          {p.label} {p.value}
        </span>
      ))}
    </p>
  );
}

export default PendingLegend;
