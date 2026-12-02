/* [1212] 제안 50가지 1차 — 깔때기 측정 · 노트 첫 화면 · 뉴스 수집 시간 초과 · 지도 마커 상한 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

test("노트 깔때기 — 첫 탭 · 키 입력 뒤에만 열림을 세고, 기준선은 그 순간 값", () => {
  const f = read("app/notes/new/NoteForm.tsx");
  assert.match(f, /window\.addEventListener\("pointerdown", on, \{ once: true, passive: true \}\)/);
  /* [1240] owner-approved: 열린 시각(openedAt)을 같이 잡는다 — "저장 없이 떠남"의 머문 초 */
  assert.match(f, /if \(isGuest === null \|\| !interacted\) return;\s*if \(openedAt\.current === null\) openedAt\.current = Date\.now\(\);\s*noteFunnel\("note_form_open"/);
  assert.match(f, /if \(!firstInputBase\.current\) firstInputBase\.current = \{ \.\.\.latestInputs\.current \};/);
  assert.match(f, /if \(!base\) return;/);
});

test("노트 첫 화면 — 지도 고르기는 기본 접힘(한 번 펼치면 기억)", () => {
  const m = read("app/notes/new/NoteMapPick.tsx");
  assert.match(m, /return window\.localStorage\.getItem\(OPEN_KEY\) === "1";/);
  assert.match(m, /const \[open, setOpen\] = useState\(false\);/);
});

test("신고가 탐지 — 색인 칸만 한 번(id 키셋 쪽 넘김 없음)", () => {
  const ph = read("lib/market/price-highs.ts");
  assert.doesNotMatch(ph, /\.select\("id, complex_name/);
  assert.match(ph, /\.limit\(FRESH_PAGE_ROWS \* FRESH_MAX_PAGES\)/);
});

test("지도 — 넓게 본 화면의 정비구역 마커는 세대수 큰 순 300곳까지", () => {
  const map = read("app/map/map-client.tsx");
  assert.match(map, /const REDEV_WIDE_MAX = 300;/);
  assert.match(map, /const redevWide = Boolean\(viewBounds && viewBounds\.neLng - viewBounds\.swLng > 0\.25\);/);
});

test("2차 — 판정 근거 한 줄 · 지도 같은 동 비교 · 없는 자료 접힘 · 빈 매물엔 광고 없음 · 정비구역 가벼운 응답 · 사람 추정", () => {
  for (const f of ["app/complex/[id]/ComplexAiVerdicts.tsx", "app/analysis/ai/[tool]/OtherVerdicts.tsx"]) {
    assert.match(read(f), /\{r\.reason && <span className="block truncate t-caption text-text-3">\{r\.reason\}<\/span>\}/, f);
  }
  assert.match(read("app/map/ComplexInfoPanel.tsx"), /onClick=\{\(\) => onComparePair\(p\.slug\)\}/);
  /* [1213 간결] 비교를 누르면 단지 시트를 닫고 팝업 하나만(팝업 위 팝업 없음) — 닫으면 시트로 돌아간다 */
  assert.match(read("app/map/map-client.tsx"), /onComparePair=\{openPairFromPanel\}/);
  assert.match(read("app/map/map-client.tsx"), /pairReturnRef\.current = infoComplex;\s*setInfoComplex\(null\);\s*setPairSlug\(slug\);/);
  assert.match(read("app/api/map/complex-pairs/route.ts"), /\.filter\(\(p\) => p\.region === decoded\.region && \(p\.a === decoded\.name \|\| p\.b === decoded\.name\)\)/);
  /* [1213 간결 · 6] 접힘 안 접힘을 없앴다 — "비어 있는 자료"는 푸터(FooterNote)로 · 접힘은 한 단만 */
  assert.match(read("app/complex/[id]/ComplexFactsCard.tsx"), /<FooterNote label=\{`비어 있는 자료 \$\{have\.length\}\/\$\{have\.length \+ missing\.length\}`\} as="div">/);
  assert.equal((read("app/complex/[id]/ComplexFactsCard.tsx").match(/<details\s+className/g) ?? []).length, 1);
  assert.match(read("app/listings/page.tsx"), /\{items !== null && items\.length > 0 && <AdZone placement="page_bottom"/);
  const api = read("app/api/redevelopment/projects/route.ts");
  assert.match(api, /items\.map\(\(\{ summary: _s, source: _src, isSample: _x, \.\.\.rest \}\) => rest\)/);
  assert.match(api, /s-maxage=600/);
  assert.match(read("app/map/map-client.tsx"), /\/api\/redevelopment\/projects\?limit=2000&view=map\$\{bbox\}/);
  assert.match(read("lib/metrics/page-count.ts"), /if \(r\.device\.startsWith\("m"\) \|\| r\.ref_host \|\| r\.utm_source\) human7 \+= n;/);
});

test("[1213] 시안 F — 글자 단계(폰 22·19·17·15·13·12 · PC 30·22·18·15·13·12) · 홈 남색 대표 카드 · 설명 한 줄 숨김", () => {
  const css = read("app/globals.css");
  const f = css.slice(css.indexOf("[1213 · 시안 F"));
  assert.match(f, /html\[data-mscale\] \{\s*--fs-display: 22px;\s*--fs-title: 19px;\s*--fs-section: 17px;\s*--fs-body: 15px;\s*--fs-sub: 13px;\s*--fs-caption: 12px;/);
  assert.match(f, /@media \(min-width: 768px\) \{\s*:root \{\s*--fs-display: 30px;\s*--fs-title: 22px;\s*--fs-section: 18px;\s*--fs-body: 15px;/);
  const home = read("app/components/home/HomeMarketBoard.tsx");
  assert.match(home, /if \(compact && overview\.index\) \{/);
  /* [1213 간결] 남색 카드는 공용 조각(MarketFigures) — 홈 시세판 · 지역 화면 머리가 같은 꼴 */
  assert.match(home, /<MarketFigures\s/);
  assert.match(read("app/components/home/MarketFigures.tsx"), /rounded-3xl bg-brand-navy p-5 text-on-dark/);
  assert.match(read("app/region/[id]/RegionHero.tsx"), /<MarketFigures\s/);
  assert.match(read("app/components/PageHead.tsx"), /subOnPhone \? "" : " hidden"/);
});

test("[1213] 지역 탭 7 → 4(나머지는 개요의 더보기) · 지도 첫 화면 칩에서 반경 · 거리를 필터 패널로", async () => {
  const { regionTabs, splitRegionTabs } = await import("../../lib/region/region-tabs");
  const all = regionTabs({ id: "gangnam", txSlug: "서울 강남구", hasRent: true, hasTemperature: true });
  const o = splitRegionTabs(all, "overview");
  assert.deepEqual(o.primary.map((t) => t.key), ["overview", "tx", "rent", "town"]);
  assert.deepEqual(o.more.map((t) => t.key), ["temperature", "report", "imjang"]);
  const r = splitRegionTabs(all, "report");
  assert.deepEqual(r.primary.map((t) => t.key), ["overview", "tx", "rent", "town", "report"]);
  const tabs = read("app/components/region/RegionTabs.tsx");
  assert.match(tabs, /primary\.map\(\(t\) =>/);
  /* [1213 간결] 개요의 "더보기" 줄 → 머리 카드 안 칩(한 번에) — 같은 세 칸(overviewMoreTabs) */
  assert.doesNotMatch(tabs, /current === "overview" && more\.length > 0/);
  const { overviewMoreTabs } = await import("../../lib/region/region-tabs");
  assert.deepEqual(overviewMoreTabs({ id: "gangnam", txSlug: "서울 강남구", hasTemperature: true }).map((t) => t.key), ["temperature", "report", "imjang"]);
  assert.match(read("app/region/[id]/page.tsx"), /links=\{heroLinks\}/);
  const map = read("app/map/map-client.tsx");
  const bar = map.slice(map.indexOf("const filterBar = ("), map.indexOf("const cxMatchCount"));
  assert.doesNotMatch(bar, /aria-pressed=\{radiusMode\}/);
  assert.doesNotMatch(bar, /aria-pressed=\{measureMode\}/);
  assert.match(map, /<span className="t-sub font-bold text-text-2">지도 도구<\/span>/);
});

test("[1213 2차] 설명은 푸터로 · 정비사업 지도 → 통합 지도 · 구역명 검색 · 첫 방문 안내 띠 없음", () => {
  const fp = read("app/components/Fineprint.tsx");
  assert.match(fp, /if \(inline \|\| open\) return box;/);
  assert.match(fp, /<FooterNote label=\{label\} fallback=\{box\}>/);
  const fn = read("app/components/FooterNote.tsx");
  assert.match(fn, /export const PAGE_NOTES_BODY_ID = "page-notes-body";/);
  assert.match(fn, /createPortal\(/);
  assert.match(read("app/components/Footer.tsx"), /<summary className="t-caption font-bold text-text-2">이 화면의 기준 · 출처<\/summary>/);
  assert.match(read("app/globals.css"), /\.page-notes:not\(:has\(\.page-note\)\) \{ display: none; \}/);
  assert.match(read("app/region/[id]/RegionHero.tsx"), /<FooterNote label="출처">/);
  assert.match(read("app/components/MarketFreshnessLine.tsx"), /<FooterNote label="실거래 반영" fallback=\{line\}>/);
  const map = read("app/map/map-client.tsx");
  assert.match(map, /const \[redevQuery, setRedevQuery\] = useState\(""\);/);
  assert.match(map, /aria-label="정비구역 이름 · 주소 검색"/);
  const fpStart = map.indexOf("const filterPanel = filtersExpanded");
  assert.ok(map.indexOf('<span className="t-caption font-bold text-text-2">정비사업</span>') > fpStart, "정비사업 칸은 필터 패널 안");
  assert.match(read("app/redevelopment/(index)/page.tsx"), /href="\/map\?filter=redev"/);
});

test("[1213 3차] 주석 · 참조 · 기타는 푸터로(FooterNote as · className 제자리 꼴) · 지역 숫자 칸은 이름 · 숫자 · 등락만", () => {
  const fn = read("app/components/FooterNote.tsx");
  assert.match(fn, /as: Tag = "p",/);
  assert.match(fn, /<Tag className=\{className\}>\{children\}<\/Tag>/);
  const hero = read("app/region/[id]/RegionHero.tsx");
  assert.match(hero, /<FooterNote label=\{label\}>/);
  assert.doesNotMatch(hero.slice(hero.indexOf("function Tile"), hero.indexOf("export function regionHeroTiles")), /\{basis \? <span/);
  /* [1213 간결] 머리(지역 · 긴 날짜 · 원천 · 등락 기준 넷 — 폰에서 잘림) → "강남구 · 26.10" + "전월 대비" 꼬리표 */
  assert.match(hero, />전월 대비<\/span>/);
  assert.doesNotMatch(hero, / · 등락 전월 대비/);
  for (const f of ["app/tx/page.tsx", "app/reports/(index)/page.tsx", "app/dong/[region]/[dong]/page.tsx", "app/complex/[id]/ComplexRentSection.tsx", "app/analysis/gap/page.tsx"]) {
    assert.match(read(f), /<FooterNote as="p"/, f);
  }
  assert.match(read("app/components/viz/ScrubLine.tsx"), /\{footnote && <FooterNote as="p" className="scrub-foot/);
});
