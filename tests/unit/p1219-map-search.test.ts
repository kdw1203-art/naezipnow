/* [1219] 소유자 승인 50건 중 지도 · 검색 몫 32~36.
 *  32 핀 → 아래 작은 카드 하나(이름 · 최근 시세 · 노트 수 · 노트 쓰기) — 단지 시트의 첫 접힌 상태(두 번째 UI 없음)
 *  33 "내 위치로" — 누를 때만 위치 요청 · 거부/실패는 토스트 한 줄(NaverMap 내장 단추 대신 같은 자리 하나)
 *  34 지도 검색으로 고른 단지 — 그리로 옮기고 다른 선택 전까지 핀 강조(선택 테두리 · 브랜드 핀)
 *  35 /search 빈 화면 — 최근 검색 3개 · 누르면 검색 · "지우기" 하나
 *  36 검색 결과 단지 줄 — 오른쪽 "노트 쓰기" 글자 단추(링크 안 링크 없음) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isEmphasized, keepPickFor, makeSearchPick, pickMarker } from "../../lib/map/search-pick";
import { inKoreaRough, locateFailureFromCode, locateFailureText } from "../../lib/map/locate";
import { RECENT_SEARCH_MAX, RECENT_SEARCH_SHOWN, shownRecentSearches } from "../../lib/search/recent-searches";
import { complexNoteHref } from "../../lib/search/note-href";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const map = strip(read("app/map/map-client.tsx"));
const panel = strip(read("app/map/ComplexInfoPanel.tsx"));
const search = strip(read("app/search/search-client.tsx"));

test("32 · 핀 → 작은 카드 — 시트의 첫 접힌 상태 · 노트 쓰기 · 자세히로 편다 · 노트 핸드오프는 바로 편 시트", () => {
  assert.match(panel, /const \[compact, setCompact\] = useState\(!focusNoteId\);/);
  assert.match(panel, /useEffect\(\(\) => setCompact\(!focusNoteId\), \[complexId, focusNoteId\]\);/, "다른 핀이면 다시 작은 카드");
  const card = panel.slice(panel.indexOf("if (compact) {"), panel.indexOf('aria-label={`${name} 단지 정보`}'));
  assert.ok(card.length > 0);
  assert.match(card, /data-testid="map-mini-card"/);
  assert.match(card, /aria-modal="false"/, "딤 없음 — 지도는 그대로");
  assert.doesNotMatch(card, /bg-\[rgba\(11,20,40,\.48\)\]/, "덮개 없음");
  assert.match(card, /manwonLabel\(latest\.avg_manwon\)/, "최근 시세");
  assert.match(card, /공개 노트 \$\{notes\.count\}건/);
  assert.match(card, /myNoteLabel \? `내 \$\{myNoteLabel\}`/);
  assert.match(card, /<Link\s+href=\{noteHref\}[\s\S]*?>\s*노트 쓰기\s*<\/Link>/, "노트 쓰기 = 시트와 같은 noteHref(apt · region · complexId)");
  assert.equal((card.match(/onClick=\{\(\) => setCompact\(false\)\}/g) ?? []).length, 2, "이름 줄 · 자세히 — 둘 다 시트로 편다");
  assert.doesNotMatch(card, /btn-primary/, "채운 파랑은 시트의 단지 홈 하나");
  /* 같은 컴포넌트 — map-client 는 두 번째 UI 를 띄우지 않는다 */
  assert.equal((map.match(/<ComplexInfoPanel\b/g) ?? []).length, 1);
  assert.match(map, /myNoteLabel=\{danji\.find\(\(d\) => d\.id === infoComplex\.id\)\?\.note \?\? null\}/);
  /* noteHref 파라미터 그대로 */
  assert.match(panel, /new URLSearchParams\(\{ apt: name \}\)/);
  assert.match(panel, /params\.set\("region", cityDistrict\)/);
  assert.match(panel, /params\.set\("complexId", complexId\)/);
});

test("33 · 내 위치로 — 누를 때만 요청 · 실패 종류별 한 줄 · 내장 단추와 겹치지 않음", () => {
  assert.doesNotMatch(map, /enableGeolocation/, "NaverMap 내장 단추는 끈다(같은 자리 두 개 금지)");
  assert.equal((map.match(/aria-label="내 위치로 이동"/g) ?? []).length, 1);
  assert.match(map, /data-testid="map-locate"[\s\S]{0,400}h-\[44px\] w-\[44px\]/, "44px");
  const fn = map.slice(map.indexOf("const goToMyLocation = () => {"), map.indexOf("const gradientFallback"));
  assert.match(fn, /navigator\.geolocation\.getCurrentPosition\(/);
  assert.match(fn, /showToast\(locateFailureText\(locateFailureFromCode\(err\?\.code\)\)\)/);
  assert.match(fn, /showToast\(locateFailureText\("unsupported"\)\)/);
  assert.match(fn, /if \(!inKoreaRough\(latitude, longitude\)\)/);
  assert.match(fn, /setCenter\(\{ lat: latitude, lng: longitude \}\);/);
  /* 자동 요청은 여전히 "이미 허용"일 때만 */
  assert.match(map, /if \(status\.state !== "granted"\) return;/);

  assert.equal(locateFailureFromCode(1), "denied");
  assert.equal(locateFailureFromCode(2), "unavailable");
  assert.equal(locateFailureFromCode(3), "timeout");
  assert.equal(locateFailureFromCode(undefined), "unavailable");
  for (const k of ["unsupported", "denied", "unavailable", "timeout", "outside"] as const) {
    const t = locateFailureText(k);
    assert.ok(t.length > 0 && t.length <= 40, `${k}: ${t}`);
  }
  assert.match(locateFailureText("denied"), /위치 권한/);
  assert.equal(inKoreaRough(37.5665, 126.978), true);
  assert.equal(inKoreaRough(35.1796, 129.0756), true);
  assert.equal(inKoreaRough(37.77, -122.42), false);
  assert.equal(inKoreaRough(Number.NaN, 127), false);
});

test("34 · 검색으로 고른 단지 — 옮기고 강조 · 시트를 닫아도 유지 · 다른 선택이면 푼다", () => {
  const p = makeSearchPick("c1", "은마", 37.49, 127.06);
  assert.deepEqual(p, { id: "c1", name: "은마", lat: 37.49, lng: 127.06 });
  assert.equal(makeSearchPick("c1", "은마", Number.NaN, 127), null);
  assert.equal(makeSearchPick("c1", "은마", 0, 0), null);
  assert.equal(makeSearchPick("", "은마", 37, 127), null);
  assert.equal(keepPickFor(p, null), p, "시트를 닫는 것은 다른 선택이 아니다");
  assert.equal(keepPickFor(p, "c1"), p);
  assert.equal(keepPickFor(p, "c2"), null);
  assert.equal(keepPickFor(null, "c1"), null);
  assert.equal(isEmphasized("c1", null, "c1"), true);
  assert.equal(isEmphasized("c2", "c2", "c1"), true);
  assert.equal(isEmphasized("c3", "c2", "c1"), false);
  assert.equal(isEmphasized("c3", null, null), false);
  const m = pickMarker(p!);
  assert.equal(m.brandPin, true);
  assert.equal(m.selected, true);
  assert.equal(m.infoHtml, "");

  const sel = map.slice(map.indexOf("const handleSearchSelectComplex = useCallback("), map.indexOf("const handleInfoLoaded"));
  assert.match(sel, /setSearchPick\(makeSearchPick\(inList\.id, inList\.name, inList\.lat, inList\.lng\)\);/);
  assert.match(sel, /setCenter\(\{ lat: it\.lat, lng: it\.lng \}\);[\s\S]*?setSearchPick\(makeSearchPick\(item\.id, item\.name, it\.lat, it\.lng\)\);/);
  assert.match(sel, /handleSearchSelectAddress[\s\S]*?setSearchPick\(null\);/);
  assert.match(map, /setSearchPick\(\(prev\) => keepPickFor\(prev, infoComplex\?\.id \?\? null\)\);\s*\}, \[infoComplex\?\.id\]\);/);
  assert.equal((map.match(/selected: isEmphasized\((?:d|p)\.id, infoId, pickId\)/g) ?? []).length, 2, "말풍선 · 포인트 둘 다");
  assert.match(map, /searchPick && !input\.some\(\(m\) => m\.id === searchPick\.id\) \? \[\.\.\.input, pickMarker\(searchPick\)\] : input/);
  const close = map.slice(map.indexOf("const closeInfoPanel = useCallback"), map.indexOf("const openInfoPanel"));
  assert.doesNotMatch(close, /setSearchPick/, "닫아도 강조는 남는다");
});

test("35 · /search 최근 검색 — 3개까지 · 누르면 검색 · 지우기 하나 · 저장은 공유 키", () => {
  assert.equal(RECENT_SEARCH_SHOWN, 3);
  assert.ok(RECENT_SEARCH_MAX >= RECENT_SEARCH_SHOWN, "헤더 검색과 같은 저장(5개)");
  assert.deepEqual(shownRecentSearches(["a", " b ", "", "c", "d", "e"]), ["a", "b", "c"]);
  assert.deepEqual(shownRecentSearches([]), []);
  const block = search.slice(search.indexOf('data-testid="search-recent"'), search.indexOf("추천 검색"));
  assert.ok(block.length > 0);
  assert.match(block, /recentShown\.map\(\(k\) => \(/);
  assert.match(block, /onClick=\{\(\) => runSearch\(k\)\}/);
  assert.equal((block.match(/>\s*지우기\s*</g) ?? []).length, 1);
  assert.doesNotMatch(block, /전체 삭제|removeRecent|✕/, "줄마다 ✕ 없음");
  assert.match(search, /\{recentShown\.length > 0 && \(/);
  assert.match(search, /\{!hasQuery && \(/, "검색어가 없을 때만");
});

test("36 · 검색 결과 단지 줄 — 오른쪽 노트 쓰기 · 본문 링크는 단지 화면 · 링크 안 링크 없음", () => {
  assert.equal(complexNoteHref({ id: "c1", name: "은마", region: "서울 강남구" }), "/notes/new?apt=%EC%9D%80%EB%A7%88&region=%EC%84%9C%EC%9A%B8+%EA%B0%95%EB%82%A8%EA%B5%AC&complexId=c1");
  const u = new URL(complexNoteHref({ id: "kapt:A1", name: "래미안(1단지)", region: "서울 서초구" }), "https://x.test");
  assert.equal(u.pathname, "/notes/new");
  assert.equal(u.searchParams.get("apt"), "래미안(1단지)");
  assert.equal(u.searchParams.get("region"), "서울 서초구");
  assert.equal(u.searchParams.get("complexId"), "kapt:A1");
  assert.equal(new URL(complexNoteHref({ id: "mock-1", name: "가" }), "https://x.test").searchParams.get("complexId"), null);
  assert.equal(complexNoteHref({}), "/notes/new");

  const row = search.slice(search.indexOf("if (r.complex) {"), search.indexOf("if (r.news) {"));
  assert.ok(row.length > 0);
  assert.match(row, /href=\{hrefFor\(g\.key, r\.id\)\}/, "본문은 단지 화면");
  assert.match(row, /href=\{complexNoteHref\(\{ id: r\.complex\.id, name: r\.complex\.name, region: r\.complex\.region \}\)\}/);
  assert.match(row, />\s*노트 쓰기\s*<\/Link>/);
  /* 링크 둘은 형제 — 첫 링크가 닫힌 뒤에 둘째 링크가 열린다 */
  const firstClose = row.indexOf("</Link>");
  const second = row.indexOf("<Link", row.indexOf("<Link") + 1);
  assert.ok(firstClose > 0 && second > firstClose, "링크 안 링크 없음");
  assert.doesNotMatch(row, /btn-primary/, "글자 단추");
});
