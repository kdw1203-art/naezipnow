/* [1230 · A] 오류 · 안정성 12건 — 순수 함수는 실제 코드를 부르고, 화면 · 로더는 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RangeOverflowError, lastPageFor, rangeOverflowTotal, throwListError } from "../../lib/supabase/pg-error";
import { normalizeRoutePath } from "../../lib/client/route-path-norm";
import { reportSlugMayHaveData } from "../../lib/region/monthly-report";
import { chunkReloadStarted } from "../../lib/client/error-report";

const ROOT = new URL("../../", import.meta.url);
const raw = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const code = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("[1230 · A1·A12] 쪽 번호가 끝을 넘으면(416) 오류가 아니라 마지막 쪽", () => {
  const e416 = {
    code: "PGRST103",
    message: "Requested range not satisfiable",
    details: "An offset of 99999999 was requested, but there are only 37 rows.",
  };
  assert.equal(rangeOverflowTotal(e416), 37);
  assert.equal(rangeOverflowTotal({ message: "Requested range not satisfiable" }), 0, "details 가 없으면 0");
  assert.equal(rangeOverflowTotal({ code: "57014", message: "canceling statement due to statement timeout" }), null);
  assert.equal(rangeOverflowTotal(null), null);
  assert.equal(lastPageFor(37, 20), 2);
  assert.equal(lastPageFor(40, 20), 2);
  assert.equal(lastPageFor(0, 20), 1);
  assert.throws(() => throwListError(e416), (e: unknown) => e instanceof RangeOverflowError && e.total === 37);
  assert.throws(() => throwListError({ message: "boom" }), (e: unknown) => e instanceof Error && !(e instanceof RangeOverflowError));
  /* [1253 · 20] 전국 정비구역 목록 읽기는 화면(ISR)과 /api/redev-list 가 같이 쓰도록 lib 로 옮겼다 */
  for (const p of ["lib/redevelopment/national-list.ts", "app/board/page.tsx"]) {
    const src = code(p);
    assert.match(src, /throwListError\(/, p);
    assert.match(src, /e instanceof RangeOverflowError/, p);
    assert.match(src, /if \(last < p\.page\) return load\(\{ \.\.\.p, page: last \}\)/, `${p} — 한 번만 다시(무한 반복 없음)`);
  }
});

test("[1230 · A2] 브리핑 대표행 — 2.5초 · 1회 재시도 · 공용 매매 행 폴백(page.tsx 와 같은 판단)", () => {
  const src = code("app/complex/[id]/brief/load.ts");
  assert.match(src, /const ROW_TIMEOUT_MS = 2_500;/);
  assert.match(src, /getComplexBaseFromSharedTrades\(id\)/);
  assert.match(src, /if \(!row\) throw cause;/, "폴백도 없으면 원래 오류(404 위장 금지)");
  assert.match(src, /const base = await loadBase\(id\);/);
});

test("[1230 · A3] 전월세 수익률 RPC — 3초에 끊고 · 마지막 정상본 · 시간 초과는 warn", () => {
  const src = code("lib/market/rent-yield.ts");
  assert.match(src, /RENT_YIELD_RPC_TIMEOUT_MS = 3_000/);
  assert.match(src, /\.abortSignal\(AbortSignal\.timeout\(RENT_YIELD_RPC_TIMEOUT_MS\)\)/);
  assert.match(src, /if \(lastGoodRentYieldRows\)/);
  assert.match(src, /isExpectedRentYieldFailure\(error\)\) logger\.warnSampled/);
});

test("[1230 · A4] 지역 화면 — 지수 · 전세가율 한 번의 왕복 · 예산 초과는 warn", () => {
  const page = code("app/region/[id]/page.tsx");
  assert.match(page, /getRegionSeriesByMetrics\(id, \["sale_index", "jeonse_ratio"\] as const, "monthly", 24, budget\.signal\)/);
  assert.doesNotMatch(page, /getRegionSeries\(id, "jeonse_ratio"/, "전세가율 따로 묻지 않는다");
  assert.match(page, /if \(budget\.signal\.aborted\) logger\.warn\(`\[\/region\/\$\{id\}\] 전세가율 시계열 예산 초과로 접음/);
  const store = code("lib/market/store.ts");
  assert.match(store, /export async function getRegionSeriesByMetrics/);
  assert.match(store, /\.in\("metric", \[\.\.\.metrics\]\)/);
});

test("[1230 · A5] 신호 묶음 — 실패한 갈래만 1회 재시도", () => {
  const src = code("lib/signals/load.ts");
  assert.match(src, /again\(\(\) => readBuySuperiority\(/);
  assert.match(src, /again\(\(\) => readRegionNews\(/);
  assert.match(src, /again\(\(\) => readRegionVolume\(/);
  assert.match(src, /SIGNAL_RETRY_DELAY_MS = 400/);
});

test("[1230 · A6] 운영 신선도 — 실거래 행 수는 추정 · 행 수만 못 세면 나머지는 살린다", () => {
  const src = code("lib/admin/data-freshness.ts");
  assert.match(src, /count: spec\.estimateRows \? "estimated" : "exact"/);
  assert.match(src, /estimateRows: true,/);
  assert.doesNotMatch(src, /throw new Error\(`\$\{spec\.table\} 행 수 집계 실패/);
});

test("[1230 · A7] 청크 실패 — 새로고침을 건 오류는 보고하지 않는다 · 판정은 공용", () => {
  assert.ok(chunkReloadStarted instanceof WeakSet);
  for (const p of ["app/error.tsx", "app/global-error.tsx"]) {
    const src = code(p);
    assert.match(src, /if \(!isChunkLoadFailure\(error\?\.message, error\?\.name\)\) return;/, p);
    assert.match(src, /chunkReloadStarted\.add\(error\);/, p);
    assert.match(src, /if \(chunkReloadStarted\.has\(error\)\) return;/, p);
  }
  assert.match(code("app/components/AreaError.tsx"), /if \(chunkReloadStarted\.has\(error\)\) return;/);
  const rep = code("app/components/ClientErrorReporter.tsx");
  assert.match(rep, /if \(maybeReload\(\{ message: e\.message, name: e\.error\?\.name \}\)\) return;/);
  assert.match(rep, /return reloadOnceOnChunkFailure\(err\);/);
});

test("[1230 · A8] 공개 API — offset 이 끝을 넘으면 503 이 아니라 빈 쪽", () => {
  const src = code("lib/api/public-aggregates.ts");
  assert.match(src, /const overflowTotal = rangeOverflowTotal\(error\);/);
  assert.match(src, /if \(overflowTotal != null\) return \{ rows: \[\], total:/);
});

test("[1230 · A9] 홈 하이드레이션 — usePathname 의 \"/index\" 를 \"/\" 로", () => {
  assert.equal(normalizeRoutePath("/index"), "/");
  assert.equal(normalizeRoutePath("/index/"), "/");
  assert.equal(normalizeRoutePath("/"), "/");
  assert.equal(normalizeRoutePath("/notes"), "/notes");
  assert.equal(normalizeRoutePath("/index/x"), "/index/x");
  for (const f of ["Header", "TabBar", "DesktopSideNav", "MobileMenu", "HeaderAuth", "BackToTop", "OneLineFit", "AdSenseLoader", "ads/SideRailGate", "ads/AdSenseUnit", "ads/AdZoneUnit", "motion/PullToRefresh"]) {
    const src = code(`app/components/${f}.tsx`);
    assert.match(src, /useRoutePath\(\)/, f);
    assert.doesNotMatch(src, /usePathname\(\)/, `${f} — 껍데기는 같은 경로를 본다`);
  }
});

test("[1230 · A10] 사이트맵 — 실거래 적재 전 달의 리포트(404)는 싣지 않는다", () => {
  assert.equal(reportSlugMayHaveData("2026-11", "202610"), false);
  assert.equal(reportSlugMayHaveData("2026-10", "202610"), true);
  assert.equal(reportSlugMayHaveData("2026-06", "202611"), true);
  assert.equal(reportSlugMayHaveData("2026-11", null), true, "모르면 예전처럼");
  assert.equal(reportSlugMayHaveData("2026-11", "bad"), true);
  const src = code("lib/seo/build-sitemap.ts");
  assert.match(src, /if \(!reportSlugMayHaveData\(slug, latestTxYm\)\) continue;/);
});

test("[1230 · A11] 루트 꾸밈 섬 — 조각을 못 받아도 사이트 전체가 오류 화면이 되지 않는다", () => {
  const src = code("app/components/ConditionalIslands.tsx");
  assert.match(src, /function softIsland/);
  assert.match(src, /\.catch\(\(\): ComponentType<P> => \(\) => null\)/);
  assert.equal((src.match(/nextDynamic\(\s*softIsland\(/g) ?? []).length, 4, "넷 다");
});

test("[1230 · 마무리] 최근 실거래 접힘 머리 — › 는 늘 오른쪽 끝(머리만 줄 안에서 접힘)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync("app/complex/[id]/RecentDealsTable.tsx", "utf8");
  assert.match(src, /<summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2/);
  assert.match(src, /<span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">\{head\}<\/span>/);
  assert.match(src, /className="shrink-0 t-body text-text-3 transition-transform group-open:rotate-90"/);
});
