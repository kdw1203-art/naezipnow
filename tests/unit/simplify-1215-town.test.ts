/* [1215 · 동네 · 입구 통폐합] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결 · 내용은 직관" + "기능은 2번 안에 · 접기 안에 접기 없음".
   동네 허브(22 · 23 · 24 · 41) · 청약(25 · 26 · 42) · 공매(27 · 28) · 뉴스룸(29 · 30 · 31) · 정비사업(32 · 33 · 4) · 묶음 탭(3 · 5 · 6 · 7 · 8 · 9) 잠금 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { APPLY_TABS, ASK_TABS, HELP_TABS, PARTNER_TABS, POINT_TABS, REDEV_TABS } from "../../app/town/hub-tabs.ts";
import { GUIDE_TABS, REPORT_TABS } from "../../lib/nav/section-tabs.ts";
import { groupUpcoming } from "../../app/apply/apply-upcoming.ts";
// @ts-expect-error — .mjs 스크립트(타입 없음)
import { measure } from "../../scripts/check-simple-ui.mjs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const pageFor = (href: string) => {
  const p = href.split("?")[0];
  const cands = [`app${p}/page.tsx`, `app${p}/(index)/page.tsx`];
  return cands.find((c) => existsSync(c));
};

test("22 · 23 · 24 동네 허브 — 이웃 글이 카테고리 줄 바로 아래 · 고르기는 검색칸 하나(지도 · 시·도 칩 · 실패 문구 없음) · 107곳 크롤 경로 그대로", () => {
  const hub = strip(read("app/town/page.tsx"));
  assert.doesNotMatch(hub, /RegionMapPicker|order-[12]/, "지도 없음 · 순서 뒤집기 없음");
  const nav = hub.indexOf("<TownCategoryNav />");
  /* [1222 · 20] 피드 요소는 return 앞 const feed 하나로 만들고, 글이 있으면 카테고리 줄 아래({!feedEmpty && feed}) ·
     0건이면 고르기 아래({feedEmpty && …feed}) 에 둔다 — "<TownFeed" 첫 자리 대신 그 두 자리를 본다 */
  const feed = hub.indexOf("{!feedEmpty && feed}");
  const index = hub.indexOf("<TownIndex markers={markers} openList={feedEmpty} />");
  const emptyFeed = hub.indexOf("{feedEmpty && <div className=\"mt-3\">{feed}</div>}");
  assert.ok(nav > 0 && nav < feed && feed < index && index < emptyFeed, "카테고리 줄 → 이웃 글 → 동네 홈 고르기 → (0건) 빈 상태 한 줄");
  assert.match(hub, /<TownHomeSearch markers=\{markers\} \/>/);
  assert.match(hub, /<details className="group mt-2 px-1" open=\{openList\}>[\s\S]*시·도별 전체 목록 \{total\}곳/, "107곳 링크는 목록 한 곳([1252 · 5] 글 0건이면 펼침)");
  const search = strip(read("app/town/TownHomeSearch.tsx"));
  assert.match(search, /filterRegionMarkers\(markers, q, 8\)/, "제안 8곳 — 지도와 같은 검색 규칙");
  assert.match(search, /role="combobox"/);
  assert.doesNotMatch(search, /NaverMap|불러오기 실패|목록으로 고르기|role="tablist"/, "지도 SDK · 실패 문구 · 시/도 칩 없음");
  assert.match(search, /router\.push\(hits\[active\]\.href\)/, "Enter 는 고른 제안으로");
});

test("41 카테고리 줄 — 더보기 단추는 가로 밀기 레일 밖 줄 끝(페이드 마스크에 덮이지 않는다)", () => {
  const nav = strip(read("app/town/TownCategoryNav.tsx"));
  const rail = nav.indexOf("ref={railRef}");
  const railEnd = nav.indexOf("</div>", nav.indexOf("{shown.map("));
  const btn = nav.indexOf("onClick={() => setMoreOpen((v) => !v)}");
  assert.ok(rail > 0 && railEnd > rail && btn > railEnd, "단추는 레일이 닫힌 뒤");
  const railTag = nav.slice(rail, nav.indexOf(">", nav.indexOf("className=", rail)));
  assert.match(railTag, /overflow-x-auto/);
  assert.match(railTag, /mask-image/);
  assert.match(railTag, /min-w-0 flex-1/, "레일만 줄고 단추는 제 폭");
});

test("42 경로 줄 = 제목 중복 → 제목만(청약 · 공매 · 입주 · 정비사업 · 청약 캘린더 · 리포트 · 임장 가이드 · 용어 · 상점)", () => {
  for (const f of ["app/apply/(index)/layout.tsx", "app/auctions/layout.tsx", "app/supply/layout.tsx", "app/redevelopment/(index)/layout.tsx", "app/reports/(index)/layout.tsx"]) {
    assert.doesNotMatch(strip(read(f)), /breadcrumb=/, f);
  }
  assert.doesNotMatch(strip(read("app/apply/calendar/page.tsx")), /breadcrumb=/);
  assert.match(read("app/imjang/(index)/layout.tsx"), /<PageShell title="임장 가이드">/);
  assert.doesNotMatch(strip(read("app/glossary/page.tsx")), /breadcrumb=/);
  assert.doesNotMatch(strip(read("app/points/shop/page.tsx")), /breadcrumb=/);
});

test("25 · 26 청약 — 캘린더 입구는 목록 옆 탭 한 칸(머리 큰 단추 없음) · 7일 접수는 날짜 머리 한 번", () => {
  assert.deepEqual(APPLY_TABS.map((t) => t.href), ["/apply", "/apply/calendar"]);
  const page = strip(read("app/apply/(index)/page.tsx"));
  assert.match(page, /<TownHero href="\/apply" action=\{null\} \/>/, "heroCta(청약 캘린더) 안 그림");
  assert.match(page, /<SectionTabs tabs=\{APPLY_TABS\} current="\/apply" label="청약" \/>/);
  assert.match(strip(read("app/town/TownHero.tsx")), /const actionNode = action !== undefined \?/);
  for (const f of ["app/apply/calendar/page.tsx", "app/apply/calendar/[week]/page.tsx"]) {
    assert.match(read(f), /<SectionTabs tabs=\{APPLY_TABS\} current="\/apply\/calendar" label="청약"/, f);
  }
  assert.doesNotMatch(strip(read("app/apply/calendar/page.tsx")), /경쟁률·특별공급 보기 ›/, "탭 줄과 같은 링크 한 번");
  const g = groupUpcoming([
    { kind: "접수" as const, date: "2026-11-30", it: { houseName: "A", region: "경기" } },
    { kind: "접수" as const, date: "2026-11-30", it: { houseName: "B", region: "전북" } },
    { kind: "마감" as const, date: "2026-11-30", it: { houseName: "C", region: "서울" } },
    { kind: "접수" as const, date: "2026-12-01", it: { houseName: "D", region: "서울" } },
  ]);
  assert.deepEqual(g.map((x) => [x.date, x.kind, x.items.length]), [["2026-11-30", "접수", 2], ["2026-11-30", "마감", 1], ["2026-12-01", "접수", 1]]);
  const strip2 = strip(read("app/apply/ApplyDailyStrip.tsx"));
  assert.match(strip2, /groupUpcoming\(upcoming\)\.map\(\(g\) =>/);
  assert.doesNotMatch(strip2, /\{mmdd\(u\.date\)\} \{u\.kind\}/, "행마다 날짜 · 구분 없음");
});

test("27 · 28 공매 — 시도 · 용도 칩은 각각 가로 한 줄 · 단추 하나 + 숫자 한 줄(온비드 링크는 요약 창 안)", () => {
  const a = strip(read("app/auctions/AuctionsClient.tsx"));
  for (const label of ["시도", "용도"]) {
    const re = new RegExp(`<div className="scroll-x-hidden-bar rise-in mb-[23] flex items-center gap-1\\.5 max-md:-mx-3\\.5 max-md:overflow-x-auto max-md:px-3\\.5 md:flex-wrap \\[&>\\*\\]:shrink-0" role="group" aria-label="${label}">`);
    assert.match(a, re, label);
  }
  assert.equal((a.match(/btn-primary/g) ?? []).length, 1, "채움 단추 하나");
  assert.equal((a.match(/저장 검색으로 알림 받기/g) ?? []).length, 1, "이름표(aria-label) 한 번");
  const summary = a.slice(a.indexOf('aria-label="공매 물건 요약"'), a.indexOf("</section>", a.indexOf('aria-label="공매 물건 요약"')));
  assert.match(summary, /진행 <strong[^>]*>\{activeTotal\.toLocaleString\(\)\}건<\/strong>/);
  assert.match(summary, /trigger="요약 ›"/);
  assert.ok(summary.indexOf("onbid.co.kr") > summary.indexOf("<PopupSheet"), "온비드 바로가기는 창 안");
  assert.doesNotMatch(a, /진행·예정 물건 \{activeTotal\.toLocaleString\(\)\}건\s*\{f\.usage/, "표 위 건수 줄 없음(숫자 줄과 같은 사실)");
});

test("29 · 30 · 31 뉴스룸 — 다이제스트는 탭 한 칸 · 건수는 숫자만 · 행 링크 아이콘 없음(행 전체가 링크)", () => {
  const head = strip(read("app/town/news/NewsHead.tsx"));
  assert.doesNotMatch(head, /actions=|\/digest/);
  const list = strip(read("app/town/news/NewsListClient.tsx"));
  const tabs = list.slice(list.indexOf('className="news-tabs rise-in mb-2"'), list.indexOf("</div>", list.indexOf('className="news-tabs rise-in mb-2"')));
  assert.match(tabs, /<Link href="\/digest" prefetch=\{false\}>\s*주간 다이제스트\s*<\/Link>/);
  assert.doesNotMatch(list.replace(/<FooterNote\b[\s\S]*?<\/FooterNote>/g, ""), /같은 사건은 한 건으로 묶음/);
  assert.match(list, /`\$\{allRows\.length\.toLocaleString\("ko-KR"\)\} \/ \$\{total\.toLocaleString\("ko-KR"\)\}건`/);
  const row = list.slice(list.indexOf("function NewsRowView("), list.indexOf("export function NewsListClient("));
  assert.doesNotMatch(row, /news-ext|name="link"|sourceUrl/, "원문 아이콘 없음");
  assert.match(row, /className="news-row__title min-w-0 self-center no-underline after:absolute after:inset-0"/, "제목 링크가 행 전체");
  assert.match(row, /news-row news-row--thumb relative/);
  assert.match(row, /className="news-tag relative z-10 no-underline"/, "관련 칩은 펼친 링크 위");
  assert.equal((row.match(/<Link\b/g) ?? []).length, 2, "제목 · 관련 둘(썸네일은 링크 아님)");
});

test("32 · 33 · 4 정비사업 — 카드 한 장(지도 링크 + 숫자 + 주 액션) · 조서 칩은 조건 단추 뒤 · 지도 | 전국 목록 탭", () => {
  const p = strip(read("app/redevelopment/(index)/page.tsx"));
  assert.equal((p.match(/href="\/map\?filter=redev"/g) ?? []).length, 1);
  assert.equal((p.match(/btn-primary/g) ?? []).length, 1);
  assert.doesNotMatch(p, /전국 정비구역 목록 ›|지도에서 보기 ›/, "탭 줄 · 카드 제목이 같은 말");
  assert.match(p, /<SectionTabs tabs=\{REDEV_TABS\} current="\/redevelopment" label="정비사업" className="mb-3" \/>/);
  assert.match(read("app/redev-list/page.tsx"), /<SectionTabs tabs=\{REDEV_TABS\} current="\/redev-list" label="정비사업" \/>/);
  assert.deepEqual(REDEV_TABS.map((t) => t.href), ["/redevelopment", "/redev-list"]);
  const b = strip(read("app/redevelopment/SeoulPlanBrowser.tsx"));
  assert.match(b, /const \[filtersOpen, setFiltersOpen\] = useState\(false\);/);
  assert.match(b, /aria-expanded=\{filtersOpen\}/);
  assert.ok(b.indexOf("{filtersOpen && (") < b.indexOf("UPIS_SERVICES.map("), "종류 칩은 조건 단추 뒤");
  assert.ok(b.indexOf("{filtersOpen && (") < b.indexOf("guChips.map("), "구 칩도 같은 한 겹 뒤");
  assert.match(b, /setGu\(g\);\s*setFiltersOpen\(true\);/, "?gu= 로 오면 펼쳐 둔다");
  const s = strip(read("app/redevelopment/SeoulPlanSection.tsx"));
  assert.doesNotMatch(s, /SEOUL_GU\.map\(\(g\) => \(\s*<Link/, "표 아래 25곳 칩 벽 없음");
  assert.match(s, /<FooterNote label="결정 조서"/);
});

test("3 · 5 · 6 · 7 · 9 묶음 탭 — 주소는 그대로 · 묶음 안 화면이 같은 탭 줄 · 탭 주소는 전부 있는 화면", () => {
  assert.deepEqual(REPORT_TABS.map((t) => t.href), ["/reports", "/digest"]);
  assert.match(read("app/digest/archive/page.tsx"), /<SectionTabs tabs=\{REPORT_TABS\} current="\/digest"/);
  assert.deepEqual(ASK_TABS.map((t) => t.href), ["/board", "/talk", "/qna"]);
  /* [1252 · 2] 가이드 묶음에 이미 용어(/glossary)가 있다 — 한 번만 */
  assert.deepEqual(HELP_TABS.map((t) => t.href), GUIDE_TABS.map((t) => t.href));
  assert.equal(HELP_TABS.filter((t) => t.href === "/glossary").length, 1);
  assert.deepEqual(POINT_TABS.map((t) => t.href), ["/my/points", "/points/shop", "/quiz", "/my/points?tab=referral"]);
  assert.deepEqual(PARTNER_TABS.map((t) => t.href), ["/partners", "/pro", "/creators", "/developers"]);
  for (const t of [...APPLY_TABS, ...REDEV_TABS, ...ASK_TABS, ...HELP_TABS, ...POINT_TABS, ...PARTNER_TABS]) {
    assert.ok(pageFor(t.href), `${t.href} 화면 있음`);
  }
  const uses: [string, string][] = [
    ["app/board/page.tsx", 'tabs={ASK_TABS} current="/board"'],
    ["app/talk/page.tsx", 'tabs={ASK_TABS} current="/talk"'],
    ["app/qna/page.tsx", 'tabs={ASK_TABS} current="/qna"'],
    ["app/glossary/page.tsx", 'tabs={HELP_TABS} current="/glossary"'],
    ["app/guides/page.tsx", 'tabs={HELP_TABS} current="/guides"'],
    ["app/imjang/(index)/page.tsx", 'tabs={HELP_TABS} current="/imjang"'],
    ["app/quiz/page.tsx", 'tabs={POINT_TABS} current="/quiz"'],
    ["app/points/shop/page.tsx", 'tabs={POINT_TABS} current="/points/shop"'],
    ["app/partners/page.tsx", 'tabs={PARTNER_TABS} current="/partners"'],
    ["app/pro/page.tsx", 'tabs={PARTNER_TABS} current="/pro"'],
    ["app/creators/page.tsx", 'tabs={PARTNER_TABS} current="/creators"'],
  ];
  for (const [f, needle] of uses) assert.ok(read(f).includes(needle), f);
  /* 5 — 동네이야기 머리의 "질문" 한 입구 */
  assert.match(strip(read("app/town/page.tsx")), /<Link href="\/board" aria-label="질문 — 글 검색 · 토론 · 단지 Q&A"[^>]*>\s*질문\s*<\/Link>/);
  /* 7 — 가입 전 초대 화면은 링크 한 줄 */
  assert.match(read("app/invite/[code]/page.tsx"), /POINT_TABS\.filter/);
});

test("8 여정 ↔ 임장 가이드 — 서로 잇는다", () => {
  assert.match(read("lib/journey/stages.ts"), /href: "\/imjang"/);
  assert.match(strip(read("app/imjang/(index)/page.tsx")), /<Link href="\/journey"/);
});

test("간결 게이트 — 이번에 고친 화면은 70자 넘는 문장 · 같은 고지 두 번 · 접기 안 접기 0", () => {
  for (const f of [
    "app/town/page.tsx",
    "app/town/TownHomeSearch.tsx",
    "app/town/TownCategoryNav.tsx",
    "app/town/news/NewsListClient.tsx",
    "app/apply/(index)/page.tsx",
    "app/apply/ApplyDailyStrip.tsx",
    "app/auctions/AuctionsClient.tsx",
    "app/redevelopment/(index)/page.tsx",
    "app/redevelopment/SeoulPlanBrowser.tsx",
    "app/redevelopment/SeoulPlanSection.tsx",
  ]) {
    assert.deepEqual(measure(read(f)), { nest: 0, long: 0, dup: 0 }, f);
  }
});
