/* [1219 · 19–26] 노트 보기 — 사진 전체화면(스와이프 · 손가락 확대) · 점 표시 · 같은 단지 노트 3장 가로 · 공유 첫 방문 띠 ·
   목록 최근 본 지역 칩 · 뒤로 왔을 때 펴 둔 목록 되살리기 · PC 2열 격자. (22 "도움됐어요"는 새 표가 필요해 보류 — 보고서) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ZOOM_DOUBLE_TAP,
  ZOOM_MAX,
  ZOOM_MIN,
  clampPan,
  clampScale,
  isDoubleTap,
  pinchScale,
  toggleZoom,
  touchDistance,
  touchMidpoint,
} from "../../app/notes/[id]/photo-zoom";
import { SHARE_BAND_SEEN_KEY, isShareArrival, shouldShowShareBand } from "../../app/notes/[id]/share-arrival";
import { recentRegionChips, regionHasToken, regionTokens } from "../../app/notes/(index)/recent-region-chips";
import { FEED_STATE_MAX_EXTRA, feedStateKey, parseFeedState, serializeFeedState } from "../../app/notes/(index)/feed-restore";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

/* ── 19 · 손가락 확대 계산 ── */
test("19 · 확대 배율 — 1~4배로 묶고 두 손가락 거리 비율만큼", () => {
  assert.equal(clampScale(0.3), ZOOM_MIN);
  assert.equal(clampScale(9), ZOOM_MAX);
  assert.equal(clampScale(Number.NaN), ZOOM_MIN);
  assert.equal(pinchScale(1, 100, 200), 2);
  assert.equal(pinchScale(2, 100, 50), 1);
  assert.equal(pinchScale(3, 100, 400), ZOOM_MAX);
  assert.equal(pinchScale(1.5, 0, 100), 1.5, "시작 거리 0 — 배율 그대로");
  assert.equal(touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.deepEqual(touchMidpoint({ x: 0, y: 0 }, { x: 10, y: 20 }), { x: 5, y: 10 });
});

test("19 · 끌어 보기 — 1배면 이동 0 · 2배면 ±폭/2 안쪽", () => {
  assert.deepEqual(clampPan(50, 50, 1, 400, 300), { x: 0, y: 0 });
  assert.deepEqual(clampPan(500, -500, 2, 400, 300), { x: 200, y: -150 });
  assert.deepEqual(clampPan(30, -20, 2, 400, 300), { x: 30, y: -20 });
});

test("19 · 두 번 탭 — 300ms · 가까운 자리만 · 1배 ⇄ 2.5배", () => {
  assert.equal(toggleZoom(1), ZOOM_DOUBLE_TAP);
  assert.equal(toggleZoom(2.2), ZOOM_MIN);
  assert.equal(isDoubleTap(null, { t: 100, x: 0, y: 0 }), false);
  assert.equal(isDoubleTap({ t: 0, x: 0, y: 0 }, { t: 250, x: 5, y: 5 }), true);
  assert.equal(isDoubleTap({ t: 0, x: 0, y: 0 }, { t: 400, x: 0, y: 0 }), false);
  assert.equal(isDoubleTap({ t: 0, x: 0, y: 0 }, { t: 100, x: 80, y: 0 }), false);
});

test("19 · 전체화면 보기 — 지연 로드 그대로 · touch-none 무대 · transform · 스와이프 넘김", () => {
  const carousel = read("app/notes/[id]/NotePhotoCarousel.tsx");
  assert.match(carousel, /const NotePhotoLightbox = nextDynamic\(/, "누르기 전엔 안 내려온다");
  const lb = strip(read("app/notes/[id]/NotePhotoLightbox.tsx"));
  assert.match(lb, /fixed inset-0 z-\[120\] flex flex-col/, "화면 가득");
  assert.doesNotMatch(lb, /max-w-\[1100px\]/, "가운데 카드 없음");
  assert.match(lb, /touch-none/);
  assert.match(lb, /translate3d\(\$\{zoom\.x\}px, \$\{zoom\.y\}px, 0\) scale\(\$\{zoom\.s\}\)/);
  assert.match(lb, /horizontalSwipeDelta\(/);
  assert.match(lb, /onTouchMove=\{onTouchMove\}/);
  assert.match(lb, /from "\.\/photo-zoom"/);
  assert.ok(lb.includes('e.key !== "Tab"') && lb.includes("opener.focus()"), "포커스 트랩 · 복귀 그대로");
});

/* ── 20 · 점 표시 ── */
test("20 · 무대 아래 썸네일 줄 → 점 · n / total 은 그대로", () => {
  const c = strip(read("app/notes/[id]/NotePhotoCarousel.tsx"));
  const body = c.slice(c.indexOf("return ("));
  assert.doesNotMatch(body, /data-thumb=/, "썸네일 레일 없음");
  assert.doesNotMatch(c, /railRef/);
  assert.match(body, /data-dot=\{i\}/);
  assert.match(body, /\{idx \+ 1\} \/ \{total\}/, "장 수 표시 유지");
  assert.match(body, /aria-label=\{`\$\{i \+ 1\}번째 사진 보기`\}/);
});

/* ── 21 · 같은 단지 3장 가로 ── */
/* [1222 · 7] 가로 넘김 카드 세 장 → "다음으로" 한 줄 행 셋(같은 동네 · 시군구 → 최신 채움). 고르기는 lib/notes/related-order pickNextNotes
   (같은 단지 앞줄 = orderRelatedByApt 그대로) — 상한 3 은 남고, 가로 넘김 클래스 단언은 새 꼴(행 목록)로 바꿨다 */
test("21 · 다른 노트 — 상한 3 · 한 줄 행 · 같은 단지 먼저(풀 전체)", () => {
  const r = strip(read("app/notes/[id]/RelatedNotes.tsx"));
  assert.match(r, /const RELATED_CAP = 3;/);
  assert.match(r, /pickNextNotes\(notes, \{ id: currentId, region, aptName: currentApt \}, RELATED_CAP\)/);
  const lib = strip(read("lib/notes/related-order.ts"));
  assert.match(lib, /orderRelatedByApt\(near, current\.aptName\)/);
  assert.doesNotMatch(r, /snap-x|overflow-x-auto/);
  assert.doesNotMatch(r, /sm:grid-cols-2/);
});

/* ── 23 · 공유 첫 방문 띠 ── */
test("23 · 공유 링크 첫 방문 — utm_source=share|kakao · 처음 · 비로그인만", () => {
  assert.equal(isShareArrival("?utm_source=share&utm_medium=note"), true);
  assert.equal(isShareArrival("?utm_source=kakao"), true);
  assert.equal(isShareArrival("?utm_source=naver"), false);
  assert.equal(isShareArrival(""), false);
  assert.equal(shouldShowShareBand({ search: "?utm_source=share", seen: false, authed: false }), true);
  assert.equal(shouldShowShareBand({ search: "?utm_source=share", seen: true, authed: false }), false, "한 번만");
  assert.equal(shouldShowShareBand({ search: "?utm_source=kakao", seen: false, authed: true }), false);
  assert.ok(SHARE_BAND_SEEN_KEY.startsWith("nz_"));
  const band = strip(read("app/notes/[id]/ShareArrivalBand.tsx"));
  assert.match(band, /내집나우 · 임장노트를 쓰고 모으는 곳 ›/);
  assert.match(band, /<Link href="\/"/);
  assert.match(band, /aria-label="안내 닫기"/);
  assert.match(band, /localStorage\.setItem\(SHARE_BAND_SEEN_KEY, "1"\)/, "띄우는 순간 표식");
  assert.doesNotMatch(band, /btn-primary|bg-primary\b/, "채움 없는 띠");
  const lazy = read("app/notes/[id]/NoteLazyParts.tsx");
  assert.match(lazy, /import\("\.\/ShareArrivalBand"\)/, "따로 받는 청크(talk-1051: 이 파일엔 ssr:false 를 두지 않는다)");
  assert.match(read("app/notes/[id]/(index)/page.tsx"), /realNote\.isPublic && !isOwner && <ShareArrivalBandLazy \/>/);
});

/* ── 24 · 최근 본 지역 칩 ── */
test("24 · 최근 본 지역 칩 — 목록에 있는 낱말만 · 구체적인 것부터 · 시각순 3칸", () => {
  assert.deepEqual(regionTokens(" 서울  송파구 가락동 "), ["서울", "송파구", "가락동"]);
  assert.equal(regionHasToken("서울 송파구 가락동", "송파구"), true);
  assert.equal(regionHasToken("서울 송파구 가락동", "송파"), false);
  const notes = ["서울 송파구 가락동", "서울 강남구 대치동", "경기 성남시 분당구", "판교"];
  const chips = recentRegionChips(
    [
      { region: "서울 송파구 잠실동", at: 5 }, // 잠실동 없음 → 송파구
      { region: "서울 강남구 대치동", at: 9 }, // 대치동
      { region: "서울", at: 8 }, // 시·도 한 낱말 — 목록에 단독 "서울" 없음
      { region: "부산 해운대구", at: 7 }, // 목록에 없음
      { region: "판교", at: 6 },
      { region: "경기 성남시 분당구", at: 1 },
    ],
    notes,
  );
  assert.deepEqual(chips, ["대치동", "판교", "송파구"]);
  assert.deepEqual(recentRegionChips([{ region: "서울 송파구", at: 1 }], []), []);
});

test("24 · 목록 — 칩은 따로 받는 청크 · useRecentComplexes 재사용 · 같은 지역 고르기", () => {
  const f = strip(read("app/notes/notes-feed-client.tsx"));
  assert.match(f, /const RecentRegionChips = nextDynamic\(\(\) => import\("\.\/\(index\)\/RecentRegionChips"\)[^\n]*ssr: false/);
  assert.doesNotMatch(f, /from "@\/app\/components\/RecentComplexes"/, "목록 번들에 훅을 직접 싣지 않는다");
  assert.match(f, /<RecentRegionChips noteRegions=\{noteRegions\} value=\{regionPick\} onPick=\{setRegionPick\} \/>/);
  assert.match(f, /shortLabel\(n\) === regionPick \|\| regionHasToken\(n\.region, regionPick\)/);
  const chips = strip(read("app/notes/(index)/RecentRegionChips.tsx"));
  assert.match(chips, /useRecentComplexes\(\)/);
  assert.match(chips, /readRecentRegions\(\)/);
  assert.match(chips, /aria-pressed=\{value === c\}/);
});

/* ── 25 · 뒤로 왔을 때 펴 둔 목록 ── */
test("25 · 펴 둔 상태 — 첫 화면 그대로면 안 남긴다 · 상한 · 잘못된 값은 버린다", () => {
  const defaults = { cap: 10, filter: "최신" };
  assert.equal(serializeFeedState({ cap: 10, extra: [], reachedEnd: false, filter: "최신", regionPick: null }, defaults), null);
  const raw = serializeFeedState(
    { cap: 30, extra: [{ id: "a" }, { id: "b" }], reachedEnd: true, filter: "점수순", regionPick: "송파구" },
    defaults,
  );
  assert.ok(raw);
  const back = parseFeedState<{ id: string }>(raw, { minCap: 10, filters: ["최신", "점수순"] });
  assert.deepEqual(back, { cap: 30, extra: [{ id: "a" }, { id: "b" }], reachedEnd: true, filter: "점수순", regionPick: "송파구" });
  assert.equal(parseFeedState("{", { minCap: 10, filters: ["최신"] }), null);
  assert.equal(parseFeedState(null, { minCap: 10, filters: ["최신"] }), null);
  const odd = parseFeedState<{ id: string }>(JSON.stringify({ cap: 2, extra: [{ id: 1 }, null, { id: "x" }], filter: "인기" }), {
    minCap: 10,
    filters: ["최신", "점수순"],
  });
  assert.deepEqual(odd, { cap: 10, extra: [{ id: "x" }], reachedEnd: false, filter: "최신", regionPick: null });
  const many = Array.from({ length: FEED_STATE_MAX_EXTRA + 20 }, (_, i) => ({ id: String(i) }));
  const big = JSON.parse(serializeFeedState({ cap: 10, extra: many, reachedEnd: false, filter: "최신", regionPick: null }, defaults) ?? "{}");
  assert.equal(big.extra.length, FEED_STATE_MAX_EXTRA);
  assert.equal(feedStateKey("/notes?x=1"), "notes-feed:/notes?x=1");
});

test("25 · 목록 — 되살린 뒤 스크롤(feedRestored) · 떠날 때 sessionStorage", () => {
  const f = strip(read("app/notes/notes-feed-client.tsx"));
  assert.match(f, /useScrollRestore\(scrollKey, notes\.length > 0 && feedRestored\)/);
  assert.match(f, /parseFeedState<FeedNote>\(window\.sessionStorage\.getItem\(key\)/);
  assert.match(f, /window\.sessionStorage\.setItem\(key, raw\)/);
  assert.match(f, /window\.addEventListener\("pagehide", persist\)/);
});

/* ── 26 · PC 2열 ── */
test("26 · 목록 — md+ 2열 격자 · 홍보 칸 · 더 보기는 두 칸", () => {
  const f = strip(read("app/notes/notes-feed-client.tsx"));
  /* [1249] owner-approved — 디자인 3: 넓은 PC 3열 */
  assert.match(f, /className="grid grid-cols-1 gap-2\.5 md:grid-cols-2 xl:grid-cols-3"/);
  /* [1230] owner-approved: 홍보가 비면 빈 칸이 격자 한 줄을 차지했다 → empty:hidden */
  /* [1249] owner-approved — 3열에서도 한 줄 전체 */
  assert.match(f, /<div className="col-span-full empty:hidden">\{promo\}<\/div>/);
  assert.match(f, /btn-soft col-span-full justify-self-center px-5 py-2\.5 t-body font-bold/);
});
