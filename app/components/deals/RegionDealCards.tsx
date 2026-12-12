"use client";
/* [1229 · A3·A4] 그 지역 신고가 · 최근 실거래 카드 한 줄(최대 4장 · 오늘의 실거래와 같은 카드) — 지역 실거래(/tx) 머리 · 단지 화면 아래.
   7일 ISR 화면 밖에서 받는다(/api/region-deals · CDN 1시간).
   [1256 · B] 받는 동안은 같은 높이의 빈 줄로 자리를 잡는다(RegionDealCardsShell — 늦게 끼어들며 아래 칸을 밀던 CLS).
   받아 보니 카드가 없거나 받기에 실패하면 그때 칸을 접는다. */
import { useEffect, useState } from "react";
import { DealRowList } from "./DealRows";
import { DealRowListSkeleton, RegionDealCardsShell } from "./RegionDealCardsShell";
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
  /* null = 받는 중(자리 잡기) · [] = 없음(접기) */
  const [cards, setCards] = useState<DealCardView[] | null>(null);
  useEffect(() => {
    if (!region) return;
    const ac = new AbortController();
    fetch(`/api/region-deals?r=${encodeURIComponent(region)}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { rows?: DealCardRow[] } | null) => {
        const now = new Date();
        setCards(Array.isArray(j?.rows) ? pickRegionCards(j.rows, 4, exclude).map((r) => toDealCardView(r, now)) : []);
      })
      .catch(() => {
        // 떠나며 끊은 요청(abort)은 접지 않는다 — 새 요청이 곧 답한다
        if (!ac.signal.aborted) setCards([]);
      });
    return () => ac.abort();
  }, [region, exclude]);
  if (!region || (cards && cards.length === 0)) return null;
  return (
    <RegionDealCardsShell title={title} className={className} busy={cards == null}>
      {/* [1249 · 디자인 5] 2×2 큰 카드(폰 460px) → 줄 목록 넷(약 230px) — 오늘의 실거래와 같은 줄 */}
      {cards ? <DealRowList cards={cards} /> : <DealRowListSkeleton />}
    </RegionDealCardsShell>
  );
}
