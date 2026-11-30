/**
 * [1229 · A3·A4] GET /api/region-deals?r=<시군구 region_name> — 그 지역 신고가 · 최근 실거래 카드 재료(최대 8행).
 * 지역 실거래(/tx/[region]) · 단지 화면은 7일 ISR 이라 1시간짜리 재료를 화면 렌더에서 읽지 않는다(check:isr-ttl) — 사람이 볼 때 받는다.
 * 지금 보는 단지 빼기 · 몇 장 고르기는 부르는 쪽(pickRegionCards) — 이 응답은 지역마다 한 벌이라 CDN 이 그대로 나눠 쓴다.
 */
import { NextResponse } from "next/server";
import { loadRegionDealCards } from "@/lib/market/deal-cards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const r = (new URL(request.url).searchParams.get("r") ?? "").trim();
  if (!r || r.length > 40) return NextResponse.json({ rows: [] }, { headers: { "Cache-Control": "public, s-maxage=86400" } });
  const { rows, failed } = await loadRegionDealCards(r);
  return NextResponse.json(
    { rows },
    { headers: { "Cache-Control": failed ? "no-store" : "public, s-maxage=3600, stale-while-revalidate=21600" } },
  );
}
