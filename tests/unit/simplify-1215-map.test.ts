/* [1215 간결] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" + "기능은 2번 안에 · 접기 안에 접기 없음" — 지도(/map) 몫.
 *  10 필터 패널 기준 문장("단지 = 국토교통부 실거래 · 값 없는 단지는 …") → 머리 ⓘ(<Explain>) 하나
 *  11 "값 있는 단지 N / 화면 M" — 가격 · 면적 슬라이더 밑 두 번 → 패널 머리 한 줄
 *  12 머리줄 칩 "단지 30" → "화면 단지 30곳"(지도 화면에 찍힌 단지 수 · 폰 목록과 같은 수)
 *  13 폰 좌하단 범례 알약("금액 = 실거래 평균 ▸") 없음 — 아래 단추는 "목록 보기" 하나 · 범례는 필터 패널 "지도 레이어" 칸 안
 *  14 지도 SDK 실패(오류 · 10초 워치독) → 목록으로 저절로(폰 목록 뷰 · md+ 왼쪽 패널)
 *  27 고른 단지 → 주소 ?complexId(진입 파라미터와 같은 이름) · 닫으면 지움 · 팬 동기화도 유지
 *  28 상세 필터(범위 · 매물 유형 · 방 · 화장실 · 주차)를 nz_map_prefs 에 — 다음 방문에 복원(try/catch)
 *  30 지도 ⇄ 목록 = 단추 하나(실패 화면의 "목록으로 보기" 칩은 걷었다) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const map = strip(read("app/map/map-client.tsx"));
const filterPanel = map.slice(map.indexOf("const filterPanel = filtersExpanded"), map.indexOf("const [clusterMode, setClusterMode]"));

test("10 · 기준 문장은 패널 머리 ⓘ 하나 — 문단 줄 없음", () => {
  const head = filterPanel.slice(0, filterPanel.indexOf('aria-label="필터 닫기"'));
  assert.match(head, /상세 필터\s*<Explain\s+title="상세 필터"/);
  assert.match(head, /"단지 = 국토교통부 실거래", "값 없는 단지는 조건을 걸면 제외"/);
  assert.doesNotMatch(map, /<p[^>]*>단지 = 국토교통부 실거래 · 값 없는 단지는 조건을 걸면 제외<\/p>/);
  assert.match(map, /import \{ Explain \} from "@\/app\/components\/explain\/Explain";/);
});

test("11 · 값 있는 단지 수는 패널 머리 한 번 — 가격 · 면적 슬라이더 밑에는 없음", () => {
  assert.match(filterPanel, /data-testid="map-filter-known"/);
  assert.match(filterPanel, /값 있는 단지 \{facets\.price\.n\.toLocaleString\("ko-KR"\)\} \/ 화면 \{facets\.total\.toLocaleString\("ko-KR"\)\}/);
  const price = filterPanel.slice(filterPanel.indexOf('label="가격대(매매 평균)"'), filterPanel.indexOf('label="전용면적"'));
  const area = filterPanel.slice(filterPanel.indexOf('label="전용면적"'), filterPanel.indexOf("aria-expanded={condMoreOpen}"));
  assert.doesNotMatch(price, /available=/, "가격 슬라이더 밑 수 없음");
  assert.doesNotMatch(area, /available=/, "면적 슬라이더 밑 수 없음");
  assert.ok(filterPanel.indexOf('data-testid="map-filter-known"') < filterPanel.indexOf('label="가격대(매매 평균)"'), "머리 줄이 슬라이더보다 앞");
});

test("12 · 머리줄 칩 = 화면 단지 N곳(풍선 도움말은 전체 문장)", () => {
  const chip = map.slice(map.indexOf("const viewportCountChip = ("), map.indexOf("const nativeMapLayers"));
  assert.match(chip, /화면 단지 \{danjiLoadFailed \? "—" : `\$\{filteredDanji\.length\.toLocaleString\("ko-KR"\)\}곳`\}/);
  assert.match(chip, /title=\{viewportCountLabel\(filteredDanji\.length, priceMeta\.txCount, danjiLoadFailed\)\}/);
});

test("13 · 폰 범례 알약 없음 — 범례는 필터 패널 지도 레이어 칸(접지 않음)", () => {
  assert.doesNotMatch(map, /mobileLegendOpen|MAP_PRICE_BASIS_SHORT/);
  assert.doesNotMatch(map, /금액 = 실거래 평균/);
  const layer = filterPanel.slice(filterPanel.indexOf('id="map-layer-section"'));
  const legendAt = layer.indexOf('data-testid="map-phone-legend"');
  assert.ok(legendAt > 0, "범례는 레이어 칸 안");
  const legend = layer.slice(legendAt - 120, layer.indexOf("지도 도구"));
  assert.match(legend, /md:hidden" data-testid="map-phone-legend"/, "md+ 는 좌하단 범례 카드");
  /* [1216 · 중복은 하나로] 폰 범례 · md+ 범례가 같은 상수 하나를 쓴다 — 글은 그대로 */
  /* [1245] owner-approved: 소유자 "필터 정리정돈 · 참조문구는 빼줘" — 축척 설명(시·군·구별 평균 · 동별 평균 · 거래량 · 단지별 실거래) · 실거래가 기준 줄 · 지도 레이어 기준 줄을 걷었다 */
  assert.doesNotMatch(map, /PRICE_LEGEND_BASIS|zoomCaption\(|<FooterNote label="지도 레이어"|<FooterNote label="구역 경계"/);
  assert.match(legend, /redevLegend\.map/);
  assert.doesNotMatch(legend, /aria-expanded=|<details/, "범례 안에 접는 것 없음");
  /* 패널보다 앞에서 만든다(뒤에 선언된 값을 읽으면 TDZ) */
  assert.ok(map.indexOf("const redevLegend = useMemo") < map.indexOf("const filterPanel = filtersExpanded"));
  /* [1238] owner-approved: 소유자 "위아래 빈 공간 없이 붙여" — 폰은 탭바 위 9px 레인(max(6px, 안전 영역) + …), md+ 는 예전 값 그대로 */
  assert.match(map, /"--nz-notice-bottom": "calc\(max\(6px, env\(safe-area-inset-bottom, 0px\)\) \+ 110px\)",/);
});

test("14 · 30 · 지도 실패 → 목록으로 저절로 · 지도 ⇄ 목록은 단추 하나", () => {
  assert.match(map, /useEffect\(\(\) => \{\s*if \(!mapFallback\) return;\s*setMobileView\("list"\);\s*setPanelOpen\(true\);\s*\}, \[mapFallback\]\);/);
  assert.match(map, /onFallbackChange=\{setMapFallback\}/);
  const fallback = map.slice(map.indexOf("const gradientFallback = ("), map.indexOf("const gradientFallback = (") + 1500);
  assert.doesNotMatch(fallback, /목록으로 보기/, "실패 화면의 목록 칩 없음(아래 단추 하나)");
  /* [1218 · 34] 토글이 고른 보기를 기억(nz_map_view)하느라 updater 대신 next 를 계산한다 — 여전히 한 곳 */
  assert.equal((map.match(/const next = mobileView === "map" \? "list" : "map";/g) ?? []).length, 1, "토글은 한 곳");
  assert.match(map, /\{mobileView === "map" \? "목록 보기" : "지도 보기"\}/);
  const naver = strip(read("components/map/NaverMap.tsx"));
  assert.match(naver, /onFallbackChange\?\.\(error !== ""\);/);
  assert.match(naver, /\}, 10_000\);/, "늦은 SDK 감시 10초 → 실패로");
});

test("27 · 고른 단지는 주소 ?complexId · 닫으면 지움 · 팬 동기화에도 유지", () => {
  const fn = map.slice(map.indexOf("function writeComplexParams"), map.indexOf("function rangesFromBudget"));
  assert.match(fn, /sp\.set\("complexId", c\.id\);/);
  assert.match(fn, /sp\.delete\("complexId"\);/);
  assert.match(fn, /!c\.id\.startsWith\("mock-"\)/);
  assert.match(map, /writeComplexParams\(sp, infoComplex\);[\s\S]{0,400}window\.history\.replaceState\(window\.history\.state,/);
  assert.match(map, /\}, \[infoComplex\]\);/);
  const sync = map.slice(map.indexOf("const syncUrl = useCallback"), map.indexOf("const handleMapInteractionStart"));
  assert.ok(sync.indexOf('"complexId"') < sync.indexOf("writeComplexParams(sp, urlComplexRef.current);"), "지운 뒤 지금 고른 단지로 다시 쓴다");
  /* 받는 쪽 — 진입 파라미터 이름이 같다 */
  assert.match(read("lib/map/entry-params.ts"), /complexId: firstParam\(sp\.get\("complexId"\)\)/);
});

test("28 · 상세 필터 기억 — nz_map_prefs.filters 저장 · 복원(try/catch · 진입 예산이 이김)", () => {
  const save = map.slice(map.indexOf('"nz_map_prefs",\n'), map.indexOf("[940] 주소창을 현재 레이어 조합과 동기화"));
  assert.match(save, /filters: \{\s*ranges,\s*propertyKind: propertyKindKey,\s*rooms: roomsKey,\s*bathrooms: bathroomsKey,\s*parking: parkingKey,\s*\}/);
  const load = map.slice(map.indexOf("mapPrefsLoaded.current = true;"), map.indexOf("const layersRaw = sp.get(\"layers\")"));
  assert.match(load, /try \{\s*const saved = JSON\.parse\(window\.localStorage\.getItem\("nz_map_prefs"\) \?\? "null"\)/);
  assert.match(load, /if \(!initialBudget\) setRanges\(f\.ranges\);/);
  assert.match(load, /setPropertyKindKey\(f\.propertyKind\);/);
  assert.match(load, /\} catch \{/);
  assert.match(map, /redevLabelMode, ranges, propertyKindKey, roomsKey, bathroomsKey, parkingKey\]\);/);
  const parse = map.slice(map.indexOf("function parseSavedFilters"), map.indexOf("function writeComplexParams"));
  assert.match(parse, /if \(!raw \|\| typeof raw !== "object"\) return null;/);
  assert.match(parse, /opts\.some\(\(x\) => x\.key === v\) \? v : "all"/, "모르는 칩 키는 전체로");
});

test("짧게 — 인기 단지 범위 줄 · 가입 권유 · SDK 실패 문장", () => {
  assert.doesNotMatch(map, /보이는 지도 범위 기준|확대하면 지도 범위 기준/);
  assert.match(map, /\{popularScope === "viewport" \? "최근 거래순" : "확대 시 이 지역"\}/);
  const panel = strip(read("app/map/ComplexInfoPanel.tsx"));
  assert.match(panel, /benefit: "새 실거래 알림 · 임장노트와 함께 모아보기",/);
  assert.doesNotMatch(read("components/map/NaverMap.tsx"), /다시 시도해 주세요/);
});
