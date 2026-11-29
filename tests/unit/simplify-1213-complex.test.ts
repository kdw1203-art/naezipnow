/* [1213 간결] 소유자 2026-11-29 "1줄 이상은 1줄로, 중복은 하나로, 표현은 간결하게, 내용은 직관적으로" ·
 * "기능 레이어가 너무 깊게 들어가지 않도록"(두 번 안에 닿기 · 접는 것 안에 접는 것 없음 · 팝업 위 팝업 없음) — 단지 상세(/complex/[id]) 몫.
 *  6  데이터 출처 접힘 안 "비어 있는 자료" 접힘 → 출처 · 빈 자료는 푸터(FooterNote) · 접힘은 한 단(자주 묻는 질문 · 퍼가기)
 *  31 머리 단추 = 관심 · 공유 + "더보기" 한 단(카카오톡 · 거리뷰)
 *  32 타입 탭 · 거래 종류 · 기간 세 줄 → 두 줄(기간은 거래 종류 옆 고르기 하나)
 *  33 그래프 먼저 · 최근 실거래 표는 머리 한 줄(펼치기) 뒤로
 *  34 판정 세 자리(결과 요약 · AI 한 줄 판정 · 종합 진단 단추) → "AI 한 줄 판정" 한 칸
 *  35 하단 행동 = 채움 하나(노트 쓰기) + 둘째 둘(비교 담기 · 호가 점검)
 *  36 학교 · 역 · 정비사업 · 입주 예정 → "주변" 한 칸 · 칩 한 줄 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { splitRedevSummary } from "../../app/complex/[id]/redev-summary";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const D = "app/complex/[id]";
const page = strip(read(`${D}/page.tsx`));

/** 접기(<details>) 안의 접기 수 — scripts/check-simple-ui.mjs countNest 와 같은 셈 */
function nestedDetails(src: string): number {
  let depth = 0;
  let n = 0;
  for (const m of src.matchAll(/<details\b|<\/details>/g)) {
    if (m[0].startsWith("</")) depth = Math.max(0, depth - 1);
    else if (++depth >= 2) n += 1;
  }
  return n;
}

test("6 · 데이터 출처 — 접힘 안 접힘 없음 · 출처 · 빈 자료는 푸터 · FAQPage 는 그대로", () => {
  const card = strip(read(`${D}/ComplexFactsCard.tsx`));
  assert.equal(nestedDetails(card), 0, "접힘은 한 단");
  assert.equal((card.match(/<details\b/g) ?? []).length, 1);
  assert.match(card, /<FooterNote label="출처">\{sources\.join\(" · "\)\}<\/FooterNote>/);
  assert.match(card, /<FooterNote label=\{`비어 있는 자료 \$\{have\.length\}\/\$\{have\.length \+ missing\.length\}`\} as="div">/);
  assert.match(card, /첫 노트 쓰기/, "0건일 때의 행동은 그대로");
  assert.match(card, /faqJsonLd\(faq\)/, "FAQPage JSON-LD 유지");
  assert.doesNotMatch(card, /않아요/, "낱말 꼴");
  /* 지번 · 단지코드는 출처 줄이 말한다(같은 값 두 곳 금지) */
  assert.doesNotMatch(card, /extraRows/);
  assert.match(page, /\.\.\.\(jibunExtra \? \[`\$\{jibunExtra\} · 국토교통부 실거래 신고 주소`\] : \[\]\)/);
  assert.match(page, /\$\{v\.spec\.kaptCode \? ` · \$\{v\.spec\.kaptCode\}` : ""\}/);
});

test("31 · 머리 단추 — 보이는 건 관심 · 공유 · 카카오톡 · 거리뷰는 더보기 한 단(JS 없는 details)", () => {
  const head = page.slice(page.indexOf("<PageHead"), page.indexOf("<ComplexOverviewStrip"));
  const more = head.slice(head.indexOf('data-head-more=""'));
  assert.ok(head.indexOf("<WatchlistButton") < head.indexOf("<ShareLinkButton"), "관심 → 공유");
  assert.ok(head.indexOf("<ShareLinkButton") < head.indexOf('data-head-more=""'), "공유 다음에 더보기");
  assert.ok(more.includes("<KakaoShareButton") && more.includes("<RoadviewButton"), "카카오톡 · 거리뷰는 더보기 안");
  assert.equal(nestedDetails(head), 0);
  assert.match(head, /\(hasKakaoKey \|\| \(typeof v\.lat === "number" && typeof v\.lng === "number"\)\) &&/, "빈 더보기를 만들지 않는다");
  assert.match(page, /process\.env\.NEXT_PUBLIC_KAKAO_JS_KEY \|\| process\.env\.NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY/);
});

test("32 · 그래프 조작 두 줄 — 타입 탭 + (거래 종류 | 기간 고르기 하나)", () => {
  const sec = strip(read(`${D}/TxTrendSection.tsx`));
  assert.match(sec, /<select\s+aria-label="기간"/);
  assert.match(sec, /<option key=\{c\.key\} value=\{c\.key\} disabled=\{!c\.enabled\}>/, "꺼진 기간은 disabled");
  assert.doesNotMatch(sec, /role="group" aria-label="기간"/, "기간 칩 줄 없음");
  /* 거래 종류와 기간이 한 줄(줄바꿈 없는 flex) */
  const row = sec.slice(sec.indexOf('<div className="flex items-center justify-between gap-2">'), sec.indexOf("</select>"));
  assert.ok(row.includes('aria-label="거래 종류"') && row.includes('aria-label="기간"'));
});

test("33 · 그래프 먼저 · 최근 실거래 표는 펼치기 하나 뒤(그래프가 있을 때만 접는다)", () => {
  assert.ok(page.indexOf("<TxTrendLazy") < page.indexOf("<RecentDealsTable"));
  assert.match(page, /collapsed=\{Boolean\(trend\)\}/);
  const table = strip(read(`${D}/RecentDealsTable.tsx`));
  assert.match(table, /if \(collapsed && rows\.length > 0\) \{/);
  assert.match(table, /<details className="group card rise-in-1 mt-3 rounded-2xl/);
  assert.equal(nestedDetails(table), 0, "표 접힘 안에 다른 접힘 없음(기준 줄 Fineprint 는 푸터로 간다)");
});

test("34 · 판정은 한 칸 — AI 한 줄 판정만 · 결과 요약 · 종합 진단 단추 없음 · 고지는 푸터 한 줄", () => {
  const view = strip(read(`${D}/ComplexInsightView.tsx`));
  assert.doesNotMatch(view, /VerdictCard|ScoreRing|AI 종합 진단 받기|이 단지 결과 요약/);
  assert.match(view, /<SignalBoard /, "다요인 분석은 남는다");
  const verdicts = strip(read(`${D}/ComplexAiVerdicts.tsx`));
  assert.match(verdicts, /AI 한 줄 판정/);
  assert.match(verdicts, /<FooterNote label="AI 한 줄 판정">/);
  assert.equal((page.match(/<ComplexAiVerdictsLazy /g) ?? []).length, 1);
  assert.ok(page.indexOf("<ComplexAiVerdictsLazy") < page.indexOf("<ComplexInsightPanels"), "판정 → 다요인");
  assert.doesNotMatch(page, /AI 종합 진단 받기/);
});

test("35 · 하단 행동 — 채움 하나 + 둘째 둘 · 지도 · 여정 단추 없음", () => {
  const cta = page.slice(page.indexOf("const cta = ("), page.indexOf("return (", page.indexOf("const cta = (")));
  assert.equal((cta.match(/\bbtn-primary\b/g) ?? []).length, 1);
  assert.match(cta, /<CompareTrayButton /);
  assert.match(cta, /className="btn-secondary [^"]*">\s*호가 점검/);
  assert.doesNotMatch(cta, /btn-soft|지도에서 보기|\/journey/);
  assert.equal((page.match(/\bbtn-primary\b/g) ?? []).length, 1, "화면당 채움 하나(폰) · 레일(lg)은 따로 하나");
});

test("36 · 주변 한 칸 — 학교 · 역 · 정비사업 · 입주 예정을 칩으로 · 빈 것은 빠지고 하나뿐이면 칩 없이", () => {
  assert.equal((page.match(/<ComplexAround /g) ?? []).length, 1);
  assert.doesNotMatch(page, /<ComplexNearbyPoi |<NearbyRedevelopment |<UpcomingSupply /);
  const around = strip(read(`${D}/ComplexAround.tsx`));
  assert.match(around, /await Promise\.all\(\[\s*loadComplexNearbyPoi\(lat, lng\),\s*loadNearbyRedevelopment\(sigungu, city \?\? ""\),\s*loadNearbySupply\(sigungu, city \?\? ""\),\s*\]\)/);
  assert.match(around, /if \(tabs\.length === 0\) return null;/);
  assert.match(around, /tabs\.length === 1 \? \(\s*tabs\[0\]\.node/);
  const tabs = strip(read(`${D}/AroundTabs.tsx`));
  assert.match(tabs, /role="tablist" aria-label="주변"/);
  assert.match(tabs, /hidden=\{i !== active\}/, "판은 전부 서버 HTML 에 있고 고른 것만 보인다");
  /* 위치 지도 카드는 "위치" — "주변" 머리가 둘이 되지 않게 */
  const map = strip(read(`${D}/ComplexAreaMap.tsx`));
  assert.doesNotMatch(map, /위치 · 주변/);
  assert.match(map, /<FooterNote label="위치" as="p"/);
  /* 지연 래퍼 수는 그대로(12) — 새 칩 줄은 Lazy 가 아니다 */
  assert.equal(readdirSync(D).filter((f) => /Lazy\.tsx$/.test(f)).length, 12);
});

test("36 · 정비사업 카드 — 되풀이 단서는 푸터 한 줄 · 단계 배지와 같은 말은 뺀다", () => {
  const a = splitRedevSummary("공표 단계 조합설립인가 · 시행 조합 · 위치는 대표 지번 기준 · 구역 경계 아님");
  assert.deepEqual(a, { line: "시행 조합", caveats: ["위치는 대표 지번 기준", "구역 경계 아님"] });
  assert.deepEqual(splitRedevSummary("대치동 대표 재건축 단지"), { line: "대치동 대표 재건축 단지", caveats: [] });
  assert.deepEqual(splitRedevSummary(null), { line: "", caveats: [] });
  const redev = strip(read(`${D}/NearbyRedevelopment.tsx`));
  assert.match(redev, /<FooterNote label="정비사업 위치">\{caveats\.join\(" · "\)\}<\/FooterNote>/);
  assert.doesNotMatch(redev, /line-clamp-2/, "한 줄");
});

test("간결 — 단지 화면 파일에 접힘 안 접힘 없음 · ▾ 없음 · 같은 요약 고지는 한 곳", () => {
  for (const f of readdirSync(D).filter((x) => x.endsWith(".tsx"))) {
    const s = strip(read(`${D}/${f}`));
    assert.equal(nestedDetails(s), 0, `${f}: 접힘 안 접힘`);
    assert.doesNotMatch(s, /▾/, `${f}: 캐럿`);
  }
  assert.equal((page.match(/투자 권유/g) ?? []).length, 1, "요약 고지 한 줄은 SUMMARY_BASIS 하나");
  assert.match(page, /const SUMMARY_BASIS = "국토교통부 실거래·공공데이터 기준 · 투자 권유 아님 · 현장 확인 후 판단";/);
});
