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
import {
  SUPPLY_FEATURED_QUARTERS,
  SUPPLY_FEATURED_ROWS,
  kstQuarterKey,
  slimSupplyForClient,
  supplyFeaturedCandidates,
  supplyQuarterOf,
} from "../../app/supply/supply-slim.ts";
import { toSupplyWire, type SupplyItemLike } from "../../lib/market/supply-wire.ts";
import { embedBeaconScript } from "../../app/embed/embed-beacon.ts";
import { ADSENSE_EXCLUDED_PATH_PREFIXES, isAdsExcludedPath } from "../../lib/ads/adsense-policy.ts";
import { buildAdSenseBootScript, pathExcluded } from "../../lib/ads/adsense-boot.ts";
import { runInNewContext } from "node:vm";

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

/* ── 21. 큰 HTML 줄이기 ─────────────────────────────────────────────────── */
test("21 /today — 서버 HTML 은 첫 화면(서울 · 순위 20 안)만 · 나머지는 /api/today-deals(CDN 1시간)에서 한 번", () => {
  const page = strip(read("app/today/page.tsx"));
  assert.match(page, /rows\.filter\(\(r\) => r\.kind === t\.kind && r\.area === "seoul" && r\.rank <= 20\)/);
  assert.doesNotMatch(page, /emptyAreas|emptyGus/, "다른 지역 · 구 묶음 빈 줄은 서버에서 그리지 않는다");
  assert.match(page, /export const revalidate = 3600;/);

  const tabs = strip(read("app/today/TodayTabs.tsx"));
  assert.match(tabs, /fetch\("\/api\/today-deals"\)/);
  assert.match(tabs, /const needsFull = area !== \(areas\[0\]\?\.area \?\? ""\) \|\| gu !== "all";/);
  assert.equal((tabs.match(/onPointerEnter=\{ensureFull\} onFocus=\{ensureFull\}/g) ?? []).length, 2, "지역 · 구 칩 줄에 손이 닿으면 미리");
  assert.match(tabs, /\{fullPanels \? \(\s*fullPanels\[t\.kind\]\s*\) : needsFull \? \(/);
  assert.match(tabs, /panels\[t\.kind\]/, "첫 화면은 서버 판 그대로(하이드레이션 일치)");
  assert.match(tabs, /import \{ toDealCardView, type DealCardRow \} from "@\/lib\/market\/deal-cards-view";/);
  assert.doesNotMatch(tabs, /from "@\/lib\/market\/deal-cards"/, "서버 로더(unstable_cache)는 클라이언트에 들이지 않는다");
  /* 받은 뒤의 판은 예전 서버 판과 같은 모양 — 지역 · 구 묶음 빈 줄(data-area · data-gu)까지 */
  assert.match(tabs, /data-area=\{a\.area\} data-gu=\{a\.area === "seoul" \? "all" : undefined\}/);
  assert.match(tabs, /data-area="seoul" data-gu=\{g\.gu\}/);

  const api = strip(read("app/api/today-deals/route.ts"));
  assert.match(api, /"Cache-Control": failed \? "no-store" : "public, s-maxage=3600, stale-while-revalidate=21600"/, "실패는 CDN 에 남기지 않는다");
  assert.match(api, /loadDealCards\(\)/);
});

test("21 /tx — 접힌 시/도 묶음은 링크만(펼치는 순간 칸으로) · 첫 묶음은 처음부터 칸", () => {
  const t = strip(read("app/tx/TxRegionGroups.tsx"));
  assert.match(t, /useState<ReadonlySet<number>>\(\(\) => new Set\(\[0\]\)\)/, "서버 · 첫 그림 모두 첫 묶음만 칸(하이드레이션 일치)");
  assert.match(t, /if \(e\.currentTarget\.open\) show\(gi\);/, "찾기 등으로 열려도 칸으로");
  assert.match(t, /<summary\s+onClick=\{\(\) => show\(gi\)\}/);
  assert.match(t, /\{!shown\.has\(gi\) \? \(/);
  assert.match(t, /<a key=\{slug\} href=\{`\/tx\/\$\{encodeURIComponent\(slug\)\}`\}>/, "접힌 묶음도 모든 지역 링크(크롤러 · JS 없는 환경)");
});

/* SupplyClient 의 "이번(다음) 분기 입주" 표 — 같은 규칙을 따로 옮긴 참조(supply-slim 을 쓰지 않는다):
   목록 순으로 분기 묶음 → 지금 분기, 없으면 그 뒤 첫 분기 → 앞 6줄 */
function referenceFeatured(items: readonly SupplyItemLike[], nowMs: number, region: string | null): number[] {
  const k = new Date(nowMs + 9 * 3600_000);
  const nowKey = `${k.getUTCFullYear()}-${Math.ceil((k.getUTCMonth() + 1) / 3)}`;
  const groups: { key: string; idx: number[] }[] = [];
  items.forEach((s, i) => {
    if (region && (s.region || "기타") !== region) return;
    const mo = Number(s.moveInYm.slice(4, 6));
    const valid = /^\d{6}$/.test(s.moveInYm) && mo >= 1 && mo <= 12;
    const key = valid ? `${s.moveInYm.slice(0, 4)}-${Math.ceil(mo / 3)}` : "unknown";
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, idx: [] }));
    g.idx.push(i);
  });
  let cur = groups.findIndex((g) => g.key === nowKey);
  if (cur < 0) cur = groups.findIndex((g) => g.key !== "unknown" && g.key > nowKey);
  return cur >= 0 ? groups[cur].idx.slice(0, 6) : [];
}

/** 입주월 오름차순(getSupplyAll 정렬) 시험 자료 — 지난 분기 · 이번 분기 6줄 초과 · 달이 잘못된 행 · 빈 지역(기타) · 이번 분기 없는 지역 */
function supplyFixture(): SupplyItemLike[] {
  const spec: [string, string, number][] = [
    ["202503", "서울", 3],
    ["202609", "서울", 2],
    ["202609", "경기", 1],
    ["202610", "서울", 4],
    ["202611", "경기", 2],
    ["202612", "서울", 5],
    ["202700", "강원", 1],
    ["202701", "서울", 3],
    ["202702", "경기", 7],
    ["202702", "", 1],
    ["202703", "강원", 2],
    ["202704", "서울", 2],
    ["202704", "강원", 1],
    ["202707", "부산", 4],
    ["202707", "서울", 1],
    ["202801", "부산", 2],
    ["202801", "서울", 1],
  ];
  const out: SupplyItemLike[] = [];
  for (const [ym, region, n] of spec) {
    for (let j = 0; j < n; j++) {
      out.push({
        moveInYm: ym,
        region,
        bizType: j % 2 ? "분양" : null,
        address: `${region || "어딘가"} ○○시 ○○동 ${ym}-${j} 외 12필지`,
        aptName: `${region || "기타"} ${ym} 단지 ${j}`,
        households: 100 + j,
      });
    }
  }
  return out;
}

test("21 /supply — 분기 키(한국 날짜) · 달이 잘못된 행은 표 밖", () => {
  assert.equal(kstQuarterKey(Date.UTC(2026, 11, 31, 14, 59, 59)), "2026-4");
  assert.equal(kstQuarterKey(Date.UTC(2026, 11, 31, 15, 0, 0)), "2027-1", "KST 1월 1일 0시");
  assert.equal(supplyQuarterOf("202612"), "2026-4");
  assert.equal(supplyQuarterOf("202701"), "2027-1");
  assert.equal(supplyQuarterOf("202700"), null);
  assert.equal(supplyQuarterOf(""), null);
});

test("21 /supply — 표에 오를 수 있는 행(지역마다 · 그린 시각과 다음 분기)만 단지명 · 주소 · 사업유형을 남긴다", () => {
  const items = supplyFixture();
  const built = Date.UTC(2026, 11, 7, 3); /* 2026-12-07 12:00 KST — 4분기 */
  const slim = slimSupplyForClient(items, built);
  const keep = supplyFeaturedCandidates(items, built);

  /* 행 수 · 순서 · 집계 값(입주월 · 지역 · 세대수)은 그대로 */
  assert.equal(slim.length, items.length);
  assert.deepEqual(
    slim.map((s) => [s.moveInYm, s.region, s.households]),
    items.map((s) => [s.moveInYm, s.region, s.households]),
  );

  /* 그린 시각 · 같은 분기 끝 · 다음 분기 첫 순간(KST 0시) · 다음 분기 끝에 화면이 고를 표 줄은 모두 온전하다 */
  const times = [built, Date.UTC(2026, 11, 31, 14, 59), Date.UTC(2026, 11, 31, 15, 0), Date.UTC(2027, 2, 31, 14, 59)];
  const scopes = [null, "서울", "경기", "강원", "부산", "기타"];
  for (const now of times) {
    for (const scope of scopes) {
      const fi = referenceFeatured(items, now, scope);
      /* 전국은 두 분기 모두 6줄이 넘친다 · 서울은 4분기만(1분기는 3줄) — 앞 6줄만 고르는 경계까지 본다 */
      if (scope === null || (scope === "서울" && now === built)) assert.equal(fi.length, SUPPLY_FEATURED_ROWS, `${scope} @${now}`);
      for (const i of fi) {
        assert.ok(keep.has(i), `${scope} @${now}: ${i}번 행`);
        assert.deepEqual(slim[i], items[i]);
      }
    }
  }
  /* 이번 분기가 없는 지역(부산)은 그 뒤 첫 분기 — 2027년 3분기 */
  assert.deepEqual(
    referenceFeatured(items, built, "부산").map((i) => items[i].moveInYm),
    ["202707", "202707", "202707", "202707"],
  );

  /* 그 밖의 행은 세 값이 비고, 지난 분기 · 달이 잘못된 행은 남기지 않는다 */
  items.forEach((s, i) => {
    if (keep.has(i)) return;
    assert.deepEqual([slim[i].aptName, slim[i].address, slim[i].bizType], [null, null, null], `${i}번 행`);
    const q = supplyQuarterOf(s.moveInYm);
    if (!q || q < "2026-4") assert.ok(!keep.has(i));
  });
  for (const i of keep) {
    const q = supplyQuarterOf(items[i].moveInYm);
    assert.ok(q !== null && q >= "2026-4", `${items[i].moveInYm} ${items[i].region}`);
  }
  /* 범위마다 두 분기 × 6줄을 넘지 않는다 */
  assert.ok(keep.size <= scopes.length * SUPPLY_FEATURED_QUARTERS * SUPPLY_FEATURED_ROWS);
  assert.ok(keep.size < items.length);

  /* 운영 규모(17개 시·도 × 24분기 × 3행 ≈ 1,200행) — 세 값을 남기는 행은 1할 안팎, 넘기는 바이트는 절반 아래 */
  const big: SupplyItemLike[] = [];
  for (let y = 2024; y <= 2029; y++) {
    for (let m = 1; m <= 12; m += 3) {
      for (let r = 0; r < 17; r++) {
        for (let j = 0; j < 3; j++) {
          big.push({
            moveInYm: `${y}${String(m).padStart(2, "0")}`,
            region: `시도${r}`,
            bizType: "분양",
            address: `시도${r} ○○군 ○○면 ○○리 산${j}번지 외 44필지`,
            aptName: `○○ 단지 ${y}-${m}-${r}-${j}`,
            households: 300 + j,
          });
        }
      }
    }
  }
  const bigKeep = supplyFeaturedCandidates(big, built);
  assert.ok(bigKeep.size <= 18 * SUPPLY_FEATURED_QUARTERS * SUPPLY_FEATURED_ROWS && bigKeep.size < big.length * 0.12, `${bigKeep.size}/${big.length}`);
  const before = Buffer.byteLength(JSON.stringify(toSupplyWire(big)));
  const after = Buffer.byteLength(JSON.stringify(toSupplyWire(slimSupplyForClient(big, built))));
  assert.ok(after < before * 0.5, `${after}/${before}`);
});

test("21 /supply 배선 — 서버는 slim 을 넘기고 클라이언트는 그린 시각 앞으로 돌아가지 않는다", () => {
  const page = strip(read("app/supply/page.tsx"));
  assert.match(page, /import \{ slimSupplyForClient \} from "\.\/supply-slim";/);
  assert.match(page, /const builtAtMs = Date\.now\(\);/);
  assert.match(page, /itemsWire=\{toSupplyWire\(slimSupplyForClient\(all\.items, builtAtMs\)\)\}/);
  assert.match(page, /builtAtMs=\{builtAtMs\}/);
  const client = strip(read("app/supply/SupplyClient.tsx"));
  assert.match(client, /setNowMs\(Math\.max\(Date\.now\(\), builtAtMs\)\)/);
  const slimSrc = strip(read("app/supply/supply-slim.ts"));
  assert.doesNotMatch(slimSrc, /server-only|supabase/, "순수 함수(클라이언트 · 테스트 공용)");
});

test("21 /glossary — 허브 DefinedTermSet 은 한 줄 요약(short) · 본문 정의(def)는 용어 화면 DefinedTerm 에만", () => {
  const hub = strip(read("app/glossary/page.tsx"));
  assert.match(hub, /name: t\.term,\s*description: t\.short,/);
  assert.doesNotMatch(hub, /t\.def\b/, "허브 HTML · RSC 에 정의 본문 108개를 두 번 싣지 않는다");
  const term = strip(read("app/glossary/[term]/page.tsx"));
  assert.match(
    term,
    /"@id": `https:\/\/naezipnow\.com\/glossary\/\$\{t\.slug\}`,\s*name: t\.term,\s*description: t\.def,/,
    "같은 @id 의 용어 화면이 정의 본문을 싣는다",
  );
});

/* ── 22. 모든 화면 첫 로드의 쓰지 않는 JS ─────────────────────────────────── */
test("22 web-vitals 는 표본 세션에서만 붙은 뒤에 받는다 — 정적 import 는 타입뿐 · 봇 · 표본 판정 뒤 · 실패는 삼킨다", () => {
  const src = read("app/components/WebVitalsReporter.tsx");
  const code = strip(src);
  assert.doesNotMatch(code, /^import \{[^}]*\} from "web-vitals(\/attribution)?";/m, "런타임 정적 import 없음(루트 레이아웃 묶음에 실리지 않게)");
  assert.match(code, /^import type \{[^}]*\} from "web-vitals\/attribution";/m);
  const effect = code.indexOf("useEffect(");
  const bot = code.indexOf("if (isBotBrowser()) return;", effect);
  const sampled = code.indexOf("if (!isSampledSession()) return;", effect);
  const lazy = code.indexOf('import("web-vitals/attribution")', effect);
  assert.ok(effect > 0 && bot > effect && sampled > bot && lazy > sampled, "봇 → 표본 → 그 뒤에만 받는다");
  assert.match(code, /\.then\(\(\{ onCLS, onFCP, onINP, onLCP, onTTFB \}\) => \{\s*onLCP\(one\);/);
  assert.match(code, /\}\)\s*\.catch\(\(\) => \{\s*\}\);/, "조각을 못 받으면 수집만 건너뛴다(unhandledrejection → 새로고침으로 번지지 않게)");
  /* 숨을 때 보내는 길(리스너)은 라이브러리를 기다리지 않는다 */
  assert.ok(code.indexOf('document.addEventListener("visibilitychange", onHide);') > lazy);
});

test("22 BasicInfoGate(모든 화면) — 작은 basic-gate 만 가져온다 · 규칙은 예전 경로에서도 그대로", async () => {
  const gate = strip(read("app/components/account/BasicInfoGate.tsx"));
  assert.match(gate, /import \{ BASIC_OK_KEY, isBasicGateExempt \} from "@\/lib\/account\/basic-gate";/);
  assert.doesNotMatch(gate, /useBasicInfoForm|BasicInfoFields|@\/lib\/account\/basic-info"/, "입력 칸 · 저장 훅 · 직업 목록이 루트 레이아웃 묶음에 딸려 오지 않는다");
  const small = read("lib/account/basic-gate.ts");
  assert.doesNotMatch(strip(small), /^import /m, "다른 모듈을 끌고 오지 않는다");

  const g = await import("../../lib/account/basic-gate.ts");
  const info = await import("../../lib/account/basic-info.ts");
  assert.equal(g.BASIC_OK_KEY, "nz_basic_ok", "이미 저장된 탭 표시와 같은 이름");
  assert.equal(info.isBasicGateExempt, g.isBasicGateExempt, "예전 경로(basic-info)는 같은 함수를 다시 내보낸다");
  assert.equal(info.BASIC_GATE_EXEMPT, g.BASIC_GATE_EXEMPT);
  for (const [p, want] of [
    ["/my/basic-info", true],
    ["/auth/callback", true],
    ["/legal/privacy", true],
    ["/api/me", true],
    ["/loginx", false],
    ["/", false],
    ["/my/settings", false],
  ] as const) {
    assert.equal(g.isBasicGateExempt(p), want, p);
  }
  assert.match(read("app/components/account/useBasicInfoForm.ts"), /import \{ BASIC_OK_KEY \} from "@\/lib\/account\/basic-gate";\s*[\s\S]*export \{ BASIC_OK_KEY \};/);
});

/* ── 30. /embed LCP ─────────────────────────────────────────────────────── */
test("30 임베드 셸 — 쿠키 동의 띠(운영 LCP 요소) · 띠 여백을 끄고 광고 표식(data-nz-noads) · 레이아웃은 Next 규격 export 만", () => {
  const layout = read("app/embed/layout.tsx");
  const code = strip(layout);
  assert.match(code, /<div data-nz-noads="" className="w-full bg-transparent p-2 sm:p-3">/);
  assert.match(code, /<style dangerouslySetInnerHTML=\{\{ __html: EMBED_SHELL_CSS \}\} \/>\s*\{children\}/, "카드보다 앞(띠는 루트 레이아웃에서 children 뒤)");
  const css = /const EMBED_SHELL_CSS = "([^"]+)";/.exec(code)?.[1] ?? "";
  assert.match(css, /\[data-consent-banner\]\{display:none!important\}/);
  assert.match(css, /body\.nz-consent-pad\{padding-bottom:0!important\}/);
  assert.doesNotMatch(code, /export const (?!metadata\b)/, "layout 파일의 다른 export 는 next build 타입 검사가 막는다");
  /* 고르는 이름이 실제로 그 자리에 있다 — 이름이 바뀌면 여기서 먼저 깨진다 */
  assert.match(read("components/consent/cookie-consent-banner.tsx"), /\n\s*data-consent-banner\n/);
  assert.match(read("app/globals.css"), /body\.nz-consent-pad \{\s*padding-bottom: 168px;/);
  assert.match(read("lib/ads/adsense-boot.ts"), /document\.querySelector\(\\?"\[data-nz-noads\]\\?"\)/);
});

test("30 애드센스 — /embed 는 경로로 제외(넓은 iframe 의 head 즉시 삽입까지) · 비슷한 이름은 그대로", () => {
  assert.ok((ADSENSE_EXCLUDED_PATH_PREFIXES as readonly string[]).includes("/embed"));
  for (const p of ["/embed/complex/abc", "/embed/region/11680", "/embed"]) {
    assert.equal(isAdsExcludedPath(p), true, p);
    assert.equal(pathExcluded(p, ADSENSE_EXCLUDED_PATH_PREFIXES), true, p);
  }
  assert.equal(isAdsExcludedPath("/embedded"), false);
  assert.equal(isAdsExcludedPath("/complex/abc"), false);
  assert.ok(buildAdSenseBootScript("ca-pub-test", ADSENSE_EXCLUDED_PATH_PREFIXES).includes('"/embed"'));
});

test("30 채택 비콘 — 카드 맨 끝 · load 뒤에 한 번 · 본문 {ref, kind} 그대로 · 참조 주소 없으면 보내지 않는다", async () => {
  const run = (kind: "complex" | "region", readyState: string, referrer: string) => {
    const calls: { url: string; blob: Blob }[] = [];
    const listeners: Record<string, () => void> = {};
    runInNewContext(embedBeaconScript(kind), {
      document: { referrer, readyState },
      navigator: { sendBeacon: (url: string, blob: Blob) => (calls.push({ url, blob }), true) },
      window: { addEventListener: (t: string, fn: () => void) => (listeners[t] = fn) },
      Blob,
      JSON,
    });
    return { calls, listeners };
  };
  const loading = run("complex", "loading", "https://blog.example.com/post/1");
  assert.equal(loading.calls.length, 0, "그리는 동안에는 보내지 않는다");
  loading.listeners.load();
  assert.equal(loading.calls.length, 1);
  assert.equal(loading.calls[0].url, "/api/embed/beacon");
  assert.deepEqual(JSON.parse(await loading.calls[0].blob.text()), { ref: "https://blog.example.com/post/1", kind: "complex" });
  assert.equal(loading.calls[0].blob.type, "application/json");

  const done = run("region", "complete", "https://cafe.example.com/a");
  assert.equal(done.calls.length, 1, "이미 load 가 지났으면 바로");
  assert.deepEqual(JSON.parse(await done.calls[0].blob.text()), { ref: "https://cafe.example.com/a", kind: "region" });
  assert.equal(run("complex", "complete", "").calls.length, 0, "직접 연 주소(참조 없음)는 세지 않는다");

  const cx = strip(read("app/embed/complex/[id]/page.tsx"));
  const rg = strip(read("app/embed/region/[id]/page.tsx"));
  for (const [src, kind, last] of [
    [cx, "complex", "국토교통부 실거래가(해제 신고 제외) 기준 · 매물 호가 아님"],
    [rg, "region", "<EmbedFullLink path={`/region/${id}`} kind=\"region\""],
  ] as const) {
    assert.equal((src.match(/<script/g) ?? []).length, 1, kind);
    assert.ok(src.indexOf(`embedBeaconScript("${kind}")`) > src.indexOf(last), `${kind}: 카드 글 뒤`);
    assert.doesNotMatch(src, /navigator\.sendBeacon/, "줄은 embed-beacon 한 곳");
  }
  assert.doesNotMatch(cx, /IntentLink|from "next\/link"/, "카드에 클라이언트 링크 없음(iframe 안 마우스마다 홈 RSC 미리 받기)");
});
