/**
 * [1229 · A2] GET /api/deal-signals?id=<단지 순수 id> — 단지 머리 배지(신고가 · 거래 많은).
 * 단지 화면은 7일 ISR 이라 1시간짜리 오늘의 실거래 캐시를 화면 렌더에서 읽으면 화면 수명이 1시간으로 내려간다(check:isr-ttl).
 * 그래서 사람이 볼 때 받는 이 API 로 뺐다 — 재료는 같은 캐시 한 벌(lib/market/deal-cards · 1시간) · CDN 1시간.
 */
import { NextResponse } from "next/server";
import { complexDealSignals, loadDealCards } from "@/lib/market/deal-cards";
import { decodeComplexId } from "@/lib/complex/complex-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const key = id.length > 0 && id.length <= 400 ? decodeComplexId(id) : null;
  if (!key) return NextResponse.json({ signals: [] }, { headers: { "Cache-Control": "public, s-maxage=86400" } });
  const { rows, failed } = await loadDealCards();
  const signals = complexDealSignals(rows, key.region, key.name);
  return NextResponse.json(
    { signals },
    { headers: { "Cache-Control": failed ? "no-store" : "public, s-maxage=3600, stale-while-revalidate=21600" } },
  );
}
