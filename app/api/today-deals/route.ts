/**
 * [1253 · 21] GET /api/today-deals — 오늘의 실거래 전체 재료(세 판 × 세 지역 × 서울 구 묶음 · 약 400행).
 * /today 화면(ISR 1시간)은 첫 화면(서울 · 서울 전체 20줄 × 세 판)만 HTML 에 싣는다 — 다른 지역 · 구 묶음 칩을 고를 때
 * TodayTabs 가 여기서 한 번 받아 그린다. 원천(ops.home_deal_cards)은 6시간마다 바뀌고 앱 캐시도 1시간이라 CDN 도 1시간.
 * 행 그대로(DealCardRow) 보낸다 — 표기(toDealCardView)는 받는 쪽이 한다(/api/region-deals 와 같은 꼴).
 */
import { NextResponse } from "next/server";
import { loadDealCards } from "@/lib/market/deal-cards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const { rows, failed } = await loadDealCards();
  return NextResponse.json(
    { rows, failed },
    { headers: { "Cache-Control": failed ? "no-store" : "public, s-maxage=3600, stale-while-revalidate=21600" } },
  );
}
