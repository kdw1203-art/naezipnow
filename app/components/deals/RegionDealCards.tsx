"use client";
/* [1229 · A3·A4] 그 지역 신고가 · 최근 실거래 카드 한 줄(최대 4장 · 오늘의 실거래와 같은 카드) — 지역 실거래(/tx) 머리 · 단지 화면 아래.
   7일 ISR 화면 밖에서 받는다(/api/region-deals · CDN 1시간). 카드가 없으면 칸째 그리지 않는다(자리도 잡지 않는다). */
import { useEffect, useState } from "react";
import Link from "@/app/components/IntentLink";
import { DealRowList } from "./DealRows";
import { pickRegionCards, toDealCardView, type DealCardRow, type DealCardView } from "@/lib/market/deal-cards-view";

export function RegionDealCards({
  region,
  title,
  exclude,
  className = "",
}: {
  /** market_transactions.region_name 꼴("서울 강남구") */
  region: string;
  title: string;
  /** 지금 보는 단지 이름 — 카드에서 뺀다 */
  exclude?: string;
  className?: string;
}) {
  const [cards, setCards] = useState<DealCardView[]>([]);
  useEffect(() => {
    if (!region) return;
    const ac = new AbortController();
    fetch(`/api/region-deals?r=${encodeURIComponent(region)}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { rows?: DealCardRow[] } | null) => {
        if (!Array.isArray(j?.rows)) return;
        const now = new Date();
        setCards(pickRegionCards(j.rows, 4, exclude).map((r) => toDealCardView(r, now)));
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [region, exclude]);
  if (cards.length === 0) return null;
  return (
    <section className={`flex flex-col gap-2.5 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 t-section text-ink">{title}</h2>
        <Link href="/today" prefetch={false} className="shrink-0 t-sub font-bold text-text-2 no-underline">
          오늘의 실거래 ›
        </Link>
      </div>
      {/* [1249 · 디자인 5] 2×2 큰 카드(폰 460px) → 줄 목록 넷(약 230px) — 오늘의 실거래와 같은 줄 */}
      <DealRowList cards={cards} />
    </section>
  );
}
