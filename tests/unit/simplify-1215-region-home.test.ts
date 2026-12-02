/* [1215 간결] 지역 화면 · 홈 — 소유자 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" + "기능은 2번 안에 · 접기 안에 접기 없음".
   소스 잠금(정규식) + 순수 함수. 항목 번호는 1215 지시서. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("34 · 시장 흐름 줄 — 숫자 줄만 본문 · 줄 끝 설명은 ⓘ · 기준은 푸터(숫자는 그대로)", async () => {
  const { splitMarketRead } = await import("../../app/region/[id]/market-read-lines");
  const r = splitMarketRead([
    "매매가격지수 · 2025년 11월 이후 11개월 ▼3.9% · 최고 2026년 6월 · 최저 2026년 10월 · 최근 3개월 3개월 연속 내림세 · 한국부동산원 지수 기준",
    "매매 신고 2026년 9월 123건 · 전월 92건 대비 ▲34% · 최근 7개월 월평균 204건 · 한산 · 국토교통부 신고 기준 · 신고 지연분 이후 반영",
    "전세가율 44.5% · 전세가 ÷ 매매가 · 높을수록 갭 작음",
    "입주 예정 단지 1곳 · 세대수 공개분 합계 87세대 · 입주 집중 시기 = 전세 공급 증가",
    "모르는 꼬리 · 그대로",
  ]);
  assert.deepEqual(
    r.lines.map((l) => l.text),
    [
      "매매가격지수 · 2025년 11월 이후 11개월 ▼3.9% · 최고 2026년 6월 · 최저 2026년 10월 · 최근 3개월 3개월 연속 내림세",
      "매매 신고 2026년 9월 123건 · 전월 92건 대비 ▲34% · 최근 7개월 월평균 204건 · 한산",
      "전세가율 44.5%",
      "입주 예정 단지 1곳 · 세대수 공개분 합계 87세대",
      "모르는 꼬리 · 그대로",
    ],
  );
  assert.equal(r.lines[2].term, "jeonse-garyul");
  assert.equal(r.lines[2].how, "전세가 ÷ 매매가 · 높을수록 갭 작음");
  assert.equal(r.lines[3].term, "ipju-mulryang");
  assert.equal(r.lines[0].term, undefined);
  assert.deepEqual(r.notes, ["한국부동산원 지수 기준", "국토교통부 신고 기준 · 신고 지연분 이후 반영"]);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.match(page, /\{l\.term \? <Explain term=\{l\.term\} how=\{l\.how\} \/> : null\}/);
  assert.match(page, /<FooterNote label="시장 흐름">\{notes\.join\(" · "\)\}<\/FooterNote>/);
  assert.doesNotMatch(page, /marketRead\.paragraphs\.map/);
});

test("35 · 단지별 현황 행 — 메타 한 줄(연식 · 12개월 건수) · 넘치면 말줄임", () => {
  const src = strip(read("app/region/[id]/RegionComplexList.tsx"));
  assert.doesNotMatch(src, /대표 \$\{s\.representativeAreaM2\}㎡/);
  assert.doesNotMatch(src, /평균 평당/);
  assert.match(src, /s\.buildYear \? `\$\{s\.buildYear\}년` : null,\s*`12개월 \$\{s\.txCount12m\.toLocaleString\("ko-KR"\)\}건`,/);
  assert.match(src, /<span className="truncate t-caption text-text-3">/);
});

test("36 · 새 소식 알림 = 탭 줄 오른쪽 벨 하나(같은 구독 · 이름은 aria-label · title)", () => {
  const bell = read("app/components/region/RegionNewsBell.tsx");
  assert.match(bell, /^"use client";/);
  assert.match(bell, /scope: "news"/);
  assert.match(bell, /alertEnabled: true/);
  assert.match(bell, /const name = `‘\$\{q\}’ 새 소식 알림`;/);
  assert.match(bell, /aria-label=\{text\}\s+title=\{text\}/);
  assert.match(bell, /useReturnHref\("login"\)/);
  assert.match(bell, /min-h-10 w-10/, "40px 탭 칸");
  const sw = strip(read("app/components/region/RegionSwitcher.tsx"));
  assert.match(sw, /\{children\}\s*\{trailing\}\s*<button/);
  const tabs = strip(read("app/components/region/RegionTabs.tsx"));
  assert.match(tabs, /trailing=\{trailing\}>/);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.match(page, /trailing=\{<RegionNewsBell query=\{name\} label=\{`\$\{name\} 새 소식`\} \/>\}/);
  assert.match(page, /const bellInTabs = Boolean\(catalogEntry && !catalogEntry\.retired\);/);
  /* 알약 단추는 탭 줄이 없는 지역에만 */
  assert.equal((page.match(/<KeywordAlertButton /g) ?? []).length, 2);
  assert.equal((page.match(/\{!bellInTabs && \(/g) ?? []).length, 2);
});

test("37 · 평형대별 매매 실거래 — 막대 하나(건수 + 중앙값 글자) · 같은 건수를 되풀이하던 표 없음", () => {
  const page = strip(read("app/region/[id]/page.tsx"));
  const at = page.indexOf("평형대별 매매 실거래");
  const sec = page.slice(at, page.indexOf("입주 예정 물량", at));
  assert.ok(at > 0 && sec.length > 0);
  assert.doesNotMatch(sec, /<table/);
  assert.doesNotMatch(sec, /HScroll/);
  assert.match(sec, /note: `중앙 \$\{formatKrwShort\(b\.medianKrw\)\}`/);
  assert.equal((sec.match(/<MiniBar/g) ?? []).length, 1);
  assert.doesNotMatch(page, /import \{ HScroll \}/);
});

test("38 · 29 · 추세선 — 신고 중인 달은 선 끝 옅은 점 · 최고/최저가 지금 칸이면 표식 없음 · 높이 152", async () => {
  const sl = read("app/components/viz/ScrubLine.tsx");
  assert.match(sl, /pending\?: readonly ScrubPending\[\];/);
  assert.match(sl, /export type ScrubPending = \{ label: string; fullLabel\?: string; value: number \};/);
  assert.match(sl, /const isPending = \(i: number\) => i \+ start >= mainLen;/);
  assert.match(sl, /opacity=\{isPending\(p\.i\) \? 0\.5 : undefined\}/);
  assert.match(sl, /actPending \? "신고 중"/);
  assert.match(sl, /layout\.maxAt !== null && layout\.maxAt !== idleI/);
  assert.match(sl, /layout\.minAt !== null && layout\.minAt !== idleI/);
  /* 하위 호환 — pending 이 없으면 예전 배열 그대로 */
  assert.match(sl, /pend\.length > 0 \? \[\.\.\.values, \.\.\.pend\.map\(\(p\) => p\.value\)\] : values/);
  const card = strip(read("app/region/[id]/RegionTrendCard.tsx"));
  assert.match(card, /pending=\{cur\.pendingLine\}/);
  assert.match(card, /height=\{152\}/);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.match(page, /pending=\{rentOpen\.map\(/);
  const { buildRegionTrendDatasets } = await import("../../app/region/[id]/region-trends");
  const months = ["202601", "202602", "202603", "202604", "202605", "202606", "202607", "202608", "202609", "202610", "202611"];
  const ds = buildRegionTrendDatasets({ name: "강남구", indexSeries: [], jeonseSeries: [], volume: months.map((m, i) => ({ month: m, count: 100 + i })), now: new Date("2026-11-29T00:00:00Z") });
  const vol = ds.find((d) => d.key === "volume");
  assert.ok(vol?.pendingLine && vol.pendingLine.length > 0);
  assert.equal(vol.pendingLine.length, vol.pending?.length);
  assert.equal(vol.pendingLine[vol.pendingLine.length - 1].value, 110);
  assert.equal(vol.caption, undefined, "신고 중 칸이 선 위에 있으면 '신고가 끝난 달' 꼬리표 없음");
});

test("14 · 추세선 머리 등락 = 공용 <Delta>(▲ 빨강 · ▼ 파랑 · 보합)", () => {
  const sl = read("app/components/viz/ScrubLine.tsx");
  assert.match(sl, /import \{ Delta \} from "@\/app\/components\/num\/Delta";/);
  assert.match(sl, /<HeadDelta curr=\{shown\.v\} base=\{base\} format=\{format\} \/>/);
  assert.doesNotMatch(sl, /DELTA_ARROW\[change\.dir\]/);
});

test("48 · 최근 본 지역 저장소 — 같은 지역 한 칸 · 최신순 · 저장 불가면 조용히 없음 · 단지와 섞어 최대 3칸", async () => {
  const m = await import("../../lib/client/recent-viewed");
  assert.deepEqual(
    m.normalizeRecentRegions([
      { id: "gangnam", name: "강남구", at: 1 },
      { id: "mapo", name: "마포구", at: 3 },
      { id: "gangnam", name: "강남구", at: 5 },
      { bad: true },
      { id: "", name: "x", at: 9 },
    ]).map((r) => `${r.id}@${r.at}`),
    ["gangnam@5", "mapo@3"],
  );
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  const prev = g.window;
  g.window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    dispatchEvent: () => true,
  };
  try {
    m.recordRegionView({ id: "gangnam", name: "강남구" }, 10);
    m.recordRegionView({ id: "mapo", name: "마포구" }, 20);
    m.recordRegionView({ id: "gangnam", name: "강남구" }, 30);
    assert.deepEqual(m.readRecentRegions().map((r) => r.id), ["gangnam", "mapo"]);
    g.window = { localStorage: { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } }, dispatchEvent: () => true };
    assert.deepEqual(m.readRecentRegions(), []);
    m.recordRegionView({ id: "x", name: "x" });
  } finally {
    g.window = prev;
  }
  const chips = m.mergeRecentChips(
    [
      { id: "c1", name: "은마", at: 50 },
      { id: "c2", name: "개포우성2", at: 5 },
    ],
    [
      { id: "gangnam", name: "강남구", at: 40 },
      { id: "mapo", name: "마포구", at: 30 },
    ],
    (id) => `/complex/${id}`,
  );
  assert.deepEqual(chips.map((c) => `${c.kind}:${c.label}:${c.href}`), ["complex:은마:/complex/c1", "region:강남구:/region/gangnam", "region:마포구:/region/mapo"]);
  assert.equal(m.RECENT_CHIPS_MAX, 3);
  /* 지역 화면이 방문을 남긴다 · 홈 검색 칩 줄 맨 앞(기록 있을 때만) */
  assert.match(strip(read("app/region/[id]/page.tsx")), /<RegionViewRecorder id=\{id\} name=\{name\} \/>/);
  assert.match(read("app/region/[id]/RegionViewRecorder.tsx"), /recordRegionView\(\{ id, name \}\)/);
  /* [1215] 홈 칩 줄의 "최근 본" 칩은 넣지 않는다([1210] 소유자 "이건 지워줘") — 저장소만 잠근다 */
  assert.doesNotMatch(read("app/components/home/HomeHeroSearch.tsx"), /mergeRecentChips/);
  assert.doesNotMatch(strip(read("app/components/home/HomeHeroSearch.tsx")), /recentChips/);
});

test("23 · 검색 0건 — 이름이 비슷한 단지 셋", () => {
  const hero = read("app/components/home/HomeHeroSearch.tsx");
  assert.match(hero, /const SIMILAR_MAX = 3;/);
  assert.match(hero, /setSimilar\(\(r\?\.suggestions \?\? \[\]\)\.slice\(0, SIMILAR_MAX\)\.map\(complexItem\)\)/);
});

test("[1215] 홈 아래 구조는 그대로 — 지역 동향 · 실거래 · 거래 많은 단지 카드 셋(소유자가 되돌린 재구성 없음)", () => {
  const home = strip(read("app/page.tsx"));
  assert.doesNotMatch(home, /HomeTabCard/);
  /* [1216] 소유자 "지도 · 매매지수 · 지역 동향 · 6개월 거래 단지 등 다 없애고 임장노트 작성 위주의 홈" — 카드 셋은 홈에서 걷혔다 ·
     홈 = 노트 쓰기 판 + 공개 임장노트 */
  assert.doesNotMatch(home, /지역 동향|<HomeRecentDeals|<HomeHubLinks/);
  assert.match(home, /<NoteStartSearch(?: tone="dark")? \/>/);
  /* [1235] 홈 줄 제목은 공용 규칙(HOME_TITLE = "m-0 t-section text-ink") */
  assert.match(home, /<h2 id="home-notes-h" className=\{HOME_TITLE\}>공개 임장노트<\/h2>/);
  /* 지역 머리(네이비 큰 숫자 카드 · 칩 셋 · 바꾸기)는 그대로 */
  const hero = strip(read("app/region/[id]/RegionHero.tsx"));
  assert.match(hero, /<MarketFigures\s/);
  assert.match(strip(read("app/components/region/RegionSwitcher.tsx")), /\{open \? "닫기" : "바꾸기"\}/);
});
