/* [1218] 소유자 승인 간결화 50건 중 지도(/map) 몫 34~38.
 *  34 폰 "지도 / 목록" 보기 기억(localStorage nz_map_view · try/catch · 주소가 목적지를 말하면 복원 안 함)
 *  35 목록 카드 "표본 부족" 꼬리표 → 가격 회색(text-text-3)
 *  36 걸린 필터 → 칩 줄은 "필터 N" 단추 하나(요약 글줄 · 초기화는 칩 줄에서 걷음 · 초기화는 패널 아래 하나)
 *  37 내 노트 레이어 — 로그인 + 노트 있으면 기본 켬 · 손으로 고른 적 없으면 저장값이 덮지 않음
 *  38 목록 카드 노트 수 — 공개 노트 수는 싼 출처가 없어 내 노트 수(덧입힘)만 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MOBILE_VIEW_STORAGE_KEY,
  readStoredMobileView,
  urlForcesMobileView,
  writeStoredMobileView,
} from "../../lib/map/mobile-view-pref";
import { deltaLabel, isLowSample } from "../../lib/map/trade-stats";
import { defaultMyNotesLayer } from "../../lib/map/entry-params";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const map = strip(read("app/map/map-client.tsx"));

function memStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    dump: () => Object.fromEntries(m),
  };
}
const throwing = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

test("34 · 보기 기억 — 저장 · 복원 · 주소가 목적지면 복원 안 함 · 막힌 저장소는 조용히", () => {
  assert.equal(MOBILE_VIEW_STORAGE_KEY, "nz_map_view");
  const st = memStorage();
  writeStoredMobileView("list", st);
  assert.deepEqual(st.dump(), { nz_map_view: "list" });
  assert.equal(readStoredMobileView("", st), "list");
  /* idle 이 써 두는 카메라 · 레이어 값은 목적지가 아니다 */
  assert.equal(readStoredMobileView("?lat=37.5&lng=127&z=14&layers=redev", st), "list");
  for (const q of ["?complexId=x", "?noteId=1", "?region=서울", "?q=래미안", "?apt=a", "?from=welcome", "?filter=redev"]) {
    assert.equal(urlForcesMobileView(q), true, q);
    assert.equal(readStoredMobileView(q, st), null, q);
  }
  assert.equal(readStoredMobileView("", memStorage({ nz_map_view: "grid" })), null, "모르는 값은 버린다");
  assert.equal(readStoredMobileView("", throwing), null);
  assert.doesNotThrow(() => writeStoredMobileView("map", throwing));
  assert.equal(readStoredMobileView("", null), null);
});

test("34 · map-client — 마운트 뒤 복원(목적지 진입 제외) · 토글 단추만 저장", () => {
  assert.match(map, /const saved = readStoredMobileView\(search, safeLocalStorage\(\)\);\s*if \(saved\) setMobileView\(saved\);/);
  const restore = map.slice(map.indexOf("const saved = readStoredMobileView") - 300, map.indexOf("const saved = readStoredMobileView"));
  assert.match(restore, /if \(hasEntryFocus\) return;/);
  assert.equal((map.match(/writeStoredMobileView\(/g) ?? []).length, 1, "저장은 토글 한 곳");
  assert.match(map, /const next = mobileView === "map" \? "list" : "map";\s*setMobileView\(next\);\s*writeStoredMobileView\(next, safeLocalStorage\(\)\);/);
});

test("35 · 목록 카드 — 표본 적으면 가격 회색 · 꼬리표 없음", () => {
  assert.equal(isLowSample(2), true);
  assert.equal(isLowSample(3), false);
  assert.equal(isLowSample(null), false, "건수를 모르면 판단 안 함");
  /* 헬퍼 규칙(단지 패널 등)은 그대로 — 목록 카드만 꼬리표 대신 색 */
  assert.equal(deltaLabel(5, 2).lowSample, true);
  const card = map.slice(map.indexOf("{visibleDanji.map((d) => ("), map.indexOf("{listRemaining > 0 && ("));
  /* [1220] 한 줄 카드 — 가격이 t-body 로 줄었지만 표본 적은 값은 여전히 회색 */
  assert.match(card, /isLowSample\(d\.latestDealCount\) \? \(\s*<span className="shrink-0 t-body font-bold tabular-nums text-text-3"/);
  assert.doesNotMatch(card, /표본 부족/);
  assert.ok(!/표본 부족/.test(map), "지도 화면 글자에 표본 부족 없음");
});

test("36 · 걸린 필터 → 칩 줄은 \"필터 N\" 단추 하나 · 초기화는 패널 아래", () => {
  const bar = map.slice(map.indexOf("const filterBar = ("), map.indexOf("const cxMatchCount = useMemo"));
  assert.match(bar, /\{filterActive \? `필터 \$\{activeCount\}` : "필터"\}/);
  assert.doesNotMatch(bar, /map-filter-summary/, "요약 글줄 없음");
  assert.doesNotMatch(bar, /onClick=\{resetFilters\}/, "칩 줄 초기화 없음");
  assert.doesNotMatch(bar, /rounded-full bg-primary px-1/, "채운 파랑 배지 없음");
  const panel = map.slice(map.indexOf("const filterPanel = filtersExpanded"), map.indexOf("const [clusterMode, setClusterMode]"));
  assert.match(panel, /\{filterActive \? \(\s*<button\s+type="button"\s+onClick=\{resetFilters\}[\s\S]{0,200}>\s*초기화\s*<\/button>/);
});

test("37 · 내 노트 레이어 — 로그인 + 노트 있으면 켬 · 고른 적 없으면 저장값이 덮지 않음", () => {
  assert.equal(defaultMyNotesLayer(false, 3), false);
  assert.equal(defaultMyNotesLayer(true, 2), true);
  assert.equal(defaultMyNotesLayer(true, 0), false, "노트 0건이면 빈 레이어를 켜지 않는다");
  assert.equal(defaultMyNotesLayer(true, null), true, "노트 수를 못 읽으면 예전처럼 켬");
  const lazy = strip(read("app/map/MapClientLazy.tsx"));
  assert.match(lazy, /initialMyNotes: defaultMyNotesLayer\(personal\.signedIn, personal\.noteCount\),/);
  assert.match(map, /if \(typeof p\.myNotes === "boolean" && p\.myNotesChosen === true\) \{/);
  assert.match(map, /myNotes: myNotesChosenRef\.current \? showMyNotes : undefined,/);
  assert.match(map, /myNotesManualRef\.current = true;\s*myNotesChosenRef\.current = true;\s*setShowMyNotes\(\(v\) => !v\);/);
});

test("38 · 목록 카드 노트 수 — 내 노트 수(덧입힌 d.note)만", () => {
  const card = map.slice(map.indexOf("{visibleDanji.map((d) => ("), map.indexOf("{listRemaining > 0 && ("));
  assert.match(card, /\{d\.note \? <span className="font-bold text-text-2"> · 내 \{d\.note\}<\/span> : null\}/);
});

test("[1220] 목록 카드 한 줄 — 이름 · 연식 · 동 · 가격이 한 줄(세로 쌓기 없음)", () => {
  const card = map.slice(map.indexOf("{visibleDanji.map((d) => ("), map.indexOf("{listRemaining > 0 && ("));
  assert.match(card, /cv-auto card flex min-w-0 items-baseline gap-2/);
  assert.doesNotMatch(card, /flex-col/);
  assert.match(card, /min-w-0 flex-1 truncate/);
});

test("[1220] 단지 화면 — 「공공데이터 자동 계산」 · 「기준 · 한국부동산원」 꼬리 문구 생략", () => {
  const hub = readFileSync("app/complex/[id]/hub-client.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
  const rr = readFileSync("app/complex/[id]/RegionRelative.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(hub, /공공데이터 자동 계산/);
  assert.doesNotMatch(rr, /기준 · 한국부동산원/);
});
