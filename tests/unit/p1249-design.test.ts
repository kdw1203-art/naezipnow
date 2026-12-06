/* [1249] 디자인 17가지 — 소유자 승인("다 진행해줘"). 새 도우미의 동작 + 화면 꼴의 핵심 한 줄씩 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shortBuilderName } from "../../app/complex/[id]/complex-v2-model.ts";
import { shortDiffLabel } from "../../lib/market/deal-cards-view.ts";
import { iosHintHiddenOn } from "../../lib/client/pwa-install-prompt.ts";
import { radarRow } from "../../lib/notes/note-preview.ts";

const read = (p: string) => readFileSync(p, "utf8");

test("12 · 건설사 한 줄 — 법인 표기 · 조합 이름 정리 · 첫 회사 + 외 N", () => {
  assert.equal(shortBuilderName("현대건설(주),삼성물산(주),개포주공1단지재건축정비사업조합"), "현대건설 외 1");
  assert.equal(shortBuilderName("현대건설·HDC현대산업개발·삼성물산"), "현대건설 외 2");
  assert.equal(shortBuilderName("(주)부영"), "부영");
  assert.equal(shortBuilderName("주식회사 한양"), "한양");
  assert.equal(shortBuilderName("반포주공재건축정비사업조합"), "반포주공재건축조합");
  assert.equal(shortBuilderName("삼성물산"), "삼성물산");
  assert.equal(shortBuilderName(""), null);
  assert.equal(shortBuilderName(null), null);
  const strip = read("app/complex/[id]/ComplexOverviewStrip.tsx");
  assert.match(strip, /shortBuilderName\(c\.value\)/);
  assert.doesNotMatch(strip, /line-clamp-2 break-words/, "모든 칸 한 줄");
});

test("5 · 실거래 줄 — 비교 이름 줄임 · 오늘의 실거래 · 동네 신고가가 같은 줄 목록", () => {
  assert.equal(shortDiffLabel("직전 거래 대비"), "직전");
  assert.equal(shortDiffLabel("지난달 대비"), "지난달");
  assert.equal(shortDiffLabel("이전 최고가 대비"), "이전 최고");
  assert.match(read("app/today/page.tsx"), /<DealRowList cards=\{cards\} \/>/);
  assert.match(read("app/components/deals/RegionDealCards.tsx"), /DealRowList/);
});

test("10 · 홈 화면 추가 안내 — 쓰기 · 결제 · 로그인 · 지도에선 숨김", () => {
  for (const p of ["/notes/new", "/notes/abc/edit", "/subscription/checkout", "/payment/done", "/login", "/signup", "/map"]) {
    assert.equal(iosHintHiddenOn(p), true, p);
  }
  for (const p of ["/", "/notes", "/notes/abc", "/complex/x", "/today"]) assert.equal(iosHintHiddenOn(p), false, p);
});

test("6 · 뉴스 제목 — 폰 두 줄 전용 클래스(폰 배율 규칙 밖) · PC 한 줄", () => {
  const css = read("app/globals.css");
  assert.match(css, /\.news-title-2 \{\s*display: -webkit-box;[\s\S]*?-webkit-line-clamp: 2;/);
  assert.match(css, /\.news-row--thumb > \.news-row__when \{\s*grid-column: 2;\s*grid-row: 2;/);
  assert.match(read("app/town/news/NewsListClient.tsx"), /news-row__when/);
});

test("7 · 노트 카드 — Lab '자료' 배지 없음 · 작성자는 'Lab' 한 낱말", () => {
  const f = read("app/notes/notes-feed-client.tsx");
  assert.doesNotMatch(f, /n\.lab \? "자료"/);
  assert.match(f, /\{n\.lab \? "Lab" : n\.author\}/);
});

test("9 · 검색 지도 — 폰은 '지도로 보기' 한 줄로 접힘 · PC 는 처음부터 펼침", () => {
  const f = read("app/search/search-client.tsx");
  const map = f.slice(f.indexOf("function SearchResultMap("), f.indexOf("export function SearchClient("));
  assert.match(map, /지도로 보기/);
  assert.match(map, /matchMedia\?\.\("\(min-width: 768px\)"\)/);
  assert.match(map, /지도 접기/);
});

test("13 · 노트 레이더 — PC 옆 항목 점수표(레이더 유지)", () => {
  const f = read("app/notes/[id]/NoteVerdictCard.tsx");
  assert.match(f, /<ScoreRadar items=\{p\.radar\} \/>/);
  assert.match(f, /aria-label="항목 점수"/);
  /* 운영 확인에서 잡은 것 — 축 점수는 0~100. "60/5" · 막대 가득이 아니라 "3/5" · 60% */
  assert.deepEqual(radarRow(60), { width: 60, label: "3/5" });
  assert.deepEqual(radarRow(80), { width: 80, label: "4/5" });
  assert.deepEqual(radarRow(75), { width: 75, label: "3.8/5" });
  assert.deepEqual(radarRow(130), { width: 100, label: "5/5" });
  assert.equal(radarRow(null), null);
  assert.match(f, /radarRow\(r\.score\)/);
  assert.doesNotMatch(f, /`\$\{r\.score\}\/5`/);
});

test("14 · 노트 끝 빈 상태 — 평가 · 댓글 0 이면 머리 · '없음' 줄 없음", () => {
  assert.match(read("app/notes/[id]/NoteComments.tsx"), /\{visibleCount > 0 && <div className="t-body font-bold text-ink">댓글 \{visibleCount\}<\/div>\}/);
  assert.doesNotMatch(read("app/notes/[id]/NoteComments.tsx"), />댓글 없음</);
  assert.doesNotMatch(read("app/notes/[id]/NoteRating.tsx"), />평가 없음</);
});

test("1 · 3 · 4 · PC 폭 · 노트 3열 · 홈 격자", () => {
  const home = read("app/page.tsx");
  assert.match(home, /<main id="main-content" className="mx-auto w-full max-w-\[1240px\]/);
  assert.equal((home.match(/desktopGrid/g) ?? []).length, 2);
  assert.match(home, /md:grid-cols-5 md:\[&>li:nth-child\(n\+6\)\]:hidden/, "PC 노트 격자는 다섯 칸 한 줄(여섯째 넘침 없음)");
  /* 실거래 격자 — 숨김 구간이 겹치지 않는다(덮어쓰기 "lg:…:block" 이 캐스케이드에서 져 lg 에서 3장만 보이던 것) */
  assert.match(home, /md:grid-cols-3 md:max-lg:\[&>li:nth-child\(n\+4\)\]:hidden lg:grid-cols-5 lg:\[&>li:nth-child\(n\+6\)\]:hidden/);
  assert.doesNotMatch(home, /:block"/);
  assert.match(read("app/globals.css"), /\.auto-slide-grid \{\s*display: grid;/);
  const feed = read("app/notes/notes-feed-client.tsx");
  assert.match(feed, /lg:grid-cols-\[240px_minmax\(0,1fr\)\]/);
  assert.match(feed, /md:grid-cols-2 xl:grid-cols-3/);
});

test("2 · 17 · 왼쪽 막대 숨김 · 분석 아이콘 잉크 단색", () => {
  assert.match(read("app/components/DesktopSideNav.tsx"), /pointer-events-none fixed left-0 top-1\/2[^`]*opacity-0/);
  const cat = read("app/analysis/tool-catalog.ts");
  assert.equal((cat.match(/iconClass: "glyph-mono bg-bg text-ink"/g) ?? []).length, 3);
  assert.match(read("app/globals.css"), /\.glyph-mono \{\s*--glyph-accent: currentColor;/);
});
