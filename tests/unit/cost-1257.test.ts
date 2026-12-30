/* [1257] 소유자 2026-12-27 "사용량이 많아서 비용이 추가로 나오고 있어 최적화를 통해 비용을 절감시켜줘".
 *  실측(Vercel 청구 11-25~12-26 · 배포 목록):
 *   ① main 커밋 하나에 운영 배포가 두 번 — Git 연동(source git, Vercel 빌드 머신 192s) + 9분 뒤 deploy.yml(source cli, prebuilt).
 *      같은 SHA 를 두 번 올려 Vercel 빌드 CPU 를 따로 쓰고, 배포마다 비워지는 ISR 캐시를 두 번 다시 채웠다.
 *      빌드가 몰린 주(12-02~09)에 ISR 쓰기 · 원본 전송도 가장 컸다.
 *   ② Vercel Web Analytics 는 이벤트마다 요금 — 같은 페이지뷰를 GA4 와 1st-party TrafficRecorder 가 이미 모은다.
 *  여기서는 그 두 결정을 잠근다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");

test("[1257 · 1] main 은 Git 연동으로 배포하지 않는다 — 운영 배포는 deploy.yml 한 곳", () => {
  const v = JSON.parse(read("vercel.json")) as { git?: { deploymentEnabled?: Record<string, boolean> | boolean } };
  const de = v.git?.deploymentEnabled;
  assert.ok(de && typeof de === "object", "git.deploymentEnabled 는 브랜치별 객체(미리보기는 계속 켜 둔다)");
  assert.equal((de as Record<string, boolean>).main, false, "main 의 Git 연동 배포 끔");

  /* 대신 deploy.yml 이 운영으로 올려야 한다 — 이게 빠지면 운영 배포가 멈춘다. [1259] 푸시마다가 아니라 하루 한 번(cost-1259 가 잠근다) */
  const wf = read(".github/workflows/deploy.yml");
  assert.match(wf, /schedule:\s*\n(?:\s*#.*\n)*\s*- cron: "7 18 \* \* \*"/, "매일 실행");
  assert.match(wf, /vercel build \$\{\{ github\.ref_name == 'main' && '--prod'/, "운영 빌드");
  assert.match(wf, /vercel deploy --prebuilt[^\n]*'--prod'/, "운영 배포");
});

test("[1257 · 2] Vercel Web Analytics 컴포넌트 없음 — GA4 · TrafficRecorder 는 그대로", () => {
  const src = strip(read("app/layout.tsx"));
  assert.doesNotMatch(src, /@vercel\/analytics/, "import 없음");
  assert.doesNotMatch(src, /<Analytics\s*\/>/, "컴포넌트 없음");
  assert.match(src, /<Ga4GtagLoader\s*\/>/, "GA4 유지");
  assert.match(src, /<TrafficRecorder\s*\/>/, "1st-party 페이지뷰 유지");
});

/* ── [1257 · 3] 실거래 적재 — 바뀐 단지만 비운다(경로 상한 1,200곳 · 넘친 단지만 묶음 태그) ─────────────
 *  운영 실측(12-09 · 12-13 · 12-17 09:40 적재): 바뀐 단지 845 · 925 · 1,137곳이 예전 상한(단지 500곳)을 넘자
 *  건드린 단지 **전부의** 묶음 태그가 그 지역 단지 화면 1,967 · 4,279 · 2,139쪽을 비웠다(바뀐 단지의 2~4.6배).
 *  비워진 화면은 크롤러가 올 때마다 다시 그려진다 — 렌더 한 번에 HTML 222KB + RSC 112KB 를 ISR 에 쓴다. */
test("[1257 · 3] 단지 사본 경로 — 허브 정규 주소 · 임베드 두 표기만(308 주소 /complex/{순수 id} 는 없다)", async () => {
  const { complexCachePathsFromNames, complexCacheIdsFromNames } = await import("../../lib/complex/complex-cache-paths.ts");
  const { complexHrefFromNames } = await import("../../lib/seo/complex-slug.ts");
  const [decorated, pure] = complexCacheIdsFromNames("서울 강남구", "은마");
  assert.ok(decorated && pure && decorated !== pure, "장식 · 순수 id 가 다르다");
  const paths = complexCachePathsFromNames("서울 강남구", "은마");
  assert.deepEqual(paths, [`/complex/${decorated}`, `/embed/complex/${pure}`, `/embed/complex/${decorated}`]);
  assert.equal(paths[0], complexHrefFromNames("서울 강남구", "은마"), "허브 경로 = 사이트맵 · canonical 문자열");
  assert.ok(!paths.includes(`/complex/${pure}`), "308 주소는 ISR 사본이 없다 — 비울 필요 없음");
  assert.equal(new Set(paths).size, paths.length, "중복 없음");
  assert.deepEqual(complexCachePathsFromNames("서울 강남구", ""), [], "이름이 비면 경로 없음");
  assert.deepEqual(complexCachePathsFromNames(null, "은마"), [], "지역이 비면 경로 없음");
});

test("[1257 · 3] 적재가 건드린 단지 → 경로 상한 안은 경로로, 넘친 단지만 따로(묶음 태그 대상)", async () => {
  const { planTouchedComplexInvalidation, complexCachePathsFromNames } = await import("../../lib/complex/complex-cache-paths.ts");
  const touched = Array.from({ length: 5 }, (_, i) => ({ region: "서울 송파구", name: `단지${i}` }));
  const all = planTouchedComplexInvalidation(touched, 3_600);
  assert.equal(all.overflow.length, 0);
  assert.deepEqual(all.paths, touched.flatMap((c) => complexCachePathsFromNames(c.region, c.name)));

  /* 단지당 3경로 — 상한 7 이면 앞의 2곳(6경로)만 경로로, 나머지 3곳은 넘침 */
  const cut = planTouchedComplexInvalidation(touched, 7);
  assert.equal(cut.paths.length, 6);
  assert.deepEqual(cut.overflow, touched.slice(2), "넘친 단지는 적재 순서 그대로");
  /* 이름이 빈 단지는 어느 쪽에도 넣지 않는다 */
  const blank = planTouchedComplexInvalidation([{ region: "서울 송파구", name: " " }, ...touched.slice(0, 1)], 3);
  assert.equal(blank.paths.length, 3);
  assert.equal(blank.overflow.length, 0);
  assert.equal(planTouchedComplexInvalidation(touched, 0).overflow.length, 5, "상한 0 → 전부 태그로");
});

test("[1257 · 3] 실거래 적재 크론 — 경로 상한 3,600(단지 1,200곳) · 태그는 넘친 단지만(목록이 잘린 날만 전부)", () => {
  const route = strip(read("app/api/cron/molit-transactions-ingest/route.ts"));
  assert.match(route, /const TOUCHED_COMPLEX_PATH_BUDGET = 3_600;/);
  assert.match(route, /const \{ paths, overflow \} = planTouchedComplexInvalidation\(result\.touchedComplexes, TOUCHED_COMPLEX_PATH_BUDGET\);/);
  assert.match(route, /invalidatePathList\(paths, \{ budget: TOUCHED_COMPLEX_PATH_BUDGET, label: "complex" \}\)/);
  assert.match(route, /complexInvalidationTagsFor\(result\.touchedTruncated \? result\.touchedComplexes : overflow\)/);
  /* 예전 길 — 단지당 4경로(그중 /complex/{순수 id} 는 헛것) · 상한을 넘으면 건드린 단지 전부의 묶음 태그 */
  assert.doesNotMatch(route, /invalidateComplexIds\(/);
  assert.doesNotMatch(route, /if \(stats\.truncated \|\| result\.touchedTruncated\)/);
  /* 운영 하루 가장 많은 슬라이스(1,137곳)도 경로만으로 끝나는 상한 · 적재 목록 상한(2,000곳)보다 작다 */
  const budget = 3_600 / 3;
  assert.ok(budget >= 1_137 && budget < 2_000);
});

/* ── [1257 · 4] 구역 상세(/redevelopment/[id] · 1,001쪽)는 적재마다 비우지 않는다 ─────────────
 *  실거래 적재(바뀐 행이 있을 때마다) · 뉴스 적재(하루 3슬롯 + 글 크론 3곳)가 모두 이 라우트를 통째로 비워
 *  하루 6~10번 1,001쪽이 다시 그려졌다. 그 칸들이 읽는 집계 뷰는 집계 갱신 뒤에야 바뀐다 — 집계 갱신 직후 비움은 그대로. */
test("[1257 · 4] SOURCE_MAP — 실거래 · 뉴스 적재는 구역 상세를 비우지 않는다 · 집계 갱신 뒤 비움은 유지", () => {
  const inv = strip(read("lib/cache/invalidate.ts"));
  const molit = inv.slice(inv.indexOf("molit: {"), inv.indexOf("reb: {"));
  const news = inv.slice(inv.indexOf("news: {"), inv.indexOf("onbid: {"));
  assert.ok(molit.length > 0 && news.length > 0, "SOURCE_MAP 구획을 찾았다");
  assert.doesNotMatch(molit, /\/redevelopment\/\[id\]/);
  assert.doesNotMatch(news, /\/redevelopment\/\[id\]/);
  /* 목록(/redevelopment)은 뉴스 적재가 계속 비운다 — 한 장이다 */
  assert.match(news, /"\/redevelopment"/);
  const market = strip(read("lib/region/invalidate-market.ts"));
  assert.match(market, /for \(const route of \["\/analysis\/ai\/\[tool\]", "\/reports\/season\/\[slug\]", "\/redevelopment\/\[id\]"\]\) \{/);
  /* 화면 수명 하루 — 비움을 놓쳐도 하루 안에 따라온다 */
  assert.match(read("app/redevelopment/[id]/page.tsx"), /export const revalidate = 86_?400;/);
});

test("[1258 · 2] 지역 탭 탐침 — 전역 \"market\" 태그 없음 · 지역 탭 화면도 빌드 게이트가 전역 태그를 막는다", () => {
  const any = readFileSync("lib/rent/any-rows.ts", "utf8");
  assert.doesNotMatch(any, /CACHE_TAGS\.market/, "탐침이 지역 화면 844쪽에 전역 태그를 붙이지 않는다");
  assert.match(any, /tags: \[NONAPT_RENT_PROBE_TAG\]/, "붙는 태그는 이 탐침 전용 하나");
  const gate = readFileSync("scripts/check-isr-ttl.mjs", "utf8");
  for (const r of ["tx/[region]", "region/[id]", "imjang/[slug]"]) assert.ok(gate.includes(`"${r}"`) && /NO_GLOBAL_TAGS = new Set\([^)]*imjang/.test(gate), r);
});

test("[1258 · 1] 단지 화면 수명 30일 — 화면과 그 화면이 읽는 데이터 캐시가 같은 수명", () => {
  assert.match(readFileSync("app/complex/[id]/page.tsx", "utf8"), /export const revalidate = 2_592_000;/);
  assert.match(readFileSync("lib/complex/complex-store.ts", "utf8"), /const COMPLEX_DATA_CACHE_S = 2_592_000;/);
  const board = readFileSync("lib/newui/board-posts.ts", "utf8");
  assert.match(board, /\["related-town-posts-30d-v1"\],\s*\{ revalidate: 2_592_000 \}/);
  assert.match(board, /\["related-town-posts-stale-v1"\],\s*\{ revalidate: 604_800 \}/, "뉴스 상세는 7일 판 그대로");
  assert.match(readFileSync("app/complex/[id]/section-loaders.ts", "utf8"), /await readRelatedTownPostsForComplex\(\)/);
});

test("[1258 · 리뷰] 탐침 — false 도 캐시(행 0개면 시간 초과 조회) · 전용 태그 · 비아파트 적재가 첫 행 때만 비운다 · 단지 CDN 30일", () => {
  const any = readFileSync("lib/rent/any-rows.ts", "utf8");
  assert.match(any, /\["rent-nonapt-any-v3"\], \{\s*revalidate: 604_800,\s*tags: \[NONAPT_RENT_PROBE_TAG\],\s*\}/);
  assert.match(any, /export const NONAPT_RENT_PROBE_TAG = "rent-nonapt-probe";/);
  assert.doesNotMatch(any, /CACHE_TAGS\.market/);
  assert.match(any, /if \(await hasAnyNonAptRent\(\)\) return false;\s*if \(!\(await probe\(\)\)\) return false;\s*revalidateTag\(NONAPT_RENT_PROBE_TAG\);/);
  const gate = readFileSync("scripts/check-isr-ttl.mjs", "utf8");
  assert.ok(!/GLOBAL_TAGS = \[[^\]]*rent-nonapt/.test(gate), "전용 태그는 일정 비움 목록 밖");
  const route = readFileSync("app/api/cron/molit-nonapt-ingest/route.ts", "utf8");
  assert.match(route, /payload\.inserted > 0 \? await syncNonAptRentProbe\(\)/);
  assert.match(readFileSync("lib/http/cache-policy.ts", "utf8"), /route: "\/complex\/\[id\]", test: [^\n]*sMaxAge: 2_592_000, swr: 2_592_000/);
});
