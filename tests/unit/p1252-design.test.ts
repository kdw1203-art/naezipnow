/* [1252] 디자인 추가 개선 — 운영 화면 35쪽(폰 390 · PC 1440) 촬영 · 자동 점검에서 찾은 것. 새 도우미의 동작 + 화면 꼴의 핵심 한 줄씩 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitHouseName } from "../../lib/applyhome/house-name.ts";
import { monthlyTableBand, ALL_BANDS } from "../../lib/complex/hub-trades.ts";
import { HOME_THUMB, HOME_THUMB_SIZES, homeThumbFit } from "../../app/components/home/home-rhythm.ts";
import { HELP_TABS } from "../../app/town/hub-tabs.ts";
import { GUIDE_TABS } from "../../lib/nav/section-tabs.ts";

const read = (p: string) => readFileSync(p, "utf8");

test("1 · 홈 노트 썸네일 — 4:5 틀(Lab 지도 카드 꼴) · 칸에 맞는 그림 크기 · 템플릿 커버는 자르지 않음", () => {
  assert.match(HOME_THUMB, /aspect-\[4\/5\]/);
  assert.doesNotMatch(HOME_THUMB, /aspect-square/);
  assert.equal(HOME_THUMB_SIZES, "(min-width: 768px) 240px, 33vw", "PC 칸 230px 에 150px 그림을 늘리던 것");
  assert.match(homeThumbFit("https://x.supabase.co/storage/v1/object/public/lab-cards/a/card_07.png"), /object-cover/);
  assert.match(homeThumbFit("/api/og/note-cover/abc?v=1"), /object-contain/);
  assert.match(homeThumbFit(null), /object-cover/);
  const home = read("app/page.tsx");
  assert.match(home, /sizes=\{HOME_THUMB_SIZES\} imgClassName=\{homeThumbFit\(n\.cover\)\}/);
  assert.doesNotMatch(home, /150px, 33vw/);
  const mine = read("app/components/home/HomeMine.tsx");
  assert.match(mine, /<span className=\{HOME_THUMB\} aria-hidden="true">/);
  assert.match(mine, /sizes=\{HOME_THUMB_SIZES\} imgClassName=\{homeThumbFit\(n\.coverUrl\)\}/);
});

test("2 · 도움말 탭 — 용어(/glossary)는 한 번", () => {
  assert.equal(HELP_TABS, GUIDE_TABS);
  assert.equal(HELP_TABS.filter((t) => t.href === "/glossary").length, 1);
  assert.equal(new Set(HELP_TABS.map((t) => t.label)).size, HELP_TABS.length, "탭 이름이 겹치지 않는다");
});

test("3 · 청약 이름 — 괄호 속 블록 · 이름 속 단위 · 짧은 유형을 늘 보이는 표시로", () => {
  const sejong = (b: string, d: string) => splitHouseName(`세종스마트시티 엘 수자인(행정중심복합도시 5-1생활권 ${b}, 꽃나루마을 ${d})`);
  assert.deepEqual(sejong("L8블록", "26단지"), { base: "세종스마트시티 엘 수자인", tag: "L8블록" });
  assert.deepEqual(sejong("L11블록", "28단지"), { base: "세종스마트시티 엘 수자인", tag: "L11블록" });
  assert.deepEqual(splitHouseName("계양신도시 카이브 유보라(AC4BL)"), { base: "계양신도시 카이브 유보라", tag: "AC4BL" });
  assert.deepEqual(splitHouseName("시흥 거모 아테라(시흥거모 A-6BL) 신혼희망타운(공공분양)(본청약)"), { base: "시흥 거모 아테라 신혼희망타운", tag: "A-6BL" });
  assert.deepEqual(splitHouseName("용인반도체클러스터 동일하이빌 파크밸리 2단지(D1-2블록)"), { base: "용인반도체클러스터 동일하이빌 파크밸리 2단지", tag: "D1-2블록" });
  /* 같은 날 S1 · S3 블록 — 이름 가운데 단위도 표시로 옮긴다 */
  assert.deepEqual(splitHouseName("의정부법조타운지구 S1블록 공공분양주택"), { base: "의정부법조타운지구 공공분양주택", tag: "S1블록" });
  assert.deepEqual(splitHouseName("GTX운정중앙역 시티프라디움 4단지(후속사업)"), { base: "GTX운정중앙역 시티프라디움", tag: "4단지" });
  assert.deepEqual(splitHouseName("고창 데시앙 2블록(민영)"), { base: "고창 데시앙", tag: "2블록 · 민영" });
  /* 회차는 마지막 괄호 · 긴 괄호 말은 표시로 쓰지 않는다(원래 이름은 title) · 공고 꼬리는 걷는다 */
  assert.deepEqual(splitHouseName("용인 양지 서희스타힐스 하이뷰(조합원취소분)(2회차)"), { base: "용인 양지 서희스타힐스 하이뷰", tag: "2회차" });
  assert.deepEqual(splitHouseName("더샵 트리센트(조합원 자격상실 세대분)"), { base: "더샵 트리센트", tag: null });
  assert.deepEqual(splitHouseName("남양주왕숙 A-2블록 신혼희망타운(공공분양) 잔여세대 추가입주자모집공고"), { base: "남양주왕숙 신혼희망타운 잔여세대", tag: "A-2블록" });
  /* 손대지 않는 이름 */
  assert.deepEqual(splitHouseName("일광 THE S"), { base: "일광 THE S", tag: null });
  assert.deepEqual(splitHouseName("화정1지구 아르엘"), { base: "화정1지구 아르엘", tag: null });
  assert.deepEqual(splitHouseName("2블록"), { base: "2블록", tag: null });
  assert.deepEqual(splitHouseName(""), { base: "", tag: null });

  const cell = read("app/apply/ApplyHouseName.tsx");
  assert.match(cell, /title=\{name\}/, "원래 공식 이름은 title");
  assert.match(cell, /<span className="min-w-0 truncate font-bold text-ink">\{base\}<\/span>/);
  assert.match(cell, /<span className="shrink-0 font-bold text-text-2">\{tag\}<\/span>/, "표시는 줄지 않는다");
  for (const p of ["app/apply/calendar/page.tsx", "app/apply/calendar/[week]/page.tsx"]) {
    const s = read(p);
    assert.match(s, /<ApplyHouseName name=\{it\.houseName\} meta=\{\[it\.region, it\.houseKind\]\.filter\(Boolean\)\.join\(" · "\)\} className="flex-1 t-body" \/>/, p);
    assert.match(s, /<span className="max-md:sr-only">접수 <\/span>\s*\{kind === "start" \? "시작" : "마감"\}/, `${p} 폰은 시작 · 마감`);
  }
  assert.match(read("app/apply/ApplyDailyStrip.tsx"), /<ApplyHouseName name=\{it\.houseName\} \/>/);
});

test("4 · 푸터 — 본문과 같은 판 · 같은 여백(왼쪽 선 한 줄)", () => {
  const f = read("app/components/Footer.tsx");
  assert.match(f, /<footer className="footer-cv mt-auto border-t border-line bg-surface pb-\[76px\]/, "바깥 좌우 여백 없음");
  assert.doesNotMatch(f, /<footer className="[^"]*\bpx-5\b/);
  assert.match(f, /<div className="mx-auto flex w-full max-w-\[1240px\] flex-col gap-2 px-3\.5 t-sub text-text-3 md:px-5/);
  /* 본문(<main>)과 같은 값 */
  assert.match(read("app/components/PageShell.tsx"), /className=\{`mx-auto w-full flex-1 px-3\.5 pb-6 pt-3\.5 md:px-5/);
});

test("5 · 동네이야기 — 이웃 글 0건이면 시·도별 목록 펼침", () => {
  const t = read("app/town/page.tsx");
  assert.match(t, /function TownIndex\(\{ markers, openList = false \}/);
  assert.match(t, /<details className="group mt-2 px-1" open=\{openList\}>/);
  assert.match(t, /<TownIndex markers=\{markers\} openList=\{feedEmpty\} \/>/);
});

test("6 · 전문가 목록 — 카드 안 상담 신청은 보조(대표 단추는 견적 요청 하나) · 상세 화면은 대표 그대로", () => {
  const card = read("app/town/experts/ExpertCard.tsx");
  assert.match(card, /<ConsultButton expertId=\{e\.id\} expertName=\{e\.name\} className="btn-soft flex-1/);
  assert.doesNotMatch(card, /className="btn-primary/);
  assert.match(read("app/town/experts/QuoteRequest.tsx"), /className="btn-primary btn-cta rounded-xl px-\[22px\] py-\[11px\] t-body"/);
  assert.match(read("app/town/experts/[id]/page.tsx"), /<ConsultButton expertId=\{e\.id\} expertName=\{e\.name\} className="btn-primary btn-cta/);
});

test("7 · 노트 사진 점 단추 — 폭 24px(폰 간격 눈금 3px 와 무관)", () => {
  const car = read("app/notes/[id]/NotePhotoCarousel.tsx");
  assert.match(car, /className="inline-flex h-10 min-w-\[24px\] items-center justify-center"/);
  assert.doesNotMatch(car, /min-w-6 items-center/);
});

test("8 · 가운데 좁은 칸 화면 — 경로 줄 · 제목도 같은 칸(column) · 읽기 폭 720 → 760 · 820 → 860", () => {
  const shell = read("app/components/PageShell.tsx");
  assert.match(shell, /column\?: number;/);
  assert.match(shell, /<div className="mx-auto w-full" style=\{\{ maxWidth: column \}\}>/);
  /* 칸 값 = 그 화면 본문 래퍼 폭 */
  const pages: Array<[string, number]> = [
    ["app/about/page.tsx", 760],
    ["app/guides/page.tsx", 760],
    ["app/data-sources/page.tsx", 760],
    ["app/methodology/page.tsx", 760],
    ["app/partners/page.tsx", 760],
    ["app/board/page.tsx", 860],
    ["app/support/faq/page.tsx", 860],
    ["app/widget/page.tsx", 860],
    ["app/digest/[week]/page.tsx", 860],
    ["app/redev-list/page.tsx", 960],
    ["app/guides/[slug]/page.tsx", 1100],
    ["app/reports/[ym]/page.tsx", 1100],
    ["app/subscription/checkout/page.tsx", 520],
    ["app/payment/success/page.tsx", 480],
    ["app/u/[handle]/page.tsx", 640],
  ];
  for (const [p, w] of pages) {
    const s = read(p);
    assert.match(s, new RegExp(`<PageShell [^>]*column=\\{${w}\\}>`), `${p} column=${w}`);
    assert.match(s, new RegExp(`max-w-\\[${w}px\\]`), `${p} 본문 래퍼도 ${w}px`);
  }
  for (const p of ["app/about/page.tsx", "app/guides/page.tsx"]) assert.doesNotMatch(read(p), /max-w-\[720px\]/, p);
  for (const p of ["app/support/faq/page.tsx", "app/widget/page.tsx"]) assert.doesNotMatch(read(p), /max-w-\[820px\]/, p);
});

test("9 · 고르지 않은 별 — 대비 3:1 넘는 토큰(star-off) · 선 색 안 씀", () => {
  assert.match(read("app/globals.css"), /--color-star-off: color-mix\(in srgb, var\(--text-3\) 75%, var\(--surface\)\);/);
  assert.match(read("app/complex/ComplexReviews.tsx"), /<span className="text-star-off">\{"★"\.repeat\(5 - Math\.round\(value\)\)\}<\/span>/);
  assert.match(read("app/complex/ComplexReviews.tsx"), /"text-star-off hover:text-brand-red\/50"/);
  assert.match(read("app/notes/[id]/NoteRating.tsx"), /className=\{on \? "text-warning" : "text-star-off"\}/);
  assert.match(read("app/notes/new/NoteForm.tsx"), /\$\{on \? "text-primary" : "text-star-off"\}/);

  /* 실제 값 — 라이트(애플 토큰) text-3 #66666b 75% + 흰 25% 의 흰 바탕 대비 */
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const mix = (a: number, b: number) => Math.round(a * 0.75 + b * 0.25);
  const [r, g, b] = [mix(0x66, 255), mix(0x66, 255), mix(0x6b, 255)];
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = 1.05 / (L + 0.05);
  assert.ok(ratio >= 3, `별 대비 ${ratio.toFixed(2)}:1 ≥ 3:1`);
});

test("10 · 단지 월평균 표 — '전체'면 거래 최다 면적대로(평형 섞인 가짜 등락 없음)", () => {
  const chips = [
    { slug: "s", label: "60㎡ 미만", dealCount: 17 },
    { slug: "m", label: "60~85㎡", dealCount: 3 },
  ];
  assert.equal(monthlyTableBand(chips, ALL_BANDS), "s");
  assert.equal(monthlyTableBand(chips, "m"), "m", "고른 면적대는 그대로");
  assert.equal(monthlyTableBand([], ALL_BANDS), ALL_BANDS, "면적대 분할이 없으면 예전처럼 전체");
  assert.equal(monthlyTableBand([{ slug: "a", label: "a", dealCount: 4 }, { slug: "b", label: "b", dealCount: 4 }], ALL_BANDS), "a", "같으면 작은 면적대");
  const tab = read("app/complex/[id]/PriceTab.tsx");
  assert.match(tab, /const tableBand = monthlyTableBand\(bandChips, band\);/);
  assert.match(tab, /viewTrades\(trades, tableBand, sort\)/);
  assert.match(tab, /tradeDeltaBases\(trades, tableBand\)/);
  assert.match(tab, /const totals = tradeTotals\(bandTrades\);/, "개월 · 건수는 고른 면적대 그대로");
  assert.match(tab, /" · 거래 최다"/);
});
