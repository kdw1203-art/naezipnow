"use client";
/* [1229 · A2] 단지 머리 배지 한 줄 — 이 단지가 오늘의 실거래 신고가 · 거래 많은 표에 들 때만(누르면 /today 그 탭).
   단지 화면(7일 ISR) 밖에서 받는다(/api/deal-signals · CDN 1시간). 없으면 아무것도 그리지 않는다(자리도 잡지 않는다). */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import type { ComplexDealSignal } from "@/lib/market/deal-cards-view";

export function ComplexDealBadges({ complexId }: { complexId: string }) {
  const [signals, setSignals] = useState<ComplexDealSignal[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/deal-signals?id=${encodeURIComponent(complexId)}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { signals?: ComplexDealSignal[] } | null) => {
        if (Array.isArray(j?.signals)) setSignals(j.signals.slice(0, 2));
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [complexId]);
  if (signals.length === 0) return null;
  return (
    <p className="m-0 mt-1.5 flex flex-wrap gap-1.5">
      {signals.map((d) => (
        <Link
          key={d.kind}
          href={d.href}
          prefetch={false}
          className={`press rounded-lg px-2 py-0.5 t-caption font-bold tabular-nums no-underline ${d.kind === "new_high" ? "bg-up-soft text-up" : "bg-divider text-text-1"}`}
        >
          {d.label}
        </Link>
      ))}
    </p>
  );
}
