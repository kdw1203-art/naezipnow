/* [1215 간결] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" + "기능은 2번 안에 · 접기 안에 접기 없음" — 단지 상세(/complex/[id]) 몫.
 *  1  머리 위 칩 셋(지역 · "동 실거래 ›" · "3D 동네 ›") → 작은 글 브레드크럼 한 줄
 *  2  머리 사실 두 줄(출처 · 시작 달 · 건수 / 최근 계약) → 칩 하나("매매 282 · 전월세 422") · 출처는 푸터
 *  3  K-apt 값이 적을 때 따로 선 "준공 · 48년차 1979" 카드 → 제목 아래 칩
 *  4  거래 종류 + 기간 고르기 한 줄(1213 · 32 그대로)
 *  5  가격 머리 일곱 줄 → 큰 숫자 + 등락 한 줄 + "신고가 38억 · 신저가 17.7억" 한 줄
 *  6  인용 요약 문장 카드 → 페이지 끝 작은 글(서버 HTML · speakable 유지)
 *  7  전세가율 · 갭 위아래 카드 둘 → 카드 하나 두 칸 나란히
 *  8  하단 바 두 겹(유리판 네 칸 + 탭바) → 아이콘 단추 + 채움 하나(노트 쓰기) 한 줄
 *  9  면적대 판의 파란 테두리(골라진 칸처럼 보임) → 흰 카드 평범한 줄
 *  31 첫 화면 = 최근 가격 · 등락 · 그래프 · 노트 쓰기(하단 단추 줄은 스크롤 전에도 한가할 때 받는다)
 *  32 평형별 가격 = 가로 막대 하나(같은 눈금 위 최저~최고 막대 + 최근 점)
 *  33 머리 칩 줄에 비교 조합 하나("○○ 비교 ›") */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { compactOverviewCells, overviewChipText } from "../../app/complex/[id]/complex-v2-model";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const D = "app/complex/[id]";
const page = strip(read(`${D}/page.tsx`));

test("1 · 브레드크럼 — 칩 셋 대신 작은 글 한 줄(지역 › 동 · 3D 동네) · 주소는 그대로", () => {
  const nav = page.slice(page.indexOf('<nav aria-label="위치"'), page.indexOf("</nav>"));
  assert.ok(nav.length > 0 && page.indexOf('<nav aria-label="위치"') < page.indexOf("<PageHead"), "제목 위 한 줄");
  assert.match(nav, /className="rise-in flex flex-wrap items-center gap-x-1\.5 t-caption text-text-3"/);
  assert.doesNotMatch(nav, /\bchip\b/, "칩 꼴 없음");
  assert.match(nav, /href=\{regionId \? `\/region\/\$\{regionId\}` : `\/map\?region=\$\{encodeURIComponent\(v\.dong\)\}`\}/);
  assert.match(nav, /href=\{dongHref\}/);
  assert.match(nav, /href=\{map3dHref\}/);
  assert.match(nav, /3D 동네 ›/);
  assert.doesNotMatch(nav, /\{v\.emd\} 실거래 ›/, "동 이름 하나(실거래 › 꼬리 없음)");
});

test("2 · 머리 사실 = 칩 하나 · 출처 · 시작 달 · 최근 계약은 푸터", () => {
  assert.doesNotMatch(page, /const headFacts = /);
  /* [1218 · 28] 문장 꼴 — 건수 뒤 "건" */
  assert.match(page, /`매매 \$\{dealsForV2\.length\.toLocaleString\("ko-KR"\)\}\$\{dealsCapped \? "\+" : ""\}건\$\{rentHist \? ` · 전월세 \$\{rentHist\.totalCount\.toLocaleString\("ko-KR"\)\}건` : ""\}`/);
  assert.match(page, /\{headNote && <FooterNote label="실거래">\{headNote\}<\/FooterNote>\}/);
  assert.match(page, /`국토교통부 실거래 \$\{shortYm\(trend\.firstYm\)\}부터`/, "달은 26.11 꼴");
  assert.doesNotMatch(page, /replace\(\/\\\.\/g, "-"\)/, "2026-10-31 꼴 날짜 없음");
});

test("3 · K-apt 값이 둘 이하면 제목 아래 칩 · 셋 이상이면 8칸 격자(브리핑은 예전 꼴)", () => {
  const few = { households: null, building_count: null, build_year: 1979, parking_per_hh: null, heating: null, builder_name: null };
  const cells = compactOverviewCells(few, { nowYear: 2026 }, 2);
  assert.ok(cells && cells.length === 1);
  assert.equal(overviewChipText(cells![0]), "1979 준공 · 48년차");
  assert.equal(overviewChipText({ key: "households", label: "세대", value: "4,424" }), "4,424세대");
  const many = { households: 4424, building_count: 28, build_year: 1979, parking_per_hh: 0.5, heating: "중앙", builder_name: "한보" };
  assert.equal(compactOverviewCells(many, { nowYear: 2026 }, 2), null, "셋 이상은 격자");
  assert.equal(compactOverviewCells({ households: null, building_count: null, build_year: null, parking_per_hh: null, heating: null, builder_name: null }, undefined, 2), null);
  assert.match(page, /\{!overviewChips && \(\s*<ComplexOverviewStrip/);
  assert.match(strip(read(`${D}/ComplexOverviewStrip.tsx`)), /return compactOverviewCells\(row, opts, OVERVIEW_COMPACT_MAX\);/);
  /* [1218 · 28] 칩 → 사실 문장 한 줄(headFactText) */
  assert.match(page, /\(overviewChips \?\? \[\]\)\.map\(headFactText\)/);
  assert.match(strip(read(`${D}/brief/page.tsx`)), /<ComplexOverviewStrip row=\{row\} \/>/, "브리핑은 그대로");
});

test("4 · 5 · 그래프 카드 — 거래 종류 | 기간 한 줄 · 큰 숫자 + 등락 한 줄 · 신고가/신저가 한 줄 · 날짜 26.10.31", () => {
  const sec = strip(read(`${D}/TxTrendSection.tsx`));
  const row = sec.slice(sec.indexOf('<div className="flex items-center justify-between gap-2">'), sec.indexOf("</select>"));
  assert.ok(row.includes('aria-label="거래 종류"') && row.includes('aria-label="기간"'));
  assert.match(sec, /<span className="t-display t-num text-ink">\{formatEokMan\(type\.latest\.man\)\}<\/span>/);
  assert.match(sec, /<Delta pct=\{belowPct\} srContext="신고가 대비" \/>/);
  assert.match(sec, /신고가 \{formatKrwManwon\(type\.high\.man, \{ style: "short" \}\)\}/);
  assert.match(sec, /신저가 \{formatKrwManwon\(type\.low\.man, \{ style: "short" \}\)\}/);
  assert.doesNotMatch(sec, /신고가 ▲|신저가 ▼/, "이름표 칸 둘 없음");
  assert.doesNotMatch(sec, /t-num text-up|t-num text-down/, "값 글자색 없음 — 색은 ▲▼ 등락(Delta · 범례 표식)만");
  assert.doesNotMatch(sec, /dealDateLabel|ymDash/, "날짜는 짧은 꼴");
  assert.match(sec, /`\$\{shortYm\(p\.ym\)\}\$\{p\.day \? `\.\$\{String\(p\.day\)\.padStart\(2, "0"\)\}` : ""\}`/);
  /* 무엇 · 개월 · 시작 달 줄은 범례 · 기준(푸터) 안으로 */
  const fp = sec.slice(sec.indexOf('<Fineprint label="범례 · 기준">'));
  assert.match(fp, /\{what\}/);
  assert.equal((sec.match(/\bbtn-primary\b/g) ?? []).length, 0);
});

test("6 · 인용 요약 — 서버 HTML 그대로 · 페이지 끝 작은 글(카드 아님) · speakable 셀렉터 유지", () => {
  const at = page.indexOf('data-ai-summary=""');
  assert.ok(at > page.indexOf("<ComplexAround") && at < page.indexOf("<ComplexFactsCard"), "데이터 출처 바로 위");
  const sec = page.slice(at, page.indexOf("</section>", at));
  assert.doesNotMatch(sec, /className="card/);
  assert.match(sec, /<p className="m-0 t-caption text-text-3">\{citable\.sentences\[0\]\}<\/p>/);
  assert.doesNotMatch(sec, /sr-only|hidden/, "숨기지 않는다");
  assert.match(page, /speakableSelectors: citable \? \[AI_SUMMARY_SELECTOR\] : \[\]/);
});

test("7 · 전세가율 · 갭 — 카드 하나 두 칸(폰도 나란히) · 기간 줄 한 번 · 계산은 푸터", () => {
  const src = strip(read(`${D}/JeonseGapCards.tsx`));
  assert.match(src, /<div className="grid grid-cols-2">/);
  assert.doesNotMatch(src, /grid-cols-1/);
  assert.equal((src.match(/<section /g) ?? []).length, 1, "카드 하나");
  assert.equal((src.match(/\{window/g) ?? []).length, 1, "기간 줄 한 번");
  assert.match(src, /shortYm\(jeonse\.fromYm\)/);
  assert.equal((src.match(/<Fineprint label="계산">/g) ?? []).length, 1);
});

test("8 · 하단 단추 줄 — 유리판 네 칸 없이 아이콘 단추 + 채움 하나(노트 쓰기) · 한 줄", () => {
  const bar = strip(read(`${D}/MobileActionBar.tsx`));
  assert.equal((bar.match(/\bbtn-primary\b/g) ?? []).length, 1);
  /* [1222 · 24] 한 줄은 그대로 · 그 줄이 유리판 하나(그림자 한 번)가 됐다 */
  assert.match(bar, /<div className="glass flex w-full max-w-\[560px\] items-center gap-1 rounded-2xl p-1 shadow-\[var\(--shadow-md\)\]">/);
  assert.doesNotMatch(bar, /grid-cols-4|grid-cols-3/, "네 칸 판 없음");
  assert.match(bar, /aria-label="호가 점검"/);
  assert.match(bar, /aria-label="AI 분석"/);
  /* [1254 · 1] 채움 노트 쓰기는 담은 뒤 갈래(한 단계 더 들여씀) */
  const np = bar.slice(bar.indexOf("<Link\n            href={noteHref}"));
  assert.match(np, /노트 쓰기/);
  const hub = strip(read(`${D}/hub-client.tsx`));
  /* [1218 · 26] bar · icon 이 한 갈래(if (variant !== "default")) */
  const v = hub.slice(hub.indexOf('if (variant !== "default") {'), hub.indexOf("return (\n    <button", hub.indexOf('if (variant !== "default") {') + 30));
  /* [1218 · 27] 아이콘 아래 짧은 글 "관심" · 높이 48px(h-12) 그대로 */
  /* [1219 · 29] 48 → 52px(h-13) · 글은 한 줄(leading-none) · [1222 · 24] 판 하나 안의 44px 단추(h-11) */
  assert.match(v, /h-11 min-w-11/);
  assert.match(v, /\{bar && <span className="t-caption font-bold leading-none">관심<\/span>\}/);
  /* 31 · 스크롤 전에도 한가할 때 받는다(청크는 따로) */
  const lazy = strip(read(`${D}/MobileActionBarLazy.tsx`));
  assert.match(lazy, /requestIdleCallback\(arm, \{ timeout: 2500 \}\)/);
  assert.match(lazy, /ssr: false/);
  assert.doesNotMatch(lazy, /new IntersectionObserver/);
});

test("9 · 32 · 면적대 — 파란 판 없음 · 같은 눈금 가로 막대(최저~최고 + 최근 점) · 줄마다 낱말 한 줄", () => {
  const src = strip(read(`${D}/ComplexAreaBands.tsx`));
  assert.doesNotMatch(src, /lq-panel|data-tone="blue"/);
  assert.match(src, /const lo = Math\.min\(\.\.\.bands\.map\(\(b\) => b\.minManwon\)\);/);
  assert.match(src, /const hi = Math\.max\(\.\.\.bands\.map\(\(b\) => b\.maxManwon\)\);/);
  assert.match(src, /role="img"/);
  assert.match(src, /\{shortYm\(b\.latestYm\)\}/);
  assert.match(src, /<Fineprint className="mt-1 px-1">/, "기준은 푸터");
});

test("31 · 첫 화면 순서 — 머리 → 그래프(가격 · 등락 · 그래프) → 표 · 33 비교 칩은 머리 칩 줄", () => {
  assert.ok(page.indexOf("<PageHead") < page.indexOf("<TxTrendLazy"));
  assert.ok(page.indexOf("<TxTrendLazy") < page.indexOf("<RecentDealsTable"));
  assert.match(page, /const topPair = pairLinks\[0\] \?\? null;/);
  const head = page.slice(page.indexOf("<PageHead"), page.indexOf("{headNote &&"));
  assert.match(head, /href=\{topPair\.href\}/);
  assert.match(head, /\{topPair\.other\} 비교 ›/);
  /* 지연 래퍼 12 · JSON-LD 그대로 */
  /* [1229 · A4] 13 = 같은 동네 최근 실거래(RegionDealCardsLazy · 번들 예산 밖 청크) 하나 추가 */
  assert.equal(readdirSync(D).filter((f) => /Lazy\.tsx$/.test(f)).length, 13);
  assert.match(page, /dangerouslySetInnerHTML=\{\{ __html: jsonLdScript\(complexJsonLd\) \}\}/);
  assert.equal((page.match(/\bbtn-primary\b/g) ?? []).length, 1);
});
