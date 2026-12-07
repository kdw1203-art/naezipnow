import { NextResponse } from "next/server";
import { parseNationalParams } from "@/lib/redevelopment/national";
import { loadNationalList } from "@/lib/redevelopment/national-list";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** [1253 · 20] 전국 정비구역 목록의 검색 · 쪽 넘김 — /redev-list 화면(ISR · 기본 첫 쪽)이 마운트 뒤 여기서 받는다.
 *  공표 자료(주 1회 적재)라 CDN 에 1시간 두고, 만료 뒤 하루는 옛 응답을 주며 뒤에서 갱신한다.
 *  주소는 화면이 nationalHref 로 만든 정본 순서라 같은 조건은 같은 캐시 칸에 모인다.
 *  /api 는 미들웨어 매처 밖(같은 출처 GET 은 Origin 을 싣지 않는다)이라 쿠키가 붙지 않고 그대로 CDN 에 남는다. */
export async function GET(req: Request) {
  const p = parseNationalParams(Object.fromEntries(new URL(req.url).searchParams.entries()));
  const data = await loadNationalList(p);
  if (data.state === "error") {
    return NextResponse.json(data, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "X-Robots-Tag": "noindex",
    },
  });
}
