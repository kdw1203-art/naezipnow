/* [1222] 단지 상세(/complex/[id]) 몫 — 운영 오류 두 갈래 + 폰 하단 바.
 *   1  "단지 정보 조회 시간 초과 (4000ms)" 719건/7일 — 대표행 질의를 인덱스 키 순서 몇 줄로 · 공용 매매 행을 렌더 시작에 · 짧은 1·2차 ·
 *      둘 다 실패하면 공용 매매 행으로 화면을 세운다(404 로 위장하지 않는다)
 *   6  "… 렌더를 중단합니다"(곁다리 4/5 · 실거래) — 던지지 않고 그린다 · 그 판만 ISR 수명 2분(unstable_cache revalidate) ·
 *      noStore()/connection() 은 쓰지 않는다(런타임 정적 생성에서 500)
 *   24 폰 하단 — 떠 있는 유리 단추 셋 + 파란 노트 쓰기(두 겹) → 판 하나 · 왼쪽 아이콘 단추 · 오른쪽 노트 쓰기 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pickBaseSample, getComplexBaseFromSharedTrades } from "../../lib/complex/complex-store";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const between = (s: string, a: string, b: string) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a) + a.length));
const D = "app/complex/[id]";
const page = strip(read(`${D}/page.tsx`));
const store = strip(read("lib/complex/complex-store.ts"));
const life = strip(read("lib/complex/degraded-page-life.ts"));

test("1 · 대표행 질의 — 인덱스 키 순서(contract_ym DESC) 몇 줄 · Top-N 정렬(build_year) 없음", () => {
  const fn = between(store, "export async function getComplexBaseById(", "const BASE_SAMPLE_ROWS");
  /* [1253 · 3] 질의 본문은 queryBaseSample 로 떼어 교차 요청 캐시(baseSampleCached)로 감쌌다 — 상한은 기다림을 끊는다(raceAbort) */
  const q = between(store, "async function queryBaseSample(", "const baseSampleCached");
  assert.match(q, /\.order\("contract_ym", \{ ascending: false \}\)\s*\.limit\(BASE_SAMPLE_ROWS\);/);
  assert.doesNotMatch(q, /\.order\("build_year"/, "단지 매매 전부를 읽어 정렬하던 꼴 없음");
  assert.doesNotMatch(fn, /\.order\("build_year"/);
  assert.match(fn, /raceAbort\(baseSampleCached\(dec\.region, dec\.name\), signal\)/, "상한이 끝나면 기다림을 끊는다");
  assert.match(store, /const BASE_SAMPLE_ROWS = 8;/);
  assert.match(fn, /return toComplexRow\(dec\.region, dec\.name, pickBaseSample\(rows\)\);/);
});

test("1 · pickBaseSample — 준공년 = 최댓값 · 주소 = 앞에서 처음 나온 값 · 없으면 null(지어내지 않는다)", () => {
  assert.deepEqual(
    pickBaseSample([
      { address: null, build_year: 2008 },
      { address: "송파구 가락동 913", build_year: 2018 },
      { address: "송파구 가락동 999", build_year: null },
    ]),
    { address: "송파구 가락동 913", build_year: 2018 },
  );
  assert.deepEqual(pickBaseSample([{ address: "  ", build_year: null }]), { address: null, build_year: null });
  assert.deepEqual(pickBaseSample([]), { address: null, build_year: null });
});

test("1 · 폴백 — kapt · 해독 안 되는 id 는 판단 불가(null · DB 왕복 없음) · 0건도 null(부르는 쪽이 원래 오류를 던진다)", async () => {
  assert.equal(await getComplexBaseFromSharedTrades("kapt.A10027336"), null);
  assert.equal(await getComplexBaseFromSharedTrades(""), null);
  const fn = between(store, "export async function getComplexBaseFromSharedTrades(", "\n}\n");
  assert.match(fn, /await loadTradeRowsShared\(parsed\.region, parsed\.name\)/, "단지 화면이 어차피 읽는 공용 행(React cache)");
  assert.match(fn, /if \(rows\.length === 0\) return null;/);
});

test("1 · 대표행 상한 — 4초 → 2.5초(1·2차) · 공용 매매 행을 렌더 시작에 · 끝내 실패면 폴백, 행이 없으면 원래 오류", () => {
  assert.match(page, /const COMPLEX_ROW_TIMEOUT_MS = 2_500;/);
  assert.match(page, /const COMPLEX_ROW_RETRY_TIMEOUT_MS = 2_500;/);
  assert.match(page, /const COMPLEX_BASE_FALLBACK_WAIT_MS = 3_000;/);
  const base = between(page, "const loadComplexBase = cache(", "const COMPLEX_ENRICH_TIMEOUT_MS");
  /* 시작에 띄우는 키 = loadView 의 loadTxHistory(row.canonical_id, TX_HISTORY_MONTHS) 와 같은 값 → React cache 로 합쳐진다 */
  const prefetch = base.indexOf("void loadTxHistory(encodeComplexId(named.region, named.name), TX_HISTORY_MONTHS)");
  assert.ok(prefetch > 0 && prefetch < base.indexOf("getComplexBaseById(id, signal)"), "대표행보다 먼저 띄운다");
  assert.equal((base.match(/return baseFallbackOrThrow\(id, (first|second)\);/g) ?? []).length, 2, "재시도 생략 · 2차 실패 두 곳");
  assert.doesNotMatch(base, /throw (first|second);/, "대표행 실패를 곧장 오류 화면으로 올리지 않는다");
  const fb = between(page, "async function baseFallbackOrThrow(", "const loadComplexBase = cache(");
  assert.match(fb, /Promise\.race\(\[getComplexBaseFromSharedTrades\(id\), timer\.expired\]\)/);
  assert.match(fb, /if \(!row\) throw cause;/, "판단 불가면 예전처럼 던진다 — null(404)로 바꾸지 않는다");
  assert.match(fb, /fallbackBaseRows\.add\(row\);/);
  /* 폴백 판도 짧은 수명 */
  assert.match(page, /\.\.\.\(fallbackBaseRows\.has\(base\) \? \["대표행 폴백"\] : \[\]\)/);
});

test("6 · loadView — 던지지 않는다 · 실패한 칸이 있는 판만 수명 2분 · 정상 판은 손대지 않는다", () => {
  const view = between(page, "async function loadView(", "function tradeDeltaViews(");
  assert.doesNotMatch(view, /throw new Error\(/);
  assert.doesNotMatch(view, /렌더를 중단합니다/);
  assert.match(view, /const sideCollapsed = sideFailures >= SIDE_FAILURE_ABORT_THRESHOLD;/);
  assert.match(view, /\.\.\.loadFailures\.map\(\(f\) => `\$\{f\} 실패`\),/);
  const call = view.indexOf("if (degradedReasons.length > 0) await shortenComplexPageLife(id, degradedReasons);");
  assert.ok(call > view.indexOf('if (!listingsR.ok) loadFailures.push("매물");') && call < view.indexOf("return toView("));
  /* 실패 칸의 문구는 "없음"이 아니라 "잠시 후 다시"(toView) */
  assert.match(page, /"실거래 불러오기 실패 · 잠시 후 다시"/);
  assert.match(page, /"매물 정보 불러오기 실패 · 잠시 후 다시"/);
  /* 라우트 수명 · 정적 분류 그대로 */
  assert.match(page, /export const revalidate = 2_592_000;/);
  assert.match(page, /export function generateStaticParams\(\): \{ id: string \}\[\] \{\s*return \[\];/);
});

test("6 · 메타데이터 — 실거래를 못 읽어도 던지지 않는다 · '실거래 없음'으로 단정하지 않는다 · 색인 여부 유지 · 같은 수명 장치", () => {
  const meta = between(page, "export async function generateMetadata", "export default async function");
  assert.match(meta, /const txUnknown = txMeta === null;/);
  assert.match(meta, /if \(txUnknown\) \{\s*price = "실거래가";\s*await shortenComplexPageLife\(id, \["메타데이터 실거래 실패"\]\);/);
  assert.match(meta, /const hasSubstance = txUnknown \|\| \(tx\.length > 0 && complexPageIndexable\(windowDeals, n12\)\);/);
});

test("6 · 수명 장치 — unstable_cache revalidate(최솟값 규칙) · noStore()/connection()/revalidatePath 를 쓰지 않는다 · 실패는 삼킨다", () => {
  assert.match(life, /^import "server-only";/);
  assert.match(life, /export const DEGRADED_PAGE_REVALIDATE_S = 120;/);
  assert.match(
    life,
    /unstable_cache\(async \(\) => 1, \["cx-degraded-life-v1"\], \{\s*revalidate: DEGRADED_PAGE_REVALIDATE_S,\s*\}\)/,
  );
  assert.doesNotMatch(life, /unstable_noStore|connection\(|revalidatePath|revalidateTag/);
  assert.match(life, /try \{\s*await readDegradedLifeMarker\(\);\s*\} catch/);
  /* 이 판단의 근거(Next 15.5 소스) — 런타임 정적 생성에서 동적 API 는 500("static to dynamic at runtime") */
  assert.match(read("lib/complex/degraded-page-life.ts"), /Page changed from static to dynamic at runtime/);
  for (const f of [`${D}/page.tsx`, `${D}/section-loaders.ts`]) {
    assert.doesNotMatch(strip(read(f)), /unstable_noStore\(|await connection\(/, `${f} — 동적 API 없음`);
  }
});

test("24 · 폰 하단 바 — 판 하나(유리 · 그림자 한 번) · 왼쪽 아이콘 단추 · 오른쪽 노트 쓰기 · 행동 · 이름 그대로", () => {
  const bar = strip(read(`${D}/MobileActionBar.tsx`));
  const row = bar.slice(bar.indexOf('aria-label="단지 빠른 행동"'));
  assert.equal((row.match(/\bglass\b/g) ?? []).length, 1, "유리판은 바 전체에 한 번");
  assert.equal((row.match(/shadow-\[var\(--shadow-md\)\]/g) ?? []).length, 1, "그림자도 한 번");
  /* 순서: 관심 → 호가 → AI → 노트 쓰기(오른쪽 · 남은 폭) */
  const at = (n: string) => row.indexOf(n);
  assert.ok(at("<WatchlistButton") < at('aria-label="호가 점검"'));
  assert.ok(at('aria-label="호가 점검"') < at('aria-label="AI 분석"'));
  /* [1254 · 1] 담기 전에는 왼쪽 첫 칸이 노트 아이콘(href={noteHref})이라 채움 노트 쓰기는 마지막 noteHref */
  assert.ok(at('aria-label="AI 분석"') < row.lastIndexOf("href={noteHref}"));
  assert.match(row, /btn-primary press ml-1 inline-flex h-11 min-w-0 flex-1 /);
  assert.equal((bar.match(/\bbtn-primary\b/g) ?? []).length, 1, "채움 하나");
  /* 행동 · 주소 그대로 */
  assert.match(row, /<a href=\{askingHref\} className=\{icon\} aria-label="호가 점검" title="호가 점검">/);
  assert.match(row, /<Link href=\{analysisHref\} className=\{icon\} aria-label="AI 분석" title="AI 분석">/);
  assert.match(row, /variant="bar"/);
  /* 단추 44px(탭 영역) · 단추마다 따로 뜬 판 없음 */
  assert.match(bar, /const icon =\s*"press inline-flex h-11 min-w-11 /);
  assert.doesNotMatch(bar.slice(bar.indexOf("const icon ="), bar.indexOf("return (", bar.indexOf("const icon ="))), /glass|shadow/);
  const hub = strip(read(`${D}/hub-client.tsx`));
  const v = between(hub, 'if (variant !== "default") {', "return (\n    <button");
  assert.match(v, /bar \? "h-11 min-w-11 flex-col gap-0\.5 rounded-xl px-1\.5"/);
  assert.doesNotMatch(v, /glass/);
  assert.match(v, /aria-label=\{watching \? "관심 단지에서 빼기" : "관심 단지로 저장"\}/);
  /* 클라이언트 무게 — 지연 청크 그대로(라우트 번들 밖) */
  assert.match(strip(read(`${D}/MobileActionBarLazy.tsx`)), /nextDynamic\(\(\) => import\("\.\/MobileActionBar"\)/);
});

test("[1222 · 6] ISR 수명 게이트 — 부분 렌더 전용 2분 캐시는 ALLOW 에 이유와 함께(배포 빌드가 이걸로 멈췄다)", () => {
  const g = readFileSync("scripts/check-isr-ttl.mjs", "utf8");
  assert.match(g, /"complex\/\[id\]\|cx-degraded-life-v1": "[^"]+"/);
  assert.match(readFileSync("lib/complex/degraded-page-life.ts", "utf8"), /cx-degraded-life-v1/);
});
