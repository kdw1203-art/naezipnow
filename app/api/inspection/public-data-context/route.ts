import { NextResponse } from "next/server";
import {
  getInspectionPublicContext,
  parseDistrict,
  type InspectionIntent,
} from "@/lib/inspection/public-data-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/* [1253 · 4] 함수 상한 30초(루트 레이아웃 120초를 이 화면만 낮춘다) — DB 장애 때 렌더 하나가 120초씩 붙들던 것을
   30초에 끊는다. ISR 은 직전 판이 계속 나가고, 조회 예산(lib/supabase/read-budget · 장애 차단기)이 그 안에서 먼저 포기한다. */
export const maxDuration = 30;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const district = parseDistrict(
    searchParams.get("district") ?? searchParams.get("region") ?? "",
  );
  if (!district) {
    return NextResponse.json({ error: "district or region required" }, { status: 400 });
  }
  const aptName = searchParams.get("aptName")?.trim() || undefined;
  const intentRaw = searchParams.get("intent");
  const intent = (["실거주", "투자", "전월세", "정비사업"].includes(intentRaw ?? "")
    ? intentRaw
    : "실거주") as InspectionIntent;

  const ctx = await getInspectionPublicContext({ district, aptName, intent });
  return NextResponse.json(ctx);
}
