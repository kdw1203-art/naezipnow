"use client";

import { useEffect, useState } from "react";
import { freshnessLabel, isStale } from "@/lib/newui/freshness-format";

/* [1253 · 20] "3시간 전 · 밀림" — 화면이 ISR(6시간)이 되면서 서버가 센 상대 시각이 캐시 나이만큼 늦을 수 있다.
   첫 그림은 서버가 그린 시각(builtAt) 그대로(하이드레이션 불일치 없음), 붙은 뒤에는 지금 시계로 다시 센다(같은 순수 함수).
   감싼 칸의 색은 서버 판정이다 — 캐시가 머무는 사이에 48시간을 넘겨 새로 밀린 경우에만 여기서 경고색을 더한다. */
export function FreshnessAge({ iso, builtAt }: { iso: string; builtAt: number }) {
  const [now, setNow] = useState(builtAt);
  useEffect(() => {
    /* 기기 시계가 서버보다 늦어도 거꾸로 가지 않게 */
    setNow(Math.max(Date.now(), builtAt));
  }, [builtAt]);
  const label = freshnessLabel(iso, now) ?? freshnessLabel(iso, builtAt);
  const stale = isStale(iso, now);
  const newlyStale = stale && !isStale(iso, builtAt);
  return (
    <span className={newlyStale ? "font-bold text-warning" : undefined}>
      {label}
      {stale ? " · 밀림" : ""}
    </span>
  );
}
