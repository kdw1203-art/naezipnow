import "server-only";

import { unstable_cache } from "next/cache";
import { logger } from "@/lib/log";

/* ============================================================================
   [1222 · 6] 단지 화면 "부분 렌더" — 실패한 칸만 접고 그리되, 그 판은 7일 캐시에 얼리지 않는다.

   ── 왜 (운영 7일 · Vercel 런타임 오류) ───────────────────────────────────────
   "곁다리 섹션 5개 중 5개(또는 4개) 조회 실패 — … 렌더를 중단합니다" · "실거래 이력 조회 실패 — … 렌더를
   중단합니다" 가 단지 수십 곳에서 각 ~10회. 던지면 캐시본이 없는 첫 렌더(ISR 미스 — 2.5만 쪽 롱테일이라 대부분)는
   사람에게 오류 화면(app/error.tsx)이 간다. 던진 이유는 "실패 문구가 든 판이 7일(revalidate 604_800) 동안 캐시에
   남는다"였다 — 옳은 걱정이지만 답이 오류 화면일 필요는 없다. **판의 수명만 줄이면 된다.**

   ── 왜 unstable_noStore() · connection() 이 아닌가 (Next 15.5 소스로 확인) ─────
   이 라우트는 generateStaticParams([]) + revalidate 라 런타임 렌더가 정적 생성(workUnitStore.type
   "prerender-legacy")이다. 그 안에서 noStore()/connection() 을 부르면 markCurrentScopeAsDynamic 이
   revalidate=0 으로 만들고 DynamicServerError 를 던진다. 그리고 app-page 템플릿은 isSSG 인데
   revalidate === 0 이면 "Page changed from static to dynamic at runtime" 으로 **500** 을 낸다
   (node_modules/next/dist/build/templates/app-page.js · E132). 즉 실패 갈래에서 동적으로 바꾸는 길은
   "오류 화면"을 다른 오류로 바꿀 뿐이다. revalidatePath 도 렌더 중에는 부를 수 없다.

   ── 그래서: unstable_cache 의 revalidate 로 이 렌더의 수명을 낮춘다 ────────────
   unstable_cache 는 정적 생성 중 불리면 workUnitStore.revalidate 를 자기 revalidate 와의 **최솟값**으로 낮춘다
   (next/dist/server/web/spec-extension/unstable-cache.js — "prerender-legacy" 갈래). 렌더가 끝나면 그 값이
   이 판의 cacheControl.revalidate 가 된다(app-render applyMetadataFromPrerenderResult). 세그먼트 revalidate
   (604_800)도 같은 최솟값 규칙이라 서로 덮어쓰지 않는다. 결과:
     · 방문자는 오류 화면 대신 실패한 칸만 "잠시 후 다시"로 접힌 화면을 받는다(200).
     · 그 판은 DEGRADED_PAGE_REVALIDATE_S(2분) 뒤 첫 방문에서 뒤에서 다시 그려진다 — DB 가 돌아왔으면 완성본.
     · 데이터 캐시에 남는 것은 값 1 하나뿐이다(tagComplexPageRegion 과 같은 꼴 · 키 하나 · 렌더당 읽기 1회).
     · 정상 렌더는 이 함수를 부르지 않는다 — 7일 수명 · 비용 그대로.
   잃는 것 하나: 예전엔 뒤에서 도는 재검증이 실패하면 던져서 직전 완성본이 남았다. 이제는 부분 판이 최대 2분
   그 자리를 차지한다(그 뒤 첫 방문이 다시 그린다). 사람이 오류 화면을 보는 것보다 싸다고 판단했다.
   ============================================================================ */

/** 부분 렌더 판의 수명(초). DB 포화는 보통 몇 초~1분 안에 지나간다(lib/db/timeout-breaker.ts 머리 주석). */
export const DEGRADED_PAGE_REVALIDATE_S = 120;

/* 키 하나 · 값 1 — 읽기만으로 이 렌더의 수명을 낮춘다(값 자체는 쓰지 않는다) */
const readDegradedLifeMarker = unstable_cache(async () => 1, ["cx-degraded-life-v1"], {
  revalidate: DEGRADED_PAGE_REVALIDATE_S,
});

/**
 * [1222 · 6] 이번 렌더(단지 화면 한 벌)의 ISR 수명을 DEGRADED_PAGE_REVALIDATE_S 로 낮춘다.
 * 실패한 칸이 있는 판을 그릴 때만 부른다. 실패해도(데이터 캐시 장애) 던지지 않는다 — 화면이 먼저다.
 */
export async function shortenComplexPageLife(id: string, reasons: readonly string[]): Promise<void> {
  logger.warnSampled(
    "complex-degraded-render",
    `[/complex/${id.slice(0, 40)}] 부분 렌더(${reasons.join(" · ")}) — 실패한 칸만 접고 그린다 · 화면 수명 ${DEGRADED_PAGE_REVALIDATE_S}초`,
  );
  try {
    await readDegradedLifeMarker();
  } catch (e) {
    logger.warnSampled("complex-degraded-life", "[complex] 부분 렌더 수명 표식 실패(무시)", e);
  }
}
