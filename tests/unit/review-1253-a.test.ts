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
test("[1253 · 2·3·26] 단지 재료(대표행 · 공용 매매 행 · 해제 행 · 인근 단지 · 지역명 · 대장 보강)는 Data Cache 를 거친다", () => {
  const store = read("lib/complex/complex-store.ts");
  assert.match(store, /import \{ unstable_cache \} from "next\/cache";/);
  for (const key of [
    "complex-base-sample-v1",
    "complex-trade-rows-v1",
    "complex-cancelled-trade-rows-v1",
    "complex-nearby-v1",
    "market-region-names-v1",
    "complex-apt-enrich-v1",
    "complex-master-link-v1",
  ]) {
    assert.ok(store.includes(`["${key}"]`), key);
  }
  /* 실거래 계열은 실거래 적재가 비우는 "market" 태그 — 하루 넘게 낡지 않는다 */
  assert.match(store, /const MARKET_CACHE_TAG = "market";/);
  assert.match(read("lib/cache/invalidate.ts"), /market: "market"/);
  /* 렌더 안 중복 제거(React cache)는 그대로 바깥에 */
  assert.match(store, /const loadTradeRowsShared = cache\(\(region: string, name: string\): Promise<TradeRowLite\[\]> => tradeRowsCached\(region, name\)\);/);
  /* 지역명을 못 받으면 빈 목록을 캐시에 남기지 않는다(던지고 바깥에서 [] 로) */
  assert.match(store, /if \(names === null\) throw new RegionNamesUnavailable\(\);/);
});
