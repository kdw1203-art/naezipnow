/* [1253 · C] 보안 · 성능 — 의존성 패치(17) · 검색 썸네일(18) · 미리 데우기(19) · 캐시 가능 화면(20) · 큰 HTML(21) · 번들(22) · 임베드 LCP(30) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WARM_BUDGET_MS,
  WARM_MAX_PAGES,
  WARM_PAGE_PATHS,
  WARM_USER_AGENT,
  normalizeWarmPaths,
  warmPages,
} from "../../lib/cache/warm-pages.ts";
import { isBotUserAgent } from "../../lib/client/is-bot-ua.ts";
import { PUBLIC_CACHE_RULES, publicDocumentCacheControl } from "../../lib/http/cache-policy.ts";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

/** "15.5.29" 같은 판 → [15, 5, 29] (앞의 ^ · ~ 는 버린다) */
const ver = (v: string) => v.replace(/^[^0-9]*/, "").split(".").map((n) => Number.parseInt(n, 10));
const atLeast = (v: string, min: string) => {
  const a = ver(v);
  const b = ver(min);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
};

/* ── 17. 의존성 보안 패치 ───────────────────────────────────────────────── */
test("17 next 15.5.29+ (ISR 캐시 오염 권고) · maplibre · postcss · nodemailer 10 · 중첩 postcss·nodemailer 덮어쓰기", () => {
  const pkg = JSON.parse(read("package.json"));
  const dep = { ...pkg.dependencies, ...pkg.devDependencies } as Record<string, string>;
  assert.ok(atLeast(dep.next, "15.5.29"), `next ${dep.next}`);
  assert.equal(ver(dep.next)[0], 15, "15.x 안에서만 올린다(16 은 별도 작업)");
  assert.ok(atLeast(dep["eslint-config-next"], "15.5.29"));
  assert.ok(atLeast(dep["maplibre-gl"], "5.24.1"));
  assert.ok(atLeast(dep.postcss, "8.5.10"));
  assert.ok(atLeast(dep.nodemailer, "10.0.0"));
  /* next 가 품은 postcss 8.4.31(취약) · next-auth 의 선택 피어(nodemailer ^7) 를 우리 판으로 맞춘다 */
  assert.equal(pkg.overrides?.next?.postcss, "$postcss");
  assert.equal(pkg.overrides?.nodemailer, "$nodemailer");
  /* xlsx 는 개발 스크립트(scripts/dump-stat-codes.mjs)만 쓴다 — 런타임 의존성에 두지 않는다 */
  assert.equal(pkg.dependencies.xlsx, undefined);

  const lock = JSON.parse(read("package-lock.json"));
  const at = (p: string) => lock.packages[p]?.version as string | undefined;
  assert.ok(atLeast(at("node_modules/next")!, "15.5.29"));
  assert.equal(at("node_modules/next/node_modules/postcss"), undefined, "next 안의 옛 postcss 가 남지 않는다");
  assert.ok(atLeast(at("node_modules/sharp")!, "0.34.5"));
  assert.ok(atLeast(at("node_modules/js-yaml")!, "4.1.1"));
  assert.ok(atLeast(at("node_modules/nodemailer")!, "10.0.0"));
});

test("17 nodemailer 10 — 우리가 쓰는 createTransport · sendMail 모양은 그대로", () => {
  const smtp = strip(read("lib/email/smtp-send.ts"));
  assert.match(smtp, /createTransport\(/);
  assert.match(smtp, /\.sendMail\(/);
});

/* ── 18. 검색 썸네일 ───────────────────────────────────────────────────── */
test("18 검색 결과 노트 썸네일 — 원본 <img src> 대신 CoverImage(sizes 40px → 48·96·128w 변환 후보)", () => {
  const src = read("app/search/search-client.tsx");
  assert.match(src, /import \{ CoverImage \} from "@\/app\/components\/CoverImage";/);
  assert.match(src, /<CoverImage\s+src=\{r\.note\.cover\}\s+sizes="40px"/);
  assert.doesNotMatch(strip(src), /<img[^>]+src=\{r\.note\.cover\}/);
});

/* ── 19. 미리 데우기 ───────────────────────────────────────────────────── */
test("19 warm-pages 목록 — 30곳 이하 · 중복 없음 · 같은 오리진 경로만 · ISR 화면만", () => {
  assert.ok(WARM_PAGE_PATHS.length > 0 && WARM_PAGE_PATHS.length <= WARM_MAX_PAGES);
  assert.equal(WARM_MAX_PAGES, 30);
  assert.equal(new Set(WARM_PAGE_PATHS).size, WARM_PAGE_PATHS.length);
  for (const p of WARM_PAGE_PATHS) assert.match(p, /^\/(?!\/)[a-z0-9\-/]*$/);
  /* 매 요청 렌더(force-dynamic) 화면은 데워 봐야 DB 만 읽는다 — 목록의 화면 파일에 force-dynamic 이 없어야 한다 */
  const pageFile = (p: string) => {
    const seg = p === "/" ? "" : p;
    for (const f of [`app${seg}/page.tsx`, `app${seg}/(index)/page.tsx`]) {
      try {
        return read(f);
      } catch {
        /* 다음 후보 */
      }
    }
    return null;
  };
  for (const p of WARM_PAGE_PATHS) {
    const src = pageFile(p);
    assert.ok(src, `${p} 화면 파일`);
    assert.doesNotMatch(strip(src!), /export const dynamic = "force-dynamic"/, `${p} 는 ISR 이어야 데울 의미가 있다`);
  }
  /* 봇 표식에 걸리지 않는다 — 문서 요청이 사람과 같은 길(캐시 · 렌더)로 간다 */
  assert.equal(isBotUserAgent(WARM_USER_AGENT), false);
});

test("19 normalizeWarmPaths — 다른 오리진 · // · 상대 주소는 버리고 30곳에서 자른다", () => {
  const origin = "https://naezipnow.com";
  assert.deepEqual(
    normalizeWarmPaths(origin, ["/a", "/a", "//evil.com/x", "https://evil.com/", "b", "/c?x=1"]),
    ["/a", "/c?x=1"],
  );
  const many = Array.from({ length: 40 }, (_, i) => `/p${i}`);
  assert.equal(normalizeWarmPaths(origin, many).length, 30);
});

test("19 warmPages — 하나씩 · 간격 · 실패/시간 초과는 적고 계속 · 예산 넘으면 나머지 skipped", async () => {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let clock = 0;
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push(u);
    assert.equal((init?.headers as Record<string, string>)["user-agent"], WARM_USER_AGENT);
    assert.ok(init?.signal, "요청마다 시간 상한");
    clock += 100;
    if (u.endsWith("/boom")) throw new Error("connect ECONNREFUSED");
    if (u.endsWith("/slow")) throw Object.assign(new Error("aborted"), { name: "TimeoutError" });
    return new Response("<html>ok</html>", {
      status: u.endsWith("/missing") ? 404 : 200,
      headers: { "x-vercel-cache": u.endsWith("/") ? "HIT" : "REVALIDATED", age: "12" },
    });
  }) as typeof fetch;

  const s = await warmPages({
    origin: "https://naezipnow.com/",
    paths: ["/", "/boom", "/slow", "/missing", "/dong"],
    fetchImpl: fakeFetch,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
    spacingMs: 1_000,
    timeoutMs: 25_000,
    budgetMs: WARM_BUDGET_MS,
  });
  assert.deepEqual(calls, [
    "https://naezipnow.com/",
    "https://naezipnow.com/boom",
    "https://naezipnow.com/slow",
    "https://naezipnow.com/missing",
    "https://naezipnow.com/dong",
  ]);
  assert.deepEqual(sleeps, [1_000, 1_000, 1_000, 1_000], "첫 요청 앞에는 쉬지 않는다");
  assert.equal(s.attempted, 5);
  assert.equal(s.ok, 2);
  assert.equal(s.failed, 3);
  assert.deepEqual(s.cache, { HIT: 1, "-": 2, REVALIDATED: 2 });
  const byPath = Object.fromEntries(s.results.map((r) => [r.path, r]));
  assert.equal(byPath["/boom"].error, "connect ECONNREFUSED");
  assert.equal(byPath["/slow"].error, "timeout");
  assert.equal(byPath["/missing"].status, 404);
  assert.equal(byPath["/"].age, 12);
  assert.equal(byPath["/"].bytes, "<html>ok</html>".length);
  assert.deepEqual(s.skipped, []);

  /* 예산: 시작 뒤 남은 시간이 한 화면 상한보다 적으면 더 열지 않는다 */
  clock = 0;
  const s2 = await warmPages({
    origin: "https://naezipnow.com",
    paths: ["/a", "/b", "/c"],
    fetchImpl: (async () => {
      clock += 20_000;
      return new Response("x", { status: 200 });
    }) as typeof fetch,
    sleep: async () => {},
    now: () => clock,
    timeoutMs: 25_000,
    budgetMs: 50_000,
  });
  assert.equal(s2.attempted, 2);
  assert.deepEqual(s2.skipped, ["/c"]);
});

test("19 /api/cron/warm-pages — 크론 공용 인가 · 403 · 같은 오리진 고정 목록 · 일정에는 걸지 않는다", () => {
  const route = read("app/api/cron/warm-pages/route.ts");
  const code = strip(route);
  assert.match(code, /if \(!\(await authorizeCron\(req\)\)\) \{\s*return NextResponse\.json\(\{ error: "권한이 필요합니다\." \}, \{ status: 403 \}\);/);
  assert.match(code, /export const dynamic = "force-dynamic";/);
  assert.match(code, /export const maxDuration = 300;/);
  assert.match(code, /warmPages\(\{ origin: DEFAULT_DESKTOP_ORIGIN, paths: WARM_PAGE_PATHS \}\)/);
  assert.doesNotMatch(code, /searchParams/, "요청으로 주소를 받지 않는다");
  assert.ok(WARM_BUDGET_MS < 300_000);
  assert.doesNotMatch(read("vercel.json"), /warm-pages/, "일정 연결은 리드 몫");
});

/* ── 20. no-store 화면 → 캐시 가능 ─────────────────────────────────────── */
const revalidateOf = (src: string) => {
  const m = /export const revalidate = ([0-9_]+);/.exec(src);
  return m ? Number(m[1].replace(/_/g, "")) : null;
};

test("20 /data-sources — ISR 6시간 · force-dynamic 없음 · 상대 시각은 붙은 뒤 다시 센다 · CDN 눈금 = revalidate", () => {
  const page = read("app/data-sources/page.tsx");
  const code = strip(page);
  assert.doesNotMatch(code, /force-dynamic/);
  assert.equal(revalidateOf(code), 21_600);
  assert.doesNotMatch(code, /cookies\(|getUser|auth\(\)|searchParams/, "서버 렌더에 사용자별 값 없음");
  assert.match(code, /<FreshnessAge iso=\{f\.lastOkAt\} builtAt=\{now\} \/>/);
  const island = read("app/data-sources/FreshnessAge.tsx");
  assert.match(island, /^"use client";/);
  assert.match(island, /useState\(builtAt\)/, "첫 그림은 서버 시각 그대로(하이드레이션 불일치 없음)");
  assert.match(island, /setNow\(Math\.max\(Date\.now\(\), builtAt\)\)/);
  const rule = PUBLIC_CACHE_RULES.find((r) => r.path === "/data-sources");
  assert.equal(rule?.sMaxAge, 21_600);
  assert.match(publicDocumentCacheControl("/data-sources") ?? "", /^public, max-age=0, s-maxage=21600/);
});

test("20 /redev-list — ISR 기본 첫 쪽 + 클라이언트 조건(location.search · popstate · pushState) + /api/redev-list CDN 1시간", () => {
  const page = strip(read("app/redev-list/page.tsx"));
  assert.doesNotMatch(page, /force-dynamic|searchParams|getServiceSupabase/);
  assert.equal(revalidateOf(page), 21_600);
  assert.match(page, /loadNationalList\(parseNationalParams\(\{\}\)\), loadNationalSidos\(\)/);
  assert.match(page, /<RedevListClient initial=\{initial\} sidos=\{sidos\} \/>/);
  /* 기존 계약 그대로 — 색인 안 함 · 출처 · 탭 줄 · 폭 */
  assert.match(page, /noIndex: true/);
  assert.match(page, /<PageShell [^>]*column=\{960\}>/);

  const client = read("app/redev-list/RedevListClient.tsx");
  const cc = strip(client);
  assert.match(client, /^"use client";/);
  assert.doesNotMatch(cc, /useSearchParams/, "프리렌더 HTML 에서 목록이 사라진다");
  assert.match(cc, /new URLSearchParams\(search\)/);
  assert.match(cc, /window\.addEventListener\("popstate", read\)/);
  assert.match(cc, /window\.history\.pushState\(null, "", nationalHref\(p\)\)/);
  assert.match(cc, /fetch\(`\/api\/redev-list\$\{key\.slice\("\/redev-list"\.length\)\}`/);
  assert.match(cc, /import type \{ NationalListPayload \} from "@\/lib\/redevelopment\/national-list";/, "서버 모듈은 타입만");
  assert.doesNotMatch(cc, /import \{[^}]*\} from "@\/lib\/redevelopment\/national-list"/);
  assert.match(cc, /엑셀로 내려받기\(CSV\)/);

  const api = strip(read("app/api/redev-list/route.ts"));
  assert.match(api, /"Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400"/);
  assert.match(api, /if \(data\.state === "error"\) \{\s*return NextResponse\.json\(data, \{ status: 503, headers: \{ "Cache-Control": "no-store" \} \}\);/);

  const lib = strip(read("lib/redevelopment/national-list.ts"));
  assert.match(lib, /^import "server-only";/);
  assert.match(lib, /getReadOnlySupabase\(\)/, "요청 상한이 걸린 읽기 전용 클라이언트(빌드 prerender 가 DB 에 붙잡히지 않게)");
  assert.match(publicDocumentCacheControl("/redev-list") ?? "", /^public, max-age=0, s-maxage=21600/);
});

test("20 개인 화면은 그대로 — 결제 수단 · 노트 상세는 동적 · 공개 캐시 목록 밖", () => {
  assert.match(read("app/subscription/payment-methods/page.tsx"), /export const dynamic = "force-dynamic";/);
  assert.equal(publicDocumentCacheControl("/subscription/payment-methods"), null);
  assert.match(read("app/notes/[id]/(index)/page.tsx"), /export const dynamic = "force-dynamic";/);
  assert.equal(publicDocumentCacheControl("/notes/abc"), null);
});
