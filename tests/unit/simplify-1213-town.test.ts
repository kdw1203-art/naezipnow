/* [1213 간결 · 동네] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 표현은 간결하게 · 내용은 직관적으로 · 기능 레이어가 깊지 않게"
   — 동네 허브 · 청약 · 공매 · 입주 · 정비사업 · 뉴스룸 · 실거래 · 동 · 리포트 · 전월세 화면 잠금 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TOWN_CATEGORY_LINKS } from "../../lib/town/category-links.ts";
// @ts-expect-error — .mjs 스크립트(타입 없음)
import { measure } from "../../scripts/check-simple-ui.mjs";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("47 · 동네 카테고리 줄 — 앞 네 칸(이야기 · 청약 · 정비사업 · 전문가) + 같은 줄 안 더보기 한 번(한 겹)", () => {
  const nav = read("app/town/TownCategoryNav.tsx");
  const pm = nav.match(/export const TOWN_NAV_PRIMARY: readonly string\[\] = \[([^\]]*)\];/);
  assert.ok(pm, "TOWN_NAV_PRIMARY");
  const primary = [...pm![1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual(primary, ["/town", "/apply", "/redevelopment", "/town/experts"]);
  const sm = nav.match(/export const TOWN_NAV_SHORT: Readonly<Record<string, string>> = \{([^}]*)\};/);
  assert.ok(sm, "TOWN_NAV_SHORT");
  const short = Object.fromEntries([...sm![1].matchAll(/"([^"]+)": "([^"]+)"/g)].map((x) => [x[1], x[2]]));
  assert.equal(primary.length, 4, "보이는 칸은 넷");
  assert.deepEqual(primary.map((h) => short[h]), ["이야기", "청약", "정비사업", "전문가"]);
  /* 나머지는 전부 더보기로 닿는다(사라진 칸 없음) · 뉴스는 동네 줄에 없다(2026-10-06 소유자 결정) */
  const rest = TOWN_CATEGORY_LINKS.map((l) => l.href).filter((h) => !primary.includes(h));
  assert.deepEqual(rest, ["/supply", "/auctions"]);
  for (const l of TOWN_CATEGORY_LINKS) assert.ok(short[l.href], `${l.href} 짧은 이름`);
  assert.equal(TOWN_CATEGORY_LINKS.find((l) => l.href === "/town/news"), undefined, "뉴스는 제 대분류");
  const c = strip(nav);
  assert.match(c, /const \[moreOpen, setMoreOpen\] = useState\(\(\) => rest\.some\(\(i\) => i\.href === activeHref\)\);/, "보고 있는 칸이 나머지 쪽이면 펼쳐 둔다");
  assert.match(c, /<button\s+type="button"\s+onClick=\{\(\) => setMoreOpen\(\(v\) => !v\)\}\s+aria-expanded=\{moreOpen\}/, "더보기는 진짜 단추(aria-expanded)");
  assert.match(c, /\{moreOpen \? "접기" : "더보기"\}/);
  assert.doesNotMatch(c, /▾|<details/, "접기 기호 · 접기 안 접기 없음");
  /* [1253 · 43] 의도한 변경 — 보이는 짧은 이름("이야기")이 aria-label("동네이야기 — …")에 없었다(label-content-name-mismatch).
     읽기 이름 = 보이는 짧은 이름 + sr-only(카탈로그 라벨 · 설명 · 모집 중) */
  assert.match(c, /const short = TOWN_NAV_SHORT\[l\.href\] \?\? l\.label;/);
  assert.match(c, /\{short\}\s*<\/span>/);
  assert.doesNotMatch(c, /aria-label=\{`\$\{l\.label\}/);
  assert.match(
    c,
    /<span className="sr-only">\{` — \$\{short === l\.label \? "" : `\$\{l\.label\} · `\}\$\{l\.desc\}\$\{l\.humanSupplied \? " \(모집 중\)" : ""\}`\}<\/span>/,
    "읽기 이름에 카탈로그 라벨 · 설명이 그대로",
  );
});

test("머리 — 제목만(설명 한 줄 없음) · 모수 설명은 푸터로", () => {
  const hero = strip(read("app/town/TownHero.tsx"));
  assert.doesNotMatch(hero, /sub=\{link\.headSub\}/);
  assert.match(hero, /\{note && <FooterNote as="span">\{note\}<\/FooterNote>\}/);
  assert.doesNotMatch(strip(read("app/town/TownPageHead.tsx")), /link\?\.headSub/);
  const news = read("app/town/news/NewsHead.tsx");
  assert.doesNotMatch(news, /sub: "|sub=\{NEWS_HEAD\.sub\}/);
  assert.match(news, /title: "뉴스룸"/);
  for (const [f, re] of [
    ["app/town/page.tsx", /title="동네이야기"\s+className=/],
    ["app/town/groups/page.tsx", /title="임장 모임"\s+actions=/],
    ["app/town/write/page.tsx", /<PageHead icon="square-plus" title="이야기 쓰기" className="px-1" \/>/],
  ] as const) assert.match(read(f), re, f);
  for (const f of [
    "app/town/news/tag/[tag]/page.tsx",
    "app/town/experts/apply/page.tsx",
    "app/town/experts/c/[type]/page.tsx",
    "app/redevelopment/seoul/page.tsx",
    "app/redevelopment/seoul/[gu]/page.tsx",
    "app/rent/page.tsx",
    "app/rent/[region]/page.tsx",
  ]) {
    const head = strip(read(f)).match(/<PageHead[\s\S]*?\/?>/)?.[0] ?? "";
    assert.doesNotMatch(head, /\bsub=/, `${f} 머리 설명 줄 없음`);
  }
});

test("동네 허브 — 가장 활발한 동네는 머리 숫자 줄 한 번(아래 캡션 줄과 합침) · 지도 앵커는 그 줄에", () => {
  const hub = strip(read("app/town/page.tsx"));
  assert.equal((hub.match(/hottest\.name/g) ?? []).length, 1, "같은 동네 이름 한 번");
  assert.doesNotMatch(hub, /최근 글이 가장 많은 동네/);
  /* [1215 · 23] 지도가 검색칸 하나로 바뀌어 앵커 이름도 "동네 고르기" */
  assert.match(hub, /<a href="#town-index" className="no-underline">\s*동네 고르기 ›/);
});

test("48 · 공매 폰 목록 — [1253 · 35] 두 줄(D-day · 이름 끝까지 | 마감일 · 지역 · 최저가 · % 칩) · 감정가는 낭독 이름에 · PC 표에", () => {
  const a = strip(read("app/auctions/AuctionsClient.tsx"));
  const line = a.slice(a.indexOf("function AuctionLine("), a.indexOf("const AUCTION_SIDO_CHIPS"));
  /* [1253 · 35] 한 줄(1213 · 48)에서는 이름이 7자 안팎에서 잘려 지번이 안 보였다 — 이름 줄 · 보조 줄 둘로(의도한 변경) */
  assert.match(line, /className="flex min-h-\[40px\] flex-col gap-1 py-2\.5 no-underline"/);
  /* [1247] owner-approved — "정보수집·간결화" 요청(12-04): 보이는 이름은 시도를 줄인 꼴(shortAuctionName) */
  assert.match(line, /<span className="min-w-0 t-body font-bold text-ink \[overflow-wrap:anywhere\]">\{shortAuctionName\(c\.name\)\}<\/span>/);
  assert.match(line, /\{c\.dayShort\}\s*\{region \? ` · \$\{region\}` : ""\}/);
  assert.match(line, /const region = c\.region && !nameHasRegion\(c\.name, c\.region\) \? shortRegion\(c\.region\) : "";/, "이름에 이미 있는 지역은 다시 적지 않는다");
  assert.match(line, /최저 \{c\.minBidValue\}/);
  assert.match(line, /감정가 \$\{c\.appraisalValue\}/, "감정가는 낭독 이름(sr-only)에 남는다");
  assert.doesNotMatch(line, /aria-label=/, "[1253 · 43] 보이는 글과 다른 이름표 없음");
  assert.match(a, /dayShort: shortDay\(a\.bidEnd, now\),/);
  assert.match(a, /<AuctionLine key=\{c\.key\} c=\{c\} \/>/);
  /* 같은 출처 줄 두 번(폰 · PC) → 한 번 */
  /* [1218 · 문구] 소유자 승인 단순화(11-30) — "(공공데이터포털)" · "자동" 덧말 뺌, 한 번만은 그대로 */
  assert.equal((a.match(/마감 임박순 · 출처 한국자산관리공사 온비드 · 매일 갱신/g) ?? []).length, 1);
  assert.doesNotMatch(a, /참고용 정보이며 권리분석/);
});

test("48 · 뉴스룸 행 — 한 줄(제목 · 시각 · 지역) · 요약 · 분류 태그 · 행 안 접기 없음 · 관련은 칩 하나", () => {
  const list = strip(read("app/town/news/NewsListClient.tsx"));
  const row = list.slice(list.indexOf("function NewsRowView("), list.indexOf("export function NewsListClient("));
  assert.doesNotMatch(row, /news-row__summary|news-tag">\{row\.category\}|RelatedFold|<details/);
  /* [1249] owner-approved — 디자인 6: 폰 제목 두 줄(news-title-2 · PC 는 한 줄) */
  assert.match(row, /<span className=\{lead \? "line-clamp-3" : "news-title-2"\}>\{row\.title\}<\/span>/);
  assert.match(row, /<time dateTime=\{row\.publishedAt\}>\{row\.timeLabel\}<\/time>\s*\{row\.city && <span>· \{row\.city\}<\/span>\}/);
  assert.match(row, /href=\{`\/town\/news\/\$\{row\.id\}#related`\}/);
  assert.match(row, /title=\{\[row\.category, row\.source\]\.filter\(Boolean\)\.join\(" · "\) \|\| undefined\}/, "분류 · 매체는 제목 링크 title 에");
  assert.match(read("app/town/news/[id]/page.tsx"), /<div id="related" className="rise-in-2 card flex scroll-mt-24 flex-col gap-1 p-\[18px\]">/);
  assert.doesNotMatch(list, /다 봤어요/);
  const tag = strip(read("app/town/news/tag/[tag]/page.tsx"));
  assert.doesNotMatch(tag, /news-row__meta|line-clamp-2/);
  assert.match(tag, /<span className="news-title-2">\{p\.title\}<\/span>/);
});

test("청약 — 출처 줄은 화면 푸터 한 줄 · 표 아래 출처 줄 없음 · 캘린더 기준 줄도 푸터로", () => {
  const page = read("app/apply/(index)/page.tsx");
  assert.match(page, /<FooterNote label="출처" as="p" className="px-1 t-caption text-text-3">\s*청약홈\(한국부동산원\) 공공데이터포털/);
  assert.match(page, /href="\/data-sources"/, "데이터 출처 화면 링크 유지");
  assert.doesNotMatch(strip(read("app/apply/ApplySearchClient.tsx")), /FooterNote|출처 청약홈/);
  assert.doesNotMatch(strip(read("app/apply/ApplyDailyStrip.tsx")), /출처 청약홈/);
  for (const f of ["app/apply/calendar/page.tsx", "app/apply/calendar/[week]/page.tsx"]) {
    const s = read(f);
    assert.match(s, /<FooterNote label="청약 일정"/, f);
    assert.match(s, /<FooterNote label="출처"/, f);
    assert.doesNotMatch(strip(s), /접수 시작·마감 · 청약홈\(한국부동산원\) 공공데이터|확인하세요/, f);
  }
});

test("같은 고지 한 번 · 출처는 푸터 — 실거래 허브 · 동 · 정비 상세 · 전월세", () => {
  const tx = strip(read("app/tx/page.tsx"));
  assert.equal((tx.replace(/<FooterNote\b[\s\S]*?<\/FooterNote>/g, "").match(/매물 호가 아님/g) ?? []).length, 0);
  assert.match(tx, /구간당 \{MIN_BAND_TX\}건 이상만 · 매물 호가 아님/);
  const dong = strip(read("app/dong/[region]/[dong]/page.tsx"));
  assert.equal((dong.replace(/<FooterNote\b[\s\S]*?<\/FooterNote>/g, "").match(/해제 신고분 제외\)/g) ?? []).length, 0);
  assert.match(read("app/redevelopment/[id]/page.tsx"), /<FooterNote label="기준 · 출처" as="p"/);
  assert.doesNotMatch(strip(read("app/rent/page.tsx")), /<span>신고된 실거래 · 매물 아님<\/span>/, "푸터 줄과 같은 말 한 번");
});

test("간결 게이트 — 동네 영역 화면은 70자 넘는 문장 · 같은 고지 두 번 · 접기 안 접기 0", () => {
  for (const f of [
    "app/town/TownCategoryNav.tsx",
    "app/town/page.tsx",
    "app/town/news/NewsListClient.tsx",
    "app/town/news/tag/[tag]/page.tsx",
    "app/town/experts/join/page.tsx",
    "app/town/experts/apply/ApplyForm.tsx",
    "app/town/experts/[id]/page.tsx",
    "app/town/groups/CreateGroupCta.tsx",
    "app/apply/(index)/page.tsx",
    "app/apply/calendar/page.tsx",
    "app/auctions/AuctionsClient.tsx",
    "app/supply/page.tsx",
    "app/redevelopment/(index)/page.tsx",
    "app/redevelopment/[id]/page.tsx",
    "app/tx/page.tsx",
    "app/tx/[region]/[kind]/[band]/page.tsx",
    "app/dong/page.tsx",
    "app/dong/[region]/[dong]/page.tsx",
    "app/reports/(index)/ReportsYearHeatmap.tsx",
    "app/rent/page.tsx",
  ]) {
    assert.deepEqual(measure(read(f)), { nest: 0, long: 0, dup: 0 }, f);
  }
});
