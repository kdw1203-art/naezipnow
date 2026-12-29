import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createCrawlGuard,
  classifyCrawler,
  isBareUserAgent,
  isGuardedComplexPath,
  DOMESTIC_PER_IP,
  FOREIGN_BROWSER_PER_IP,
  FOREIGN_BROWSER_TOTAL_PER_MIN,
  OTHER_BOT_PER_MIN,
  SEARCH_ENGINE_PER_MIN,
  CRAWL_GUARD_WINDOW_MS,
} from "../../lib/security/complex-crawl-guard.ts";
import { isBotUserAgent } from "../../lib/client/is-bot-ua.ts";
import { buildDeadlineAt, buildPhaseSafe, withBuildDeadline } from "../../lib/data/build-fallback.ts";
import { newsPoolSlot, pickByTitleOrSummary, pickByTitleTokens, type PooledNews } from "../../lib/news/news-pool.ts";

/* 1253 · A — 안정성. DB 비정상 종료 17번(7일)이 전부 단지 화면 연속 렌더 직후였다. */

const read = (p: string) => readFileSync(p, "utf8");

const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const AMAZONBOT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36";
const CLAUDEBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)";
const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const YETI = "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)";
const KAKAO = "facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984";

function req(over: Partial<Parameters<ReturnType<typeof createCrawlGuard>["decide"]>[0]> = {}) {
  const userAgent = over.userAgent === undefined ? CHROME_WIN : over.userAgent;
  return {
    method: "GET",
    pathname: "/complex/서울-송파구-잠실엘스.abc",
    userAgent,
    country: "KR",
    ip: "1.2.3.4",
    isBot: isBotUserAgent(userAgent),
    now: 1_000_000,
    ...over,
  };
}

test("[1253 · 1] 지키는 경로는 /complex/ 아래뿐", () => {
  assert.equal(isGuardedComplexPath("/complex/abc"), true);
  assert.equal(isGuardedComplexPath("/complex/tx/서울-x"), true);
  assert.equal(isGuardedComplexPath("/complex"), false);
  assert.equal(isGuardedComplexPath("/dong/x"), false);
  const g = createCrawlGuard();
  for (let i = 0; i < 200; i++) {
    assert.equal(g.decide(req({ pathname: "/dong/abc", country: "US", now: 1_000_000 + i })).action, "pass");
  }
});

test("[1253 · 1] 맨 Mozilla/5.0 · 빈 UA 는 403, 카카오 미리보기(괄호 없음)는 막지 않는다", () => {
  assert.equal(isBareUserAgent("Mozilla/5.0"), true);
  assert.equal(isBareUserAgent(""), true);
  assert.equal(isBareUserAgent(null), true);
  assert.equal(isBareUserAgent(KAKAO), false);
  assert.equal(isBareUserAgent(CHROME_WIN), false);
  const g = createCrawlGuard();
  const d = g.decide(req({ userAgent: "Mozilla/5.0" }));
  assert.equal(d.action, "block");
  assert.equal(g.decide(req({ userAgent: KAKAO })).action, "pass");
});

test("[1253 · 1] 계열 분류 — 검색엔진 · 미리보기 · 그 밖의 봇 · 브라우저", () => {
  assert.deepEqual(classifyCrawler(GOOGLEBOT, true), { cls: "search", family: "googlebot" });
  assert.deepEqual(classifyCrawler(YETI, true), { cls: "search", family: "yeti" });
  assert.equal(classifyCrawler(KAKAO, true).cls, "preview");
  assert.deepEqual(classifyCrawler(AMAZONBOT, true), { cls: "bot", family: "amazonbot" });
  assert.deepEqual(classifyCrawler(CLAUDEBOT, true), { cls: "bot", family: "claudebot" });
  assert.deepEqual(classifyCrawler(CHROME_WIN, false), { cls: "browser", family: "browser" });
});

test("[1253 · 1] 봇은 계열별 분당 상한 — 넘으면 429 + Retry-After, 창이 바뀌면 풀린다", () => {
  const g = createCrawlGuard();
  for (let i = 0; i < OTHER_BOT_PER_MIN; i++) {
    assert.equal(g.decide(req({ userAgent: AMAZONBOT, country: "US", now: 1_000_000 + i })).action, "pass");
  }
  const over = g.decide(req({ userAgent: AMAZONBOT, country: "US", now: 1_000_100 }));
  assert.equal(over.action, "limit");
  if (over.action === "limit") {
    assert.equal(over.status, 429);
    assert.ok(over.retryAfterSec >= 60);
  }
  /* 다른 계열은 따로 센다 */
  assert.equal(g.decide(req({ userAgent: CLAUDEBOT, country: "US", now: 1_000_101 })).action, "pass");
  /* 다음 창 */
  assert.equal(
    g.decide(req({ userAgent: AMAZONBOT, country: "US", now: 1_000_000 + CRAWL_GUARD_WINDOW_MS + 1 })).action,
    "pass",
  );
});

test("[1253 · 1] 검색엔진은 넉넉한 상한 — 네이버 · 구글이 평소 속도로는 막히지 않는다", () => {
  const g = createCrawlGuard();
  for (let i = 0; i < SEARCH_ENGINE_PER_MIN; i++) {
    assert.equal(g.decide(req({ userAgent: YETI, now: 1_000_000 + i })).action, "pass");
  }
  assert.equal(g.decide(req({ userAgent: YETI, now: 1_000_999 })).action, "limit");
  assert.ok(SEARCH_ENGINE_PER_MIN > OTHER_BOT_PER_MIN);
});

test("[1253 · 1] 해외 표식 없는 브라우저 — IP별 · 인스턴스 합계 상한", () => {
  const g = createCrawlGuard();
  for (let i = 0; i < FOREIGN_BROWSER_PER_IP; i++) {
    assert.equal(g.decide(req({ country: "SG", ip: "9.9.9.9", now: 1_000_000 + i })).action, "pass");
  }
  assert.equal(g.decide(req({ country: "SG", ip: "9.9.9.9", now: 1_000_050 })).action, "limit");
  /* 합계 — IP 를 바꿔 가며 */
  const g2 = createCrawlGuard();
  let limited = 0;
  for (let i = 0; i < FOREIGN_BROWSER_TOTAL_PER_MIN + 10; i++) {
    const d = g2.decide(req({ country: "US", ip: `10.0.0.${i}`, now: 1_000_000 + i }));
    if (d.action === "limit") limited += 1;
  }
  assert.equal(limited, 10);
  /* 국내 브라우저는 합계 상한에 묶이지 않는다 */
  for (let i = 0; i < 20; i++) {
    assert.equal(g2.decide(req({ country: "KR", ip: `20.0.0.${i}`, now: 1_000_200 + i })).action, "pass");
  }
});

test("[1253 · 1] 국내 사람은 IP 당 분당 40곳까지 — 그 위만 429", () => {
  const g = createCrawlGuard();
  for (let i = 0; i < DOMESTIC_PER_IP; i++) {
    assert.equal(g.decide(req({ now: 1_000_000 + i })).action, "pass");
  }
  assert.equal(g.decide(req({ now: 1_000_100 })).action, "limit");
  /* POST·OPTIONS 는 손대지 않는다 */
  assert.equal(g.decide(req({ method: "POST", now: 1_000_101 })).action, "pass");
});

test("[1253 · 1] 미들웨어가 단지 경로에서 가드를 부르고 429 에 Retry-After · no-store 를 싣는다", () => {
  const src = read("middleware.ts");
  assert.match(src, /createCrawlGuard\(\)/);
  assert.match(src, /complexCrawlGuard\.decide\(/);
  assert.match(src, /x-vercel-ip-country/);
  assert.match(src, /"Retry-After"/);
  /* 가드는 [939] 관리자 속도 제한보다 앞, 세션 갱신(updateSession)보다 앞에 있어야 DB · 함수까지 가지 않는다 */
  const guardAt = src.indexOf("complexCrawlGuard.decide(");
  assert.ok(guardAt > 0 && guardAt < src.indexOf("await updateSession("));
});

/* ── [1253 · 7] DB 장애 차단기 ─────────────────────────────────────────────── */
import {
  makeResilientFetch,
  __resetSupabaseBreakerForTest,
  isSupabaseBreakerOpen,
  recordSupabaseOutageSignal,
  recordSupabaseSuccess,
  BREAKER_THRESHOLD,
  BREAKER_COOLDOWN_MS,
} from "../../lib/supabase/resilient-fetch.ts";

function withFetch(stub: typeof fetch, run: () => Promise<void>) {
  const orig = globalThis.fetch;
  globalThis.fetch = stub;
  const origWarn = console.warn;
  console.warn = () => undefined;
  return run().finally(() => {
    globalThis.fetch = orig;
    console.warn = origWarn;
    __resetSupabaseBreakerForTest();
  });
}

test("[1253 · 7] JSON 이 아닌 5xx(장애 화면 HTML)는 짧은 JSON 503 으로 바뀌고 재시도하지 않는다", async () => {
  __resetSupabaseBreakerForTest();
  let calls = 0;
  await withFetch(
    (async () => {
      calls += 1;
      return new Response("<html>Web server is down</html>", { status: 521, headers: { "content-type": "text/html" } });
    }) as typeof fetch,
    async () => {
      const f = makeResilientFetch({ timeoutMs: 1000, retries: 2 });
      const res = await f("https://x.supabase.co/rest/v1/t?select=*");
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.code, "UPSTREAM_DOWN");
      assert.match(body.message, /HTTP 521/);
      assert.doesNotMatch(body.message, /<html>/);
      assert.equal(calls, 1);
    },
  );
});

test("[1253 · 7] 장애 신호가 몰리면 읽기를 멈추고(DB 에 안 감), 쓰기는 그대로 보낸다", async () => {
  __resetSupabaseBreakerForTest();
  let calls = 0;
  await withFetch(
    (async () => {
      calls += 1;
      return new Response("bad gateway", { status: 525, headers: { "content-type": "text/html" } });
    }) as typeof fetch,
    async () => {
      const f = makeResilientFetch({ timeoutMs: 1000, retries: 0 });
      for (let i = 0; i < BREAKER_THRESHOLD; i++) await f("https://x.supabase.co/rest/v1/t");
      assert.equal(calls, BREAKER_THRESHOLD);
      assert.equal(isSupabaseBreakerOpen(), true);
      const res = await f("https://x.supabase.co/rest/v1/t");
      assert.equal(res.status, 503);
      assert.equal((await res.json()).code, "CIRCUIT_OPEN");
      assert.equal(calls, BREAKER_THRESHOLD, "열린 동안 읽기는 DB 로 가지 않는다");
      await f("https://x.supabase.co/rest/v1/t", { method: "POST", body: "{}" });
      assert.equal(calls, BREAKER_THRESHOLD + 1, "쓰기는 차단기와 무관");
    },
  );
});

test("[1253 · 7] 쉬는 시간이 지나면 다시 열고, 바로 또 실패하면 곧장 닫는다 · 성공 한 번이면 원상복귀", () => {
  __resetSupabaseBreakerForTest();
  const origWarn = console.warn;
  console.warn = () => undefined;
  try {
    const t0 = 5_000_000;
    for (let i = 0; i < BREAKER_THRESHOLD; i++) recordSupabaseOutageSignal("HTTP 521", t0 + i);
    assert.equal(isSupabaseBreakerOpen(t0 + 10), true);
    assert.equal(isSupabaseBreakerOpen(t0 + BREAKER_COOLDOWN_MS + 50), false);
    /* 재개 직후 신호 하나 → 다시 연다(이번엔 두 배) */
    recordSupabaseOutageSignal("HTTP 521", t0 + BREAKER_COOLDOWN_MS + 60);
    assert.equal(isSupabaseBreakerOpen(t0 + BREAKER_COOLDOWN_MS + 61), true);
    assert.equal(isSupabaseBreakerOpen(t0 + BREAKER_COOLDOWN_MS * 2 + 70), true);
    assert.equal(isSupabaseBreakerOpen(t0 + BREAKER_COOLDOWN_MS * 3 + 100), false);
    recordSupabaseSuccess();
    /* 성공 뒤엔 신호 하나로는 열리지 않는다 */
    recordSupabaseOutageSignal("HTTP 503", t0 + BREAKER_COOLDOWN_MS * 3 + 200);
    assert.equal(isSupabaseBreakerOpen(t0 + BREAKER_COOLDOWN_MS * 3 + 201), false);
  } finally {
    console.warn = origWarn;
    __resetSupabaseBreakerForTest();
  }
});

test("[1253 · 7] 정상 응답(4xx 포함)은 그대로 · 503 JSON 은 예전처럼 재시도", async () => {
  __resetSupabaseBreakerForTest();
  let calls = 0;
  await withFetch(
    (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ code: "PGRST002" }), { status: 503, headers: { "content-type": "application/json" } });
      }
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch,
    async () => {
      const f = makeResilientFetch({ timeoutMs: 1000, retries: 2 });
      const res = await f("https://x.supabase.co/rest/v1/t");
      assert.equal(res.status, 200);
      assert.equal(calls, 2);
      assert.equal(isSupabaseBreakerOpen(), false);
    },
  );
});

/* ── [1253 · 2·3·6·26] 배포가 바뀌어도 남는 교차 요청 캐시 ───────────────────── */
test("[1253 · 2·3·26] 단지 재료는 Data Cache 를 거친다 — 화면과 같은 7일 · 단지 지역/묶음 태그 · 전역 태그 없음", () => {
  const store = read("lib/complex/complex-store.ts");
  assert.match(store, /import \{ unstable_cache \} from "next\/cache";/);
  for (const key of [
    "complex-base-sample-v2",
    "complex-trade-rows-v2",
    "complex-cancelled-trade-rows-v2",
    "complex-nearby-v2",
    "market-region-names-v2",
    "complex-apt-enrich-v1",
    "complex-master-link-v1",
  ]) {
    assert.ok(store.includes(`"${key}"`), key);
  }
  /* 화면 수명(7일)보다 짧은 캐시는 화면 수명을 끌어내린다(scripts/check-isr-ttl) — 하루짜리가 하나도 없어야 한다 */
  assert.match(store, /const COMPLEX_DATA_CACHE_S = 2_592_000;/);
  assert.match(read("app/complex/[id]/page.tsx"), /export const revalidate = 2_592_000;/);
  assert.doesNotMatch(store, /revalidate: (DAY_S|86_400|3_600)/);
  /* 전역 태그("market" 등)는 단지 화면(NO_GLOBAL_TAGS)에 붙으면 하루 세 번 2.4만 쪽이 통째로 비워진다 */
  assert.doesNotMatch(store, /tags: \[[^\]]*"(market|economy|supply|town-posts|weekly-digest|home-data)"/);
  assert.doesNotMatch(store, /MARKET_CACHE_TAG/);
  /* 단지별 재료는 단지 화면과 같은 지역 · 묶음 태그 — 실거래 적재(complexInvalidationTagsFor)가 바뀐 단지만 비운다 */
  assert.match(store, /tags: complexDataTags\(region, name\)/);
  assert.match(store, /const r = complexRegionTag\(region\);/);
  assert.match(store, /const b = complexBucketTag\(region, name\);/);
  assert.match(read("app/api/cron/molit-transactions-ingest/route.ts"), /complexInvalidationTagsFor\(result\.touchedTruncated \? result\.touchedComplexes : overflow\)/);
  /* 렌더 안 중복 제거(React cache)는 그대로 바깥에 */
  assert.match(store, /const loadTradeRowsShared = cache\(\(region: string, name: string\): Promise<TradeRowLite\[\]> => tradeRowsCached\(region, name\)\);/);
  /* 지역명을 못 받으면 빈 목록을 캐시에 남기지 않는다(던지고 바깥에서 [] 로) */
  assert.match(store, /if \(names === null\) throw new RegionNamesUnavailable\(\);/);
});

/* ── [1253 · 4] 함수 상한 30초 · [1253 · 5] 빌드 안전판 ─────────────────────────── */
test("[1253 · 5] buildPhaseSafe — 런타임은 그대로(실패는 던진다) · 빌드는 실패·상한 초과만 대체값", async () => {
  assert.deepEqual(await buildPhaseSafe("t", async () => 7, () => 0, { isBuildPhase: false }), { value: 7, degraded: false });
  await assert.rejects(
    buildPhaseSafe("t", async () => { throw new Error("db down"); }, () => 0, { isBuildPhase: false }),
    /db down/,
    "런타임 실패는 던진다 — ISR 직전 판이 계속 나간다",
  );
  assert.deepEqual(await buildPhaseSafe("t", async () => 7, () => 0, { isBuildPhase: true }), { value: 7, degraded: false });
  assert.deepEqual(
    await buildPhaseSafe("t", async () => { throw new Error("db down"); }, () => 0, { isBuildPhase: true }),
    { value: 0, degraded: true },
  );
  const slow = () => new Promise<number>((r) => setTimeout(() => r(9), 300));
  assert.deepEqual(await buildPhaseSafe("t", slow, () => 0, { isBuildPhase: true, deadlineMs: 20 }), { value: 0, degraded: true });
});

test("[1253 · 5] withBuildDeadline — 런타임(null)은 원래 약속 · 빌드는 늦은 칸만 거부", async () => {
  const p = Promise.resolve(1);
  assert.equal(withBuildDeadline(p, null), p);
  assert.equal(buildDeadlineAt({ isBuildPhase: false }), null);
  assert.equal(buildDeadlineAt({ isBuildPhase: true, now: 1000, deadlineMs: 500 }), 1500);
  const at = Date.now() + 30;
  const [fast, late] = await Promise.allSettled([
    withBuildDeadline(Promise.resolve("ok"), at),
    withBuildDeadline(new Promise((r) => setTimeout(() => r("late"), 300)), at),
  ]);
  assert.deepEqual(fast, { status: "fulfilled", value: "ok" });
  assert.equal(late.status, "rejected");
});

test("[1253 · 4·5] 배선 — 느린 화면 30초 상한 · /dong 빌드 안전판·동 목록 데이터 캐시 · /town 빌드 상한", () => {
  for (const f of [
    "app/complex/[id]/page.tsx",
    "app/embed/complex/[id]/page.tsx",
    "app/complex/tx/[slug]/page.tsx",
    "app/dong/[region]/[dong]/page.tsx",
    "app/town/news/(index)/page.tsx",
    "app/town/news/[id]/page.tsx",
    "app/region/[id]/report/page.tsx",
    "app/region/[id]/report/[ym]/page.tsx",
    "app/api/inspection/public-data-context/route.ts",
  ]) {
    assert.match(read(f), /^export const maxDuration = 30;$/m, f);
  }
  assert.match(read("app/layout.tsx"), /^export const maxDuration = 120;$/m, "나머지 화면은 루트 120초 그대로");
  const hub = read("app/dong/page.tsx");
  assert.match(hub, /await buildPhaseSafe\("\/dong", \(\) => listSitemapDongs\(\), \(\): DongLanding\[\] => \[\]\)/);
  assert.match(hub, /\{degraded \? \(/);
  const landing = read("lib/dong/landing.ts");
  assert.match(landing, /\["dong-landings-v1"\],\s*\{ revalidate: 2_592_000 \}/, "동 · 단지 화면(7일) 번들에도 드는 모듈 — 더 짧거나 태그를 달면 그 화면 수명이 끌려 내려간다");
  assert.match(landing, /if \(list\.length === 0\) throw new EmptyDongList/, "빈 목록은 캐시하지 않는다");
  const town = read("app/town/[region]/page.tsx");
  assert.equal(town.match(/withBuildDeadline\(/g)?.length, 5);
  assert.match(town, /await shortenFallbackPageLife\(`\/town\/\$\{id\}`\)/);
});

/* ── [1253 · 16] 작은 DB 오류 2개 ─────────────────────────────────────────────── */
test("[1253 · 16] 월 리포트 — date 열(period)에는 그 달 1일(공용 lib/format/ym)을 넘기고, 돌아온 값은 YYYYMM 으로 맞춘다", () => {
  /* 변환 함수 자체는 review-1253-b("16 달 ↔ date 열")가 본다 — 여기는 월 리포트가 그 공용 함수를 쓰는지만 */
  const src = read("lib/region/monthly-report.ts");
  assert.doesNotMatch(src, /\.in\("period", yms\)/);
  assert.doesNotMatch(src, /\.in\("period", \[ym, pym\]\)/);
  assert.doesNotMatch(src, /function ymToPeriodDate|function periodDateToYm/, "같은 변환을 두 곳에 두지 않는다");
  assert.match(src, /import \{ currentYm, monthDateToYm, ymMonthsBefore, ymToMonthDate \} from "@\/lib\/format\/ym";/);
});

test("[1253 · 16] public_data_cache 쓰기는 전부 cache_key(유일 색인)로 충돌을 푼다", () => {
  for (const f of ["lib/public-data/index.ts", "lib/public-data/geo-etl.ts", "lib/cache/last-good.ts", "lib/market/molit-cursor.ts", "lib/ecos/sync.ts", "lib/buzz/ingest.ts"]) {
    const src = read(f);
    const ups = src.match(/from\("public_data_cache"\)\s*\.upsert\(/g)?.length ?? 0;
    const withKey = src.match(/onConflict: "cache_key"/g)?.length ?? 0;
    assert.ok(ups > 0 && withKey >= ups, `${f}: upsert ${ups} · onConflict ${withKey}`);
  }
});

/* ── [1253 · 23] 뉴스 찾기 — DB ILIKE 대신 뉴스 풀 ─────────────────────────────── */
const N = (id: string, title: string, created_at: string, extra: Partial<PooledNews> = {}): PooledNews => ({
  id,
  title,
  summaryHead: null,
  created_at,
  source_name: null,
  source_published_at: null,
  is_published: true,
  ...extra,
});

test("[1253 · 23] 뉴스 풀 고르기 — ILIKE '%낱말%' 과 같은 뜻(대소문자 무시 · 최신순 · 상한 · 기간 · 공개만)", () => {
  const pool = [
    N("1", "SK뷰 재건축 속도", "2026-12-07T01:00:00+00:00"),
    N("2", "강남 시장 동향", "2026-12-06T01:00:00+00:00", { summaryHead: "은마 재건축 조합이…" }),
    N("3", "은마아파트 이주", "2026-11-01T01:00:00+00:00", { is_published: false }),
    N("4", "sk뷰 분양", "2026-10-01T01:00:00+00:00"),
  ];
  assert.deepEqual(pickByTitleOrSummary(pool, "SK뷰", 12).map((p) => p.id), ["1", "4"], "대소문자 무시");
  assert.deepEqual(pickByTitleOrSummary(pool, "은마", 12).map((p) => p.id), ["2", "3"], "요약 앞부분도 본다");
  assert.deepEqual(pickByTitleOrSummary(pool, "은마", 1).map((p) => p.id), ["2"], "상한");
  assert.deepEqual(pickByTitleTokens(pool, ["은마", "강남"], 30).map((p) => p.id), ["2", "3"], "제목만 본다");
  assert.deepEqual(pickByTitleTokens(pool, ["은마", "강남"], 30, { publishedOnly: true }).map((p) => p.id), ["2"]);
  assert.deepEqual(pickByTitleTokens(pool, ["sk뷰"], 30, { sinceIso: "2026-11-15T00:00:00.000Z" }).map((p) => p.id), ["1"]);
});

test("[1253 · 23] 풀 키는 KST 3시간 칸 — 칸 안에서는 같은 키, 칸이 바뀌면 새 키(수명은 7일 · 태그 없음)", () => {
  assert.equal(newsPoolSlot(Date.parse("2026-12-07T00:00:00Z")), "2026-12-07T09");
  assert.equal(newsPoolSlot(Date.parse("2026-12-07T02:59:59Z")), "2026-12-07T09");
  assert.equal(newsPoolSlot(Date.parse("2026-12-07T03:00:00Z")), "2026-12-07T12");
  assert.equal(newsPoolSlot(Date.parse("2026-12-07T15:30:00Z")), "2026-12-08T00");
  const src = read("lib/news/news-pool.ts");
  assert.match(src, /unstable_cache\(queryNewsPool, \["news-pool-v1", newsPoolSlot\(now\)\], \{ revalidate: NEWS_POOL_CACHE_S \}\)/);
  assert.match(src, /const NEWS_POOL_CACHE_S = 604_800;/);
  for (const f of ["lib/ai/live-context.ts", "lib/signals/load.ts", "lib/talk/board.ts"]) {
    const s = read(f);
    assert.doesNotMatch(s, /title\.ilike\.%|ai_summary\.ilike/, `${f}: board_posts ILIKE 가 남았다`);
    assert.match(s, /readNewsPool\(\)/, f);
  }
});

test("[1253 · 24] 단지 화면 조회 2개에 색인 — 공개 노트(complexId · 최신순 부분 색인) · 정비 sido·sigungu", () => {
  const sql = read("supabase/migrations/20261207090818_p1253_a24_notes_complex_and_redev_sigungu_idx.sql");
  assert.match(sql, /create index if not exists inspection_notes_public_complex_idx\s+on public\.inspection_notes \(\(metadata->>'complexId'\), created_at desc\)\s+where is_public = true;/);
  assert.match(sql, /create index if not exists redevelopment_projects_sido_sigungu_idx\s+on public\.redevelopment_projects \(sido, sigungu\);/);
  /* 색인이 맞추는 조회 모양이 그대로인지 — 바뀌면 색인을 다시 봐야 한다 */
  assert.match(read("app/complex/[id]/section-loaders.ts"), /\.filter\("metadata->>complexId", "eq", complexId\)/);
  const store = read("lib/redevelopment/store.ts");
  assert.match(store, /q = q\.eq\("sido", f\.sido\)/);
  assert.match(store, /q = q\.eq\("sigungu", f\.sigungu\)/);
});

test("[1253 · 27] 실거래 표 겹치는 색인 — cov 를 걷고 상위 호환 cov2 만 남긴다(기록 파일 · 트랜잭션 밖 한 문장)", () => {
  const sql = read("supabase/migrations/20261207221000_p1253_a27_drop_mt_trade_complex_cov_idx.sql");
  /* 이 파일이 실제로 돌리는 문장은 하나 — 지우는 쪽만(cov2 는 건드리지 않는다) */
  const stmts = sql.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"));
  assert.deepEqual(stmts, ["drop index concurrently if exists public.mt_trade_complex_cov_idx;"]);
  assert.match(sql, /원장 행 없음/);
  /* cov2 가 cov 의 열을 모두 갖는다는 근거는 처음 만든 파일 — cov 의 include 7개가 그대로다 */
  assert.match(
    read("supabase/migrations/20260902130000_market_transactions_covering_indexes.sql"),
    /include \(contract_day, deal_amount_krw, area_m2, floor, build_year, address, price_per_pyeong_krw\)\s+where transaction_type = 'trade' and is_cancelled = false;/,
  );
});

test("[1253 · E44 마운트] 단지 화면 — 관심·알림 키는 이름 id(watchId) 하나 · 비교 담기 자리에 알림 단추 · 레일 · 깔때기 비콘 · 동 OG", () => {
  const page = read("app/complex/[id]/page.tsx");
  assert.match(page, /const watchId = rowForFacts\?\.canonical_id \?\? v\.id;/);
  assert.match(page, /<WatchAlertCta complexId=\{watchId\} complexName=\{v\.name\} source="complex" \/>/);
  assert.doesNotMatch(page, /<CompareTrayButton /);
  assert.match(page, /<GuestWatchGate complexId=\{watchId\}/);
  assert.match(page, /<MobileActionBarLazy\s+complexId=\{watchId\}/);
  assert.match(page, /watchId=\{watchId\}\s+\/>/, "레일(ComplexRail)도 같은 키");
  assert.equal((page.match(/<ComplexViewBeacon complexId=\{watchId\} \/>/g) ?? []).length, 1);
  assert.doesNotMatch(page, /complexId=\{v\.id\}/, "관심·알림에 kapt id 가 남았다");
  assert.match(read("app/dong/[region]/[dong]/page.tsx"), /images: typeOgImages\("dong", label\)/);
});

test("[1253 · E44 · 예산] 단지 화면 · 레일의 관심 + 가격 알림은 붙은 뒤에 받는다 — 자리 단추는 같은 꼴 · 먼저 누르면 받은 뒤 이어 처리", () => {
  for (const f of ["app/complex/[id]/page.tsx", "app/complex/[id]/ComplexRail.tsx"]) {
    const s = read(f);
    assert.match(s, /import \{ WatchAlertCtaLazy as WatchAlertCta \} from "@\/app\/components\/WatchAlertCtaLazy";/, f);
    assert.doesNotMatch(s, /from "@\/app\/components\/WatchAlertCta";/, `${f} — 본체를 첫 로드에 넣지 않는다`);
  }
  const lazy = read("app/components/WatchAlertCtaLazy.tsx");
  assert.match(lazy, /import\("\.\/WatchAlertCta"\)/);
  assert.match(lazy, /import type \{ WatchAlertSource \} from "@\/app\/components\/WatchAlertCta";/, "형식만 — 본체 코드는 끌어오지 않는다");
  assert.match(lazy, /if \(Cta\) return <Cta \{\.\.\.props\} autoStart=\{pressed\} \/>;/);
  assert.match(lazy, /onClick=\{\(\) => \{\s*setPressed\(true\);\s*load\(\);\s*\}\}/, "죽은 단추 없음 — 누름을 기억하고 다시 받는다");
  const cta = read("app/components/WatchAlertCta.tsx");
  assert.match(cta, /idle: WATCH_ALERT_IDLE_LABEL,/, "자리 단추와 같은 이름");
  assert.match(cta, /if \(!autoRef\.current \|\| watching === null\) return;\s*autoRef\.current = false;\s*if \(!watching\) void turnOn\(\);/);
});

test("[1253 · 예산] 번들 게이트 — 노트 쓰기 472(Next 런타임 +1,481B 근거) · 반올림 경계도 '여유 부족'으로 잡는다", () => {
  const s = read("scripts/check-bundle-budget.mjs");
  assert.match(s, /"\/notes\/new\/page": 472, \/\/ 실측 로컬 471\.4KB/);
  assert.match(s, /\+1,481B/);
  /* 단지 화면 예산은 그대로(낮추는 방향만) */
  assert.match(s, /"\/complex\/\[id\]\/page": 435,/);
  assert.match(s, /if \(Math\.round\(bytes \/ 1024\) <= budgetKb && bytes \/ 1024 > budgetKb - NEAR_KB\) near\.push/);
});

test("[1253 · 25] 여러 지역 표기 최근 거래 — 표기마다 따로 묻고 계약월·계약일(날 없음 뒤) 내림차순으로 합친다", async () => {
  const { mergeRecentByContract, compareContractDesc } = await import("../../lib/market/recent-merge");
  const a = [
    { id: "a1", contract_ym: "202612", contract_day: 3 },
    { id: "a2", contract_ym: "202611", contract_day: null },
    { id: "a3", contract_ym: "202611", contract_day: 28 },
  ].sort(compareContractDesc);
  const b = [
    { id: "b1", contract_ym: "202612", contract_day: 5 },
    { id: "b2", contract_ym: "202612", contract_day: null },
    { id: "b3", contract_ym: "202610", contract_day: 30 },
  ].sort(compareContractDesc);
  /* 표기별로도 같은 순서(같은 달 안에서 날 없음은 뒤) */
  assert.deepEqual(a.map((r) => r.id), ["a1", "a3", "a2"]);
  assert.deepEqual(mergeRecentByContract([a, b], 4).map((r) => r.id), ["b1", "a1", "b2", "a3"]);
  assert.deepEqual(mergeRecentByContract([a, b], 0), []);
  assert.deepEqual(mergeRecentByContract([[], b], 10).map((r) => r.id), ["b1", "b2", "b3"]);
  /* 두 곳 모두 = ANY(후보) 대신 표기별 .eq + 합치기 */
  const store = read("lib/market/store.ts");
  const cx = read("lib/market/complex-transactions.ts");
  /* 함수 몸통만 본다(같은 파일의 단지 하나 조회 — complex_name = ? 이라 작다 — 는 그대로 IN 을 쓴다) */
  const body = (src: string, head: string) => src.slice(src.indexOf(head), src.indexOf("\n}\n", src.indexOf(head)));
  for (const [fn, cand] of [
    [body(store, "export async function listRegionTransactions("), "transactionNameCandidates(regionId, regionName)"],
    [body(cx, "async function fetchDistrictTransactions("), "transactionRegionCandidates(region)"],
  ] as const) {
    assert.ok(fn.length > 200 && fn.includes(`${cand}.map((name) => {`), cand);
    assert.ok(fn.includes('.eq("region_name", name)') && !fn.includes('.in("region_name"'), cand);
  }
  assert.match(store, /const data = mergeRecentByContract\(lists, limit\);/);
  assert.match(cx, /return mergeRecentByContract\(lists, sampleLimit\)/);
});

test("[1253 · 25] 동 거래 창 요약 — 하루 칸 데이터 캐시(7일 · 동 태그) · 적재 뒤 비우는 동과 같은 목록으로 태그도 비운다", async () => {
  const f = await import("../../lib/dong/format");
  /* 태그는 응답 헤더(x-next-cache-tags)로 나간다 — 한글 그대로면 Node 가 ERR_INVALID_CHAR 로 화면을 500 으로 만든다(12-08 운영).
     Node 의 헤더 검사기로 직접 확인: 옛 꼴은 던지고 새 꼴(퍼센트 인코딩 · ASCII)은 통과 · Next 태그 길이 상한 256 */
  const { validateHeaderValue } = await import("node:http");
  assert.throws(() => validateHeaderValue("x-next-cache-tags", "dong-w:부천 원미구:상동"), { code: "ERR_INVALID_CHAR" });
  assert.equal(f.dongWindowTag(" 서울 송파구 ", "잠실동"), `dong-w:${encodeURIComponent("서울 송파구")}:${encodeURIComponent("잠실동")}`);
  for (const [r, d] of [["부천 원미구", "상동"], ["경기 고양시 일산동구", "식사동"], ["서울 노원구", "상계1동"], ["가".repeat(12), "나".repeat(10)]] as const) {
    const tag = f.dongWindowTag(r, d);
    assert.doesNotThrow(() => validateHeaderValue("x-next-cache-tags", tag), tag);
    assert.match(tag, /^dong-w:[\x21-\x7e]+$/, "보이는 ASCII 만(쉼표 없음)");
    assert.doesNotMatch(tag, /,/);
    assert.ok(tag.length <= 256, `${tag.length}`);
  }
  /* KST 날짜 — 12-07 15:00Z = 12-08 00:00 KST */
  assert.equal(f.dongStatsSlot(new Date("2026-12-07T14:59:59Z")), "2026-12-07");
  assert.equal(f.dongStatsSlot(new Date("2026-12-07T15:00:00Z")), "2026-12-08");
  const land = read("lib/dong/landing.ts");
  assert.match(land, /const DONG_STATS_CACHE_S = 2_592_000;/);
  assert.match(land, /\["dong-stats-v1", region, dong, dongStatsSlot\(now\)\], \{\s*revalidate: DONG_STATS_CACHE_S,\s*tags: \[dongWindowTag\(region, dong\)\],/);
  /* 서비스 키 없음은 캐시하지 않는다 */
  assert.match(land, /export async function loadDongStats\([^)]*\)[^{]*\{\s*if \(!getServiceSupabase\(\)\) return null;/);
  const inv = read("lib/region/invalidate-market.ts");
  assert.match(inv, /dongPaths\.push\(dongPath\(name, d\.dong\)\);\s*dongTags\.push\(dongWindowTag\(name, d\.dong\)\);/);
  assert.match(inv, /summary\.dongTags = revalidateTagList\(dongTags\.slice\(0, REVALIDATE_BUDGET\)\);/);
});

test("[1253 · 25 후속] 데이터 캐시 태그는 헤더에 실린다 — 고정 ASCII 문자열 · 상수 · 검사한 만들기 함수만", async () => {
  /* 12-08 운영: 동 이름으로 만든 태그(한글)가 x-next-cache-tags 헤더에서 ERR_INVALID_CHAR → 동 화면 500.
     이름 · 주소 같은 값으로 태그를 새로 만들면 여기서 막힌다 — 만들기 함수를 쓰려면 위처럼 헤더 검사기로 확인하고 아래 목록에 올린다. */
  const { readdirSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
    });
  /* 검사한 만들기 함수 호출은 먼저 표식으로 바꾼 뒤 쉼표로 나눈다(인자 쉼표에 쪼개지지 않게) — 목록 밖 함수는 쪼개져 걸린다 */
  const VETTED_BUILDERS = /\bdongWindowTag\([^()]*\)/g;
  const bad: string[] = [];
  let seen = 0;
  for (const file of [...walk("app"), ...walk("lib")]) {
    const src = read(file);
    if (!/unstable_cache|next: \{/.test(src)) continue;
    for (const m of src.matchAll(/tags: \[([^\]]*)\]/g)) {
      for (const el of m[1].replace(VETTED_BUILDERS, "<vetted>").split(",").map((s) => s.trim()).filter(Boolean)) {
        seen += 1;
        const ok = /^"[\x21-\x7e]+"$/.test(el) || /^[A-Z][A-Z0-9_]*(\.[a-zA-Z]\w*)?$/.test(el) || el === "<vetted>";
        if (!ok) bad.push(`${file}: ${el}`);
      }
    }
  }
  assert.ok(seen >= 30, `태그 ${seen}개 — 검사 범위가 줄었다`);
  assert.deepEqual(bad, []);
});

test("[1253 · 29] 서울 UPIS — 같은 행은 다시 쓰지 않는다(트리거) · 적재 생존 경보는 끝까지 읽은 시각으로", () => {
  const sql = read("supabase/migrations/20261207224850_p1253_a29_upis_skip_unchanged.sql");
  /* fetched_at 을 뺀 행 전체가 같으면 NULL(그 행 갱신을 건너뛴다) · 바뀐 행만 fetched_at = now() */
  assert.match(sql, /if \(to_jsonb\(new\) - 'fetched_at'\) = \(to_jsonb\(old\) - 'fetched_at'\) then\s+return null;\s+end if;\s+new\.fetched_at := now\(\);\s+return new;/);
  assert.match(sql, /set search_path = ''/);
  for (const t of ["seoul_upis_records", "seoul_upis_announcements"]) {
    assert.match(sql, new RegExp(`before update on public\\.${t}\\s+for each row execute function public\\.upis_skip_unchanged\\(\\);`), t);
  }
  /* 운영 경보(freshness-watch)는 행 시각이 아니라 적재 진행표의 "끝까지 읽은 시각" — 조용한 주의 거짓 경보 방지 */
  assert.match(read("lib/admin/source-freshness.ts"), /table: "seoul_upis_sync",\s*column: "last_full_at",\s*thresholdHours: 48,/);
  /* 관리 화면 신선도는 "원천이 마지막으로 바뀐 때" — 기대 주기 14일 */
  assert.match(read("lib/admin/data-freshness.ts"), /table: "seoul_upis_records",[\s\S]{0,400}writeCol: "fetched_at",\s*expectedDays: 14,/);
});

test("[1253 · 28] 새벽 일괄 작업 — 05:30 KST 집계 뒤에 딸린 갱신이 순서대로 · 수집 감시 주기는 10분 넘는 간격만", async () => {
  const { readdirSync } = await import("node:fs");
  const files = readdirSync("supabase/migrations").filter((f) => f.endsWith("_p1253_a28_batch_window.sql"));
  assert.equal(files.length, 1, "기록 파일 하나");
  assert.match(files[0], /^\d{14}_p1253_a28_batch_window\.sql$/, "원장 version 이름");
  const sql = read(`supabase/migrations/${files[0]}`);
  const jobs = [...sql.matchAll(/^\s+\('([a-z-]+)',\s*'([^']+)'\),?$/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(jobs, [
    ["market-agg-smoketest", "30 20 * * *"],
    ["market-region-monthly-daily", "40 20 * * *"],
    ["market-region-monthly-full", "42 20 * * 6"],
    ["search-area-refresh-daily", "45 20 * * *"],
    ["search-complex-refresh-daily", "47 20 * * *"],
    ["rent-yield-cache-refresh", "50 20 * * *"],
    ["matview-warm-daily", "55 20 * * *"],
  ]);
  /* UTC 20시 = KST 05시 — 아침(06시~) 전에 끝나고, 집계(7일 최대 3분 45초) 뒤 첫 작업까지 10분 */
  const minutes = jobs.map(([, s]) => s.split(" ").map(Number)).map(([m, h]) => h * 60 + m);
  assert.ok(minutes.every((t) => t >= 20 * 60 && t < 21 * 60), "05:00~05:59 KST");
  assert.ok(minutes.every((t, i) => i === 0 || t > minutes[i - 1]), "적은 순서대로");
  assert.ok(minutes[1] - minutes[0] >= 10, "집계 뒤 여유");
  assert.match(sql, /join cron\.job j on j\.jobname = v\.jobname;/, "작업 번호 대신 이름");
  /* 감시: 한 문구만 바꾸고, 정확히 한 번 있을 때만 · 다시 돌려도 같다 */
  assert.match(sql, /v_old constant text := 'where gap_s > 60';\s+v_new constant text := 'where gap_s > 600';/);
  assert.match(sql, /if position\(v_new in v_def\) > 0 then\s+return;/);
  assert.match(sql, /<> 1 then\s+raise exception/);
  assert.match(sql, /execute replace\(v_def, v_old, v_new\);/);
});
