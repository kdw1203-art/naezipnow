/**
 * GET/POST /api/cron/molit-transactions-ingest
 *
 * 국토교통부 아파트 실거래가(RTMS) → `market_transactions` 적재.
 * 시군구 슬라이스를 12시간 창 기준으로 회전하며 전국을 순차 커버한다.
 * 이미 데이터가 있는 (시군구, 계약월) 조합은 건너뛰므로 이중 계상이 없다.
 *
 * 파라미터
 *   ?yyyymm=202606      대상 계약월 (기본: 날짜 홀짝으로 당월/전월 교대 — autoTargetMonth)
 *   ?slice=3            슬라이스 인덱스 수동 지정
 *   ?size=16            1회 처리 시군구 수 (1~60)
 *   ?codes=11680,11710  특정 시군구 코드만 처리
 *
 * 보호: lib/cron/authorize.ts (CRON_SECRET 헤더 · 관리자 세션)
 * MOLIT 인증키 미설정 시 적재 0건으로 정상 반환(가짜 데이터 생성 없음).
 */
import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { complexInvalidationTagsFor } from "@/lib/complex/region-tag";
import { authorizeCron } from "@/lib/cron/authorize";
import { currentTargetMonth, defaultTargetMonth, ingestMolitTransactions, type MolitIngestResult } from "@/lib/market/molit-transactions";
import { ingestErrorMessage, logIngest } from "@/lib/market/store";
import { invalidateAfterIngest, invalidatePathList } from "@/lib/cache/invalidate";
import { invalidateImjangForTxRegions } from "@/lib/town/invalidate-town";
import { planTouchedComplexInvalidation } from "@/lib/complex/complex-cache-paths";
import {
  buildComplexTxSlug,
  findComplexTxRegionByTransactionName,
} from "@/lib/market/complex-transactions";
import { logger } from "@/lib/log";
import { withBudget, CRON_WORK_BUDGET_MS } from "@/lib/async/with-budget";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** [1257] 한 실행에서 경로로 비우는 단지 화면 상한 — 단지당 사본 경로 3개(complexCachePathsFromNames) × 1,200곳.
    운영 하루 가장 많은 슬라이스(12-17 09:40 · 1,137곳)도 들어간다. 넘친 단지만 묶음 태그로 비운다(아래 invalidateTouchedComplexes).
    예전 상한 2,000 은 단지 4경로 × 500곳이었고, 넘치면 건드린 단지 전부의 묶음 태그를 비웠다. */
const TOUCHED_COMPLEX_PATH_BUDGET = 3_600;

async function handle(req: Request) {
  const url = new URL(req.url);
  const authorized = await authorizeCron(req);
  if (!authorized) {
    return NextResponse.json({ error: "권한이 필요합니다." }, { status: 403 });
  }

  const num = (key: string): number | undefined => {
    const raw = url.searchParams.get(key);
    if (!raw) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  };
  const codes = url.searchParams
    .get("codes")
    ?.split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const yyyymm = url.searchParams.get("yyyymm") ?? undefined;

  /* F3(#147) — 성공 로그는 ingestMolitTransactions() 안에서 남긴다. 여기서는
     그 함수가 통째로 던졌을 때(키 만료·공공 API 장애·DB 오류)를 받는다.
     이걸 잡지 않으면 실패한 실행이 로그에 아무 흔적도 남기지 않아서,
     어드민 신선도 화면에서 "크론이 아예 안 돌았다"와 구분되지 않는다.

     시간 초과도 같은 문제다 — maxDuration=300 에 걸려 죽으면 catch 도 안 돌아
     아무 기록이 안 남는다. 슬라이스가 크거나 공공 API 가 느린 날 실제로 그랬다.
     270초에 스스로 접는다. 이미 채운 (시군구, 계약월) 조합은 건너뛰므로 중간에
     버려도 이중 계상이 없고, 남은 시군구는 다음 회전에서 다시 잡힌다. */
  const startedAt = Date.now();
  const gapsFirst = url.searchParams.get("gaps") === "1";
  let run = await withBudget(
    Promise.resolve().then(() =>
      ingestMolitTransactions({
        yyyymm,
        slice: num("slice"),
        sliceSize: num("size"),
        codes: codes?.length ? codes : undefined,
        /* [997] ?gaps=1 — 그 달에 0행인 시군구만(행정구역 개편 뒤 빈 구·월 메우기, GH ETL 이 매일 호출) */
        gapsFirst,
      }),
    ),
    CRON_WORK_BUDGET_MS,
  );

  /* [1099 · 운영 경보] 자동 월(당월/전월 홀짝)이 **당월**인데 이번 슬라이스가 전부 빈 응답(적재 0 · 기존 커버 0)이면 같은 슬라이스로
     **전월**을 이어서 받는다. 2026-11-01 00:40 UTC 실측: 당월 202611 → 빈응답 16 · 적재 0 으로 끝났고, 전월(202610)은 GitHub Actions
     ETL(PREV_YM)만 받는데 그 잡이 10-22 뒤로 돌지 않아 누적 행수가 7일 정체(ops 경보 market_transactions.ingest). 월초 며칠은 당월이
     비는 게 정상이라 그 날의 크론이 헛돌지 않게 한다. 남은 예산 안에서만(withBudget) · 이미 채운 (구, 월)은 건너뛰므로 재방문 비용은 낮다. */
  let fallbackMonth: string | null = null;
  if (
    run.state === "ok" &&
    !yyyymm &&
    !gapsFirst &&
    run.value.yyyymm === currentTargetMonth() &&
    run.value.attempted > 0 &&
    run.value.inserted === 0 &&
    run.value.alreadyCovered === 0 &&
    run.value.empty === run.value.attempted
  ) {
    const remaining = CRON_WORK_BUDGET_MS - (Date.now() - startedAt);
    if (remaining > 30_000) {
      fallbackMonth = defaultTargetMonth();
      const second = await withBudget(
        Promise.resolve().then(() =>
          ingestMolitTransactions({
            yyyymm: fallbackMonth ?? undefined,
            slice: num("slice"),
            sliceSize: num("size"),
            codes: codes?.length ? codes : undefined,
          }),
        ),
        remaining,
      );
      /* 전월 결과가 있으면 그것이 이번 실행의 결과(캐시 비움 · 응답) — 당월 빈 결과는 로그에 이미 남았다 */
      if (second.state === "ok") run = second;
      else if (second.state === "timeout") logger.warn(`[molit-cron] 전월 ${fallbackMonth} 이어받기 시간 초과 — 다음 실행에서`);
      else logger.warn(`[molit-cron] 전월 ${fallbackMonth} 이어받기 실패`, second.error);
    }
  }

  /* yyyymm 미지정이면 ingestMolitTransactions 가 당월/전월을 날짜 홀짝으로 고른다.
     성공 로그의 dataset 은 그 함수가 실제 고른 yyyymm 으로 남기므로(logIngest 내부),
     여기 라벨은 오류/타임아웃 경로에서만 쓰인다 — "(자동: 당월/전월)"로 표기. */
  const dataset = `아파트 매매·전월세 실거래 ${yyyymm ?? "(자동: 당월/전월)"}`;

  if (run.state === "timeout") {
    const message = `시간 초과로 중단 (${Math.round(CRON_WORK_BUDGET_MS / 1000)}초) — 다음 실행에서 이어서`;
    await logIngest({
      source: "molit",
      dataset,
      origin: "cron-fetch",
      rows: 0,
      status: "error",
      message,
    });
    /* [OPT-10] 수집이 실제로 끝난 순간에만 캐시를 비운다 — 시간 추측 제거 */
    invalidateAfterIngest("molit");
    return NextResponse.json(
      { ok: false, error: message, timedOut: true, finishedAt: new Date().toISOString() },
      { status: 503 },
    );
  }

  if (run.state === "error") {
    const message = ingestErrorMessage(run.error, "실거래 적재 실패");
    await logIngest({
      source: "molit",
      dataset,
      origin: "cron-fetch",
      rows: 0,
      status: "error",
      message,
    });
    return NextResponse.json(
      { ok: false, error: message, finishedAt: new Date().toISOString() },
      { status: 500 },
    );
  }

  /* [1010] 적재가 실제로 끝난 순간에만 캐시를 비운다.
     예전에는 이 호출이 **시간 초과 경로에만** 있었다 — 0행을 적재하고 죽은 실행은 비우고,
     정상 적재한 실행은 안 비우는 반대 모양이었다. molit SOURCE_MAP(/ · /analysis* · /tx ·
     /map · /data/records · /reports + "market" 태그)이 성공 경로에서 한 번도 돌지 않았다는 뜻이다.
     TTL 을 7일로 넓히면서 이 무효화가 신선도의 유일한 장치가 되므로 성공 경로에도 붙인다.
     단, **적재된 행이 있을 때만** 부른다 — 0행이면 집계가 달라질 수 없고(같은 판단이
     ingestMolitTransactions 의 aggregates 주석에 있다), 괜히 비우면 크롤러가 올 때
     재렌더만 만든다. 이번 판의 목적이 바로 그 재렌더를 없애는 것이다. */
  let touchedStats: { revalidated: number } = { revalidated: 0 };
  if (run.value.inserted > 0) {
    invalidateAfterIngest("molit");
    touchedStats = await invalidateTouchedComplexes(run.value);
  }

  /* 응답에는 **개수만** 싣는다 — touchedComplexes 는 최대 2,000개라 그대로 실으면
     크론 응답이 수십 KB 커진다(브리프: 응답 크기를 키우지 않는다). */
  const { touchedComplexes, ...payload } = run.value;
  return NextResponse.json({
    ...payload,
    touched: touchedComplexes.length,
    touchedRevalidated: touchedStats.revalidated,
    /* [1099] 당월이 비어 전월로 이어받았으면 그 달 */
    ...(fallbackMonth ? { fallbackMonth } : {}),
    finishedAt: new Date().toISOString(),
  });
}

/**
 * [1010] 이번 적재가 실제로 바꾼 단지 화면만 비운다.
 *
 * 비우는 것:
 *  · `/complex/{정규 슬러그}.{id}` · `/embed/complex/{id}` — complexCachePathsFromNames(경로 상한 안) · 넘친 단지는 묶음 태그
 *    (두 라우트가 서로 다른 id 표기로 캐시돼 있다 — lib/complex/complex-cache-paths.ts 주석)
 *  · `/complex/tx/{단지명--지역id}` — 같은 실거래 행만으로 그려지는 화면.
 *    내부 지역 목록(서울 25구 + 광역 탐색 구 + 세종)으로 되짚을 수 없는 표기는 건너뛴다.
 *
 * 재검증 실패가 적재 결과를 되돌리면 안 된다 — 헬퍼가 이미 예외를 삼키지만 호출도 감싼다.
 */
async function invalidateTouchedComplexes(result: MolitIngestResult): Promise<{ revalidated: number }> {
  try {
    /* [1257] 단지당 실제 사본 경로만(complexCachePathsFromNames) · 상한 안은 경로로, 넘친 단지는 아래 묶음 태그로 */
    const { paths, overflow } = planTouchedComplexInvalidation(result.touchedComplexes, TOUCHED_COMPLEX_PATH_BUDGET);
    const txPaths: string[] = [];
    for (const c of result.touchedComplexes) {
      const region = findComplexTxRegionByTransactionName(c.region);
      if (region) txPaths.push(`/complex/tx/${buildComplexTxSlug(c.name, region.id)}`);
    }
    /* 상한을 명시한다. 기본값(800)은 한 슬라이스를 덮지 못하고, 상한 없이 수천 건을 밀어 넣으면 요청 끝 플러시가
       크론 응답을 잡아먹는다(헬퍼 주석). 경로로 비우면 그 화면이 읽은 단지별 재료(unstable_cache)도 같은 화면의
       암묵 태그(_N_T_/complex/…)로 함께 낡은 것이 된다 — 1091 의 "상한 안인 날"과 같은 길이다. */
    const stats = invalidatePathList(paths, { budget: TOUCHED_COMPLEX_PATH_BUDGET, label: "complex" });
    /* [1089] 상한을 넘는 날에도 빠뜨리지 않게 — 태그로 비운다. [1091] 지역 전체가 아니라 **지역 안 묶음**(단지 이름 해시 32묶음)만,
       묶음이 1,000개를 넘으면 지역 태그로 물러선다(lib/complex/region-tag complexInvalidationTagsFor).
       [1257] 태그는 **경로 상한을 넘친 단지에만** 쓴다. 1091 까지는 단지 500곳(4경로 × 500)을 넘는 순간 이번 적재가 건드린 단지
       **전부의** 묶음을 비웠다 — 운영 실측(12-09 · 12-13 · 12-17 09:40 적재, 바뀐 단지 845 · 925 · 1,137곳): 묶음 태그가 그 지역
       단지 화면 1,967 · 4,279 · 2,139쪽을 비웠다(바뀐 단지의 2~4.6배). 비워진 화면은 크롤러가 올 때마다 앞단에서 다시 그려진다
       (ISR 쓰기 · 원본 전송 · 함수 CPU). 상한 1,200곳이면 하루 가장 많은 슬라이스도 경로만으로 끝난다.
       적재 목록 자체가 잘린 날(touchedTruncated · 2,000곳)은 모르는 단지가 있으니 예전처럼 건드린 단지 전부의 태그를 비운다. */
    if (result.touchedTruncated || overflow.length > 0) {
      const inv = complexInvalidationTagsFor(result.touchedTruncated ? result.touchedComplexes : overflow);
      for (const tag of inv.tags) revalidateTag(tag);
      logger.info(`[molit-ingest] 단지 화면 태그 비움 — ${inv.mode} ${inv.tags.length}개 · 경로 상한 넘침 ${overflow.length}곳`);
    }
    invalidatePathList(txPaths, { budget: 1_000, label: "complex-tx" });
    /* [1010 · 동네축] 지역 임장 가이드(/imjang/{slug})와 그 인덱스(/imjang)도 이 실거래만으로
       그려진다(lib/imjang/guide.ts) — SOURCE_MAP.molit 에는 없던 자리다. 이 두 화면의 TTL 을
       하루 → 7일로 늘리는 대신, 이번 슬라이스가 건드린 지역만 비운다. 슬러그 규칙은
       /tx/{slug} 와 같은 한 줄(regionToSlug)이라 지역 표기를 그대로 넘긴다. */
    invalidateImjangForTxRegions(result.touchedComplexes.map((c) => c.region));
    /* [1211] 비교 조합 화면은 지웠다(지도 팝업 · /api/map/complex-pair 는 CDN 6시간) — 조합 화면 비우기를 걷었다 */
    if (result.touchedTruncated) {
      logger.warn(
        "[molit-tx] 적재 목록이 상한에서 잘림 — 건드린 단지 전부의 태그로 비웠다",
        `touched=${result.touchedComplexes.length}${result.touchedTruncated ? "(상한)" : ""}`,
        `paths=${stats.revalidated}/${stats.requested}`,
      );
    }
    return stats;
  } catch (e) {
    logger.warn("[molit-tx] 단지 재검증 실패(무시) — 적재 결과는 그대로", e);
    return { revalidated: 0 };
  }
}


export async function GET(req: Request) {
  return handle(req);
}

export async function POST(req: Request) {
  return handle(req);
}
