/* [1213 간결] 소유자 2026-11-29 "1줄 이상은 1줄로, 중복은 하나로, 표현은 간결하게, 내용은 직관적으로" ·
 * "기능 레이어가 너무 깊게 들어가지 않도록"(두 번 안에 닿기 · 접는 것 안에 접는 것 없음 · 팝업 위 팝업 없음) — 지도(/map) 몫.
 *  3  단지 비교 4번 → 2번: 단지 시트 첫 줄에 "같은 동 비교" · 누르면 시트를 닫고 비교 팝업 하나(닫으면 시트로)
 *  4  매물 조건 <details>(3단) 없음 — 매물 켜짐이면 패널 맨 위에 칩, 꺼짐이면 "매물 조건 · 매물 켜기" 한 줄
 *  37 머리줄 파란 "이 지역 노트 쓰기" → 작은 글자 링크(단지를 고르면 시트의 "임장노트 쓰기"가 맡는다)
 *  38 떠 있는 "＋ 매물 등록"은 매물 레이어가 켜졌을 때만
 *  39 줌 탭(시·군·구 · 동 · 단지) 없음 — 단계는 축척을 따른다(zoomForLevel)
 *  40 레이어 셋(시세 · 매물 · 정비사업) + "더보기"(패널 안 인라인)
 *  41 슬라이더는 가격 · 면적만 먼저 + "조건 더보기" 한 번(그 안에 접는 것 없음)
 *  42 단지 시트 첫 화면 = 이름 · 최근 시세 · 등락 · 단추 둘 · 나머지는 "자세히" 한 번 아래
 *  43 빈 상태 한 줄 — "조건에 맞는 단지 없음 · 조건 풀기" */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const map = strip(read("app/map/map-client.tsx"));
const panel = strip(read("app/map/ComplexInfoPanel.tsx"));
const pair = strip(read("app/map/ComplexPairPopup.tsx"));
const filterPanel = map.slice(map.indexOf("const filterPanel = filtersExpanded"), map.indexOf("const [clusterMode, setClusterMode]"));

test("3 · 단지 비교 2번 — 시트 첫 줄 같은 동 비교 · 시트를 닫고 팝업 하나 · 닫으면 시트로", () => {
  const first = panel.slice(panel.indexOf('data-testid="map-panel-first-row"'), panel.indexOf('aria-controls="map-panel-more"'));
  assert.ok(first.length > 0, "첫 줄이 자세히 단추보다 앞");
  assert.match(first, /같은 동 비교/);
  assert.match(first, /onClick=\{\(\) => onComparePair\(p\.slug\)\}/);
  assert.match(first, /<WatchlistToggle complexId=\{complexId\} complexName=\{name\} compact \/>/);
  assert.equal((panel.match(/onComparePair\(p\.slug\)/g) ?? []).length, 1, "비교 단추는 한 곳");
  assert.match(panel, /fetch\(`\/api\/map\/complex-pairs\?complexId=\$\{encodeURIComponent\(complexId\)\}`\)/);
  assert.match(map, /onComparePair=\{openPairFromPanel\}/);
  assert.match(map, /pairReturnRef\.current = infoComplex;\s*setInfoComplex\(null\);\s*setPairSlug\(slug\);/, "시트를 닫고 팝업");
  const close = map.slice(map.indexOf("const closePairPopup = useCallback"), map.indexOf("const locatePair"));
  assert.match(close, /setInfoComplex\(pairReturnRef\.current\);/, "닫으면 보던 시트로");
  assert.doesNotMatch(pair, /있어요|아닙니다/, "팝업 문구는 사실 낱말");
  assert.match(pair, /비교 불가 · 같은 동 · 양쪽 12개월 20건 이상만/);
});

test("4 · 매물 조건 — <details> 없음 · 켜짐이면 맨 위 칩 · 꺼짐이면 한 줄 매물 켜기", () => {
  assert.doesNotMatch(filterPanel, /<details/, "필터 패널 안에 접는 묶음 없음");
  const listing = filterPanel.indexOf('data-testid="map-listing-conditions"');
  assert.ok(listing > 0 && listing < filterPanel.indexOf('label="가격대(매매 평균)"'), "매물 조건이 패널 맨 위(슬라이더보다 앞)");
  assert.match(filterPanel, /\{showListings \|\| listingDetailFilterActive \? \(/);
  assert.match(filterPanel, /onClick=\{\(\) => setShowListings\(true\)\} className="map-chip">\s*매물 켜기\s*<\/button>/);
  assert.doesNotMatch(filterPanel, /이 화면에는 승인된 등록 매물 없음/, "빈 매물 안내는 지도 고지 하나");
});

test("37 · 38 — 머리줄 노트 쓰기는 작은 링크(단지 고르기 전만) · 매물 등록 단추는 매물 켜짐일 때만", () => {
  const cta = map.slice(map.indexOf('data-tour="map-note-cta"') - 400, map.indexOf('data-tour="map-note-cta"') + 300);
  assert.match(cta, /\{!infoComplex && \(/);
  assert.doesNotMatch(cta, /btn-primary/, "채운 파랑 단추 아님");
  /* [1217 · 테마 통일] 사이트 머리줄과 같은 outline "노트 쓰기"(PC) — 채운 파랑 아님 · 폰은 숨김(탭바 기록) · 오른쪽에 Header 와 같은 로그인 · 알림 · 메뉴 */
  assert.match(cta, /btn-outline btn-cta press hidden shrink-0/);
  assert.match(map, /<HeaderAuth \/>\s*<NotificationBell variant="desktop" \/>[\s\S]{0,200}<NotificationBell variant="mobile" \/>\s*<MobileMenu \/>/);
  assert.doesNotMatch(map, /이 지역 노트 쓰기/);
  assert.match(map, /\{showListings && \(\s*<Link\s+href="\/listings\/new"\s+aria-label="매물 등록"/);
});

test("39 · 줌 탭 없음 — 단계는 축척(level)에서 · 홈 level 10 = 시·군·구", () => {
  assert.doesNotMatch(map, /ZOOM_TABS|ZoomTabButtons|handleZoomTab|setZoom\(/);
  assert.match(map, /const zoom: Zoom = zoomForLevel\(level\);/);
  const fn = map.slice(map.indexOf("function zoomForLevel"), map.indexOf("function HomeIcon"));
  assert.match(fn, /if \(level >= MAP_HOME_VIEW\.level\) return "city";/);
  assert.match(fn, /if \(level >= 8\) return "dong";/);
  assert.match(fn, /return "danji";/);
  /* 같은 규칙을 여기서 다시 계산해 경계를 고정한다(LEVEL_BY_ZOOM city 12 · dong 9 · danji 6 · 홈 10) */
  const zf = (l: number) => (l >= 10 ? "city" : l >= 8 ? "dong" : "danji");
  assert.deepEqual([12, 10, 9, 8, 7, 6].map(zf), ["city", "city", "dong", "dong", "danji", "danji"]);
  /* [1245] owner-approved: 소유자 "필터 정리정돈 · 참조문구는 빼줘" — 축척 설명(시·군·구별 평균 · 동별 평균 · 거래량 · 단지별 실거래) · 실거래가 기준 줄 · 지도 레이어 기준 줄을 걷었다 */
  assert.doesNotMatch(map, /zoomCaption\(/);
});

test("40 · 레이어 셋 + 더보기(인라인 · 팝업 없음)", () => {
  const layer = filterPanel.slice(filterPanel.indexOf('id="map-layer-section"'));
  const more = layer.indexOf('aria-controls="map-layer-more"');
  const top = layer.slice(0, more);
  assert.match(top, /aria-pressed=\{showPriceOverlay\}/);
  assert.match(top, /aria-pressed=\{showListings\}/);
  assert.match(top, /aria-pressed=\{showRedevelopment\}/);
  for (const hidden of ["showSupply", "showMyNotes", "showWatchlist", "showRentShare", "showAuctions", "showSchools", "showStations"]) {
    assert.ok(!top.includes(`aria-pressed={${hidden}}`), `${hidden} 는 더보기 안`);
    assert.ok(layer.indexOf(`aria-pressed={${hidden}}`) > layer.indexOf("{layerMoreOpen && ("), `${hidden} 는 더보기 안`);
  }
  assert.match(layer, /aria-expanded=\{layerMoreOpen\}/);
  assert.match(layer, /onClick=\{\(\) => setLayerMoreOpen\(\(v\) => !v\)\}/);
  assert.ok(layer.indexOf('aria-label="바탕 지도"') > layer.indexOf("{layerMoreOpen && ("), "바탕 지도도 더보기 안");
});

test("41 · 가격 · 면적만 먼저 + 조건 더보기 한 번(안에 접는 것 없음)", () => {
  const moreAt = filterPanel.indexOf("{condMoreOpen && (");
  assert.ok(moreAt > 0);
  assert.ok(filterPanel.indexOf('label="가격대(매매 평균)"') < moreAt);
  assert.ok(filterPanel.indexOf('label="전용면적"') < moreAt);
  for (const later of ['label="준공연도"', 'label="세대수 규모"', 'label="평당가(실거래 평균)"', ">단지 조건<", ">출퇴근 (회사 위치)<"]) {
    assert.ok(filterPanel.indexOf(later) > moreAt, `${later} 는 조건 더보기 안`);
  }
  assert.match(filterPanel, /aria-expanded=\{condMoreOpen\}/);
  const inside = filterPanel.slice(moreAt, filterPanel.indexOf('id="map-layer-section"'));
  assert.doesNotMatch(inside, /<details|aria-expanded=/, "더보기 안에 또 접는 것 없음");
});

test("42 · 단지 시트 첫 화면 — 이름 · 최근 시세 · 등락 · 단추 둘 · 나머지는 자세히 아래", () => {
  const head = panel.slice(panel.indexOf("<h2"), panel.indexOf('aria-controls="map-panel-more"'));
  assert.match(head, /data-testid="map-panel-price"/);
  assert.match(head, /manwonLabel\(latest\.avg_manwon\)/);
  assert.match(head, /<Delta\s+pct=\{latestBasis\.pct\}/);
  assert.doesNotMatch(head, /<KpiCell|<PriceTrend|summaryLine/, "4칸 · 추이 · 요약 문장은 자세히 아래");
  assert.match(panel, /aria-expanded=\{moreOpen\}/);
  assert.match(panel, /\{moreOpen && \(\s*<div id="map-panel-more"/);
  const more = panel.slice(panel.indexOf('<div id="map-panel-more"'));
  for (const s of ["<KpiCell", "<PriceTrend", "면적대별 실거래", "월별 실거래", "단지 스펙", "임장노트", "AI 분석", "3D로 보기"]) {
    assert.ok(more.includes(s), `${s} 는 자세히 아래`);
  }
  /* 단추 둘 — 단지 홈 · 노트 쓰기(쓰기 단추는 한 곳) */
  assert.equal((panel.match(/>\s*임장노트 쓰기\s*</g) ?? []).length, 1);
  assert.doesNotMatch(panel, /이 단지 임장노트 쓰기/);
  assert.match(panel, /단지 홈 보기 ›/);
  /* 시트 위 ⓘ 설명 시트(팝업 위 팝업) 없음 · 계산 기준은 한 줄 */
  assert.doesNotMatch(panel, /<Explain/);
  assert.match(panel, /<FooterNote label="계산 기준"/);
  assert.doesNotMatch(panel, /이 단지를 노트·AI와 함께 지도에서 비교하고 있어요/);
});

test("43 · 빈 상태 한 줄 — 조건에 맞는 단지 없음 · 조건 풀기", () => {
  assert.match(map, /mapNotices\.push\(\{ key: "filtered-out", text: "조건에 맞는 단지 없음", retry: resetFilters, retryLabel: "조건 풀기" \}\);/);
  assert.doesNotMatch(map, /잠시 후 다시 시도해 주세요\./);
  assert.doesNotMatch(map, />\s*필터 초기화\s*</, "빈 상태 단추 낱말은 조건 풀기");
  assert.match(map, /<span>조건에 맞는 단지 없음<\/span>/);
  assert.doesNotMatch(map, /출퇴근 조건은 인기 순위에 반영되지 않아요/);
  assert.match(map, /text: `조건에 맞는 정비구역 없음 · 전체 \$\{redevItems\.length\.toLocaleString\("ko-KR"\)\}곳`,/);
});
