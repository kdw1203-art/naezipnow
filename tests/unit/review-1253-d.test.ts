/* [1253 · D] 디자인 · 사용자 편의 묶음(31~43) — 푸터 자리 높이 · 첫 화면 밀림 · 더 보기 · 날짜 한 꼴 · 공매 두 줄 · 글자 잘림 ·
   축 라벨 겹침 · 히트맵 대비 · 터치 영역 · 폰 viewport · 요금제 안내 하나 · 로그인 기본값 · 보이는 글 = 낭독 이름. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fitTicks, layoutOverlay, tickWidth, TICK_GAP } from "../../app/analysis/timing/overlay-geometry.ts";
import { KEEP_LOGIN_COOKIE, KEEP_LOGIN_ON, keepLoginCookieStrings, keepLoginDefault } from "../../lib/auth/keep-login.ts";
import { shortDate } from "../../lib/format/short.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

/* 13달(25.12 ~ 26.12) 거래량 — 폰에서 축 라벨이 겹치던 꼴 */
const months13 = ["202512", "202601", "202602", "202603", "202604", "202605", "202606", "202607", "202608", "202609", "202610", "202611", "202612"];
const volume13 = months13.map((month, i) => ({ month, count: 100 + i * 7 }));
const box = (width: number) => ({ width, height: 200, padL: 8, padR: 8, padT: 10, padB: 22 });
const noClash = (ticks: { x: number; label: string }[]) => {
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1];
    const b = ticks[i];
    assert.ok(b.x - a.x >= (tickWidth(a.label) + tickWidth(b.label)) / 2 + TICK_GAP, `${a.label} · ${b.label} 겹침`);
  }
};

test("37 · 축 라벨 — 폰 폭(350)에서 이웃 라벨이 겹치지 않고 해가 바뀌는 '26.01' 은 남는다", () => {
  const l = layoutOverlay({ index: [], weekly: false, volume: volume13, box: box(350) });
  assert.ok(l);
  noClash(l.ticks);
  assert.ok(l.ticks.some((t) => t.label === "26.01"), "해 라벨");
  assert.ok(!l.ticks.some((t) => t.label === "25.12"), "첫 칸 해 라벨은 비킨다");
  assert.ok(l.ticks.length >= 9, `라벨이 너무 많이 빠졌다(${l.ticks.length})`);
});

test("37 · 축 라벨 — 넓은 화면(900)에서는 하나도 빠지지 않는다(첫 칸 '25.12' 그대로)", () => {
  const l = layoutOverlay({ index: [], weekly: false, volume: volume13, box: box(900) });
  assert.ok(l);
  assert.equal(l.ticks.length, 13);
  assert.equal(l.ticks[0].label, "25.12");
  assert.equal(l.ticks[1].label, "26.01");
  assert.equal(l.ticks[2].label, "02");
  noClash(l.ticks);
});

test("37 · fitTicks — 첫 칸 해 라벨은 'mm' 으로 줄여 보고 맞으면 남긴다 · 달 라벨은 앞과 겹치면 비킨다", () => {
  /* 간격 30 — "25.12"+"26.01" 은 겹치고, "12"+"26.01" 은 7+15.5+5=27.5 ≤ 30 이라 맞는다 */
  const t = fitTicks([
    { x: 20, label: "25.12", ym: "202512" },
    { x: 50, label: "26.01", ym: "202601" },
    { x: 80, label: "02", ym: "202602" },
    { x: 110, label: "03", ym: "202603" },
  ]);
  assert.deepEqual(t.map((x) => x.label), ["12", "26.01", "02", "03"]);
  /* 간격 20 — 달 라벨끼리(7+7+5=19)는 맞고, 해 라벨 옆 달 라벨은 비킨다 */
  const u = fitTicks([
    { x: 20, label: "02", ym: "202602" },
    { x: 40, label: "03", ym: "202603" },
    { x: 60, label: "04", ym: "202604" },
  ]);
  assert.equal(u.length, 3);
});

test("37 · 16칸 넘게 걸러 1월이 빠지면 해가 바뀐 첫 라벨에 'yy.' 를 붙인다", () => {
  const months = Array.from({ length: 18 }, (_, i) => {
    const m = ((6 + i) % 12) + 1; // 25.07 부터
    const y = 2025 + Math.floor((6 + i) / 12);
    return `${y}${String(m).padStart(2, "0")}`;
  });
  const l = layoutOverlay({ index: [], weekly: false, volume: months.map((month) => ({ month, count: 10 })), box: box(1200) });
  assert.ok(l);
  /* 25.07 · 09 · 11 · 26.01 · 03 … — 짝수 칸만 남아도 1월(인덱스 6)이 남는 배열이라, 홀수 시작 배열로 한 번 더 */
  assert.ok(l.ticks.some((t) => t.label.startsWith("26.")));
  const odd = months.slice(1).concat("202701");
  const m = layoutOverlay({ index: [], weekly: false, volume: odd.map((month) => ({ month, count: 10 })), box: box(1200) });
  assert.ok(m);
  const years = m.ticks.filter((t) => t.label.includes("."));
  assert.ok(years.length >= 2, `해 라벨 ${years.map((t) => t.label).join(",")}`);
  assert.ok(years.some((t) => t.label.startsWith("26.")), "1월이 걸러져도 26 년 라벨이 있다");
});

test("31 · 폰 푸터 자리 높이 380(실측 354~408) · 넓은 화면 420 그대로", () => {
  const css = read("app/globals.css");
  const at = css.indexOf("footer.footer-cv {");
  assert.ok(at > 0, "footer.footer-cv");
  assert.match(
    css.slice(at, at + 260),
    /^footer\.footer-cv \{\s*content-visibility: auto;\s*contain-intrinsic-size: auto 380px;\s*\}\s*@media \(min-width: 768px\) \{\s*footer\.footer-cv \{\s*contain-intrinsic-size: auto 420px;/,
  );
});

test("32 · 여정 — 첫 렌더(ready 전)부터 1단계 펼침 · 단계 이유는 폰에서도 줄바꿈", () => {
  const s = strip(read("app/journey/JourneyBoard.tsx"));
  assert.match(s, /const viewCurrent: JourneyStageId \| null = ready \? current : JOURNEY_STAGE_IDS\[0\];/);
  assert.match(s, /openMap\[id\] \?\? viewCurrent === id/);
  assert.match(s, /const isCurrent = viewCurrent === s\.id;/);
  assert.match(s, /<p className="nz-wrap m-0 mt-1 t-sub text-text-2">\{s\.why\}<\/p>/);
});

test("33 · /notes — 자동 이어 보기 없음 · '더 보기' 뒤 새 첫 카드(없으면 끝 안내)로 포커스", () => {
  const s = strip(read("app/notes/notes-feed-client.tsx"));
  assert.doesNotMatch(s, /IntersectionObserver/);
  assert.match(s, /setFeedCap\(\(c\) => Math\.max\(c, shown \+ FEED_STEP\)\);\s*setFocusFrom\(\{ i: shown \}\);/);
  assert.match(s, /feedGridRef\.current\?\.querySelectorAll<HTMLElement>\(":scope > article > a"\)\[focusFrom\.i\]/);
  assert.match(s, /<p ref=\{endNoteRef\} role="status" tabIndex=\{-1\}/);
});

test("34 · 노트 상세 날짜 한 꼴(yy.mm.dd) — 못 읽는 값은 받은 글 그대로", () => {
  assert.equal(shortDate("2026-12-06T10:00:00+09:00"), "26.12.06");
  const s = strip(read("app/notes/[id]/(index)/page.tsx"));
  assert.match(s, /import \{ shortDate \} from "@\/lib\/format\/short";/);
  assert.match(s, /function dayLabel\(iso\?: string \| null\): string \{\s*if \(!iso\) return "";\s*return shortDate\(iso\) \|\| iso;\s*\}/);
  assert.match(s, /`방문 \$\{dayLabel\(n\.visitDate\)\}`/);
  assert.doesNotMatch(s, /function formatDate\(/);
});

test("35 · 공매 — 폰 두 줄 행 · 낭독 = 보이는 글 + sr-only · 고른 칩은 공용 꼴", () => {
  const s = strip(read("app/auctions/AuctionsClient.tsx"));
  const line = s.slice(s.indexOf("function AuctionLine("), s.indexOf("function sidoChipLabel("));
  assert.ok(line.length > 200, "AuctionLine");
  assert.doesNotMatch(line, /aria-label=|\btitle=/);
  assert.match(line, /<span className="sr-only">\{hidden\}<\/span>/);
  assert.match(line, /className="flex min-h-\[40px\] flex-col gap-1 py-2\.5 no-underline"/);
  assert.match(
    s,
    /const chip = \(on: boolean\) =>\s*`press chip border px-3 py-1\.5 text-xs \$\{on \? "chip-active" : "border-line bg-surface text-text-2"\}`;/,
  );
  assert.ok((s.match(/aria-pressed=/g) ?? []).length >= 5, "시·도 · 용도 칩 모두 눌림 상태");
});

test("36 · 글자 잘림 — 공급 분기 제목 줄 · 결제 수단 설명 · 데이터 출처 설명", () => {
  assert.match(read("app/supply/SupplyClient.tsx"), /className="rise-in-2 flex flex-wrap items-baseline justify-between gap-x-2 px-1"/);
  assert.match(read("app/subscription/payment-methods/page.tsx"), /<p className="nz-wrap mt-1 t-sub leading-\[1\.7\] text-text-2">\{rail\.detail\}<\/p>/);
  const ds = read("app/data-sources/page.tsx");
  assert.match(ds, /<div className="mt-0\.5 t-sub text-text-3">\{p\.description\}<\/div>/);
  assert.doesNotMatch(ds, /truncate t-sub text-text-3">\{p\.description\}/);
});

test("38 · 월간 리포트 달력 3·4단 칸 = 파랑 + 남색(흰 면 섞음 아님)", () => {
  const s = strip(read("app/reports/(index)/ReportsYearHeatmap.tsx"));
  assert.match(s, /const DEEP_MIX = \{ 3: 65, 4: 50 \} as const;/);
  assert.match(s, /color-mix\(in srgb, var\(--primary\) \$\{DEEP_MIX\[c\.level as 3 \| 4\]\}%, var\(--brand-navy\)\)/);
  assert.match(s, /color-mix\(in srgb, var\(--primary\) \$\{mix\}%, var\(--surface\)\)/, "0~2단은 그대로");
});

test("39 · /town 시·도별 지역 링크 — 누름 면 40px(PC 32px) · 겹침 여백 없음", () => {
  const s = read("app/town/page.tsx");
  assert.match(s, /className="flex flex-wrap items-center gap-x-1 gap-y-0"/);
  assert.match(s, /className="inline-flex min-h-10 items-center px-2 t-caption text-text-2 no-underline hover:underline md:min-h-8"/);
});

test("40 · 폰 viewport 바꿔치기 없음 — 표식(data-mscale)만 심는다(폰 = 짧은 변 600 미만)", () => {
  const s = strip(read("app/layout.tsx"));
  const m = s.match(/const MSCALE_SCRIPT =\s*("[^"]*");/);
  assert.ok(m, "MSCALE_SCRIPT");
  const js = JSON.parse(m![1]) as string;
  assert.doesNotMatch(js, /meta|viewport|maximum-scale|MutationObserver/);
  assert.doesNotMatch(s, /const MOBILE_SCALE\b/);
  const run = (width: number, height: number) => {
    const attrs: Record<string, string> = {};
    const doc = { documentElement: { setAttribute: (k: string, v: string) => void (attrs[k] = v) } };
    new Function("screen", "document", js)({ width, height }, doc);
    return attrs["data-mscale"];
  };
  assert.equal(run(390, 844), "1");
  assert.equal(run(844, 390), "1", "가로로 돌린 폰");
  assert.equal(run(820, 1180), undefined, "태블릿");
  assert.equal(run(1440, 900), undefined, "PC");
});

test("41 · 요금제 게스트 안내 = 가입 화면과 같은 혜택(일수는 한 곳) · 가입 화면으로", () => {
  const s = strip(read("app/subscription/PreOrderCta.tsx"));
  assert.match(s, /import \{ SIGNUP_FREE_DAYS \} from "@\/lib\/billing\/free-grant";/);
  assert.match(s, /href=\{`\/signup\?callbackUrl=\$\{encodeURIComponent\(back\)\}`\}/);
  assert.match(s, /가입하고 프로 \{SIGNUP_FREE_DAYS\}일 무료/);
  assert.match(s, /가입 시 프로 요금제 \{SIGNUP_FREE_DAYS\}일 무료 · 자동 결제 없음\./);
});

test("42 · 자동 로그인 — 기본 끔 · 켠 선택(nz_keep=1)만 기억 · 미들웨어는 =0 만 끝낸다 · 구글 단추 G 로고", () => {
  assert.equal(keepLoginDefault(""), false);
  assert.equal(keepLoginDefault("nz_keep=0"), false);
  assert.equal(keepLoginDefault("nz_keeper=1"), false);
  assert.equal(keepLoginDefault(`a=b; ${KEEP_LOGIN_COOKIE}=${KEEP_LOGIN_ON}`), true);
  const on = keepLoginCookieStrings(true, true);
  assert.equal(on[0], "nz_keep=1; Max-Age=2592000; Path=/; SameSite=Lax; Secure");
  assert.equal(on[1], "nz_sess=; Max-Age=0; Path=/; SameSite=Lax; Secure");
  const off = keepLoginCookieStrings(false, false);
  assert.ok(off[0].startsWith("nz_keep=0;") && off[1].startsWith("nz_sess=1;"));
  assert.match(read("middleware.ts"), /cookies\.get\(KEEP_LOGIN_COOKIE\)\?\.value === KEEP_LOGIN_OFF/, "nz_keep=1 은 끝내지 않는다");
  const login = strip(read("app/login/LoginClient.tsx"));
  assert.match(login, /useState\(false\);\s*useEffect\(\(\) => \{\s*setKeep\(keepLoginDefault\(document\.cookie\)\);/);
  assert.match(login, /function GoogleG\(\)/);
  assert.match(login, /\{provider === "google" \? <GoogleG \/> : null\}/);
});

test("43 · 보이는 글 = 낭독 이름의 앞머리 — aria-label 대신 보이는 글 + sr-only", () => {
  const search = strip(read("app/search/SearchScope.tsx"));
  assert.doesNotMatch(search, /aria-label=\{`\$\{r\.q\} 검색/);
  assert.match(search, /<span className="sr-only">곳 · \{r\.q\} 검색<\/span>/);

  const home = strip(read("app/page.tsx"));
  assert.doesNotMatch(home, /aria-label=\{`\$\{n\.title\}/);
  /* sr-only(absolute)의 기준 상자 = 카드 — 가로 넘김 줄 밖 조상이 기준이면 화면 밖 카드의 sr-only 가 문서 폭을 늘린다 */
  assert.match(home, /className="press relative flex flex-col gap-1 no-underline"/);

  const nav = strip(read("app/town/TownCategoryNav.tsx"));
  assert.doesNotMatch(nav, /aria-label=\{`\$\{l\.label\}/);
  assert.match(nav, /className=\{`press relative flex h-10/, "레일(overflow-x) 안에 sr-only 를 묶는 relative");

  for (const p of ["app/redev-list/RedevListClient.tsx" /* [1253 · C20] 쪽 번호는 클라이언트 조각으로 옮겼다 */, "app/board/page.tsx"]) {
    const s = strip(read(p));
    assert.doesNotMatch(s, /aria-label=\{`\$\{n\}쪽`\}/, p);
    assert.match(s, /\{n\}\s*<span className="sr-only">쪽<\/span>/, p);
  }
  for (const [p, what] of [
    ["app/analysis/ComplexPicker.tsx", "단지"],
    ["app/analysis/region-search-box.tsx", "지역"],
  ] as const) {
    const s = strip(read(p));
    assert.doesNotMatch(s, /aria-label="지도에서/, p);
    assert.equal((s.match(new RegExp(`지도로 찾기\\s*<span className="sr-only"> — ${what}</span>`, "g")) ?? []).length, 2, p);
  }
  const car = strip(read("app/notes/[id]/NotePhotoCarousel.tsx"));
  assert.doesNotMatch(car, /aria-label="사진 전체화면으로 보기"/);
  assert.match(car, /크게 보기\s*<span className="sr-only"> — 사진 전체화면<\/span>/);

  const news = strip(read("app/town/news/NewsListClient.tsx"));
  assert.doesNotMatch(news, /aria-label=\{`관련 보도/);
  assert.match(news, /관련 \{row\.related\.length\}\s*<span className="sr-only">건 · 같은 사건 보도<\/span>/);

  const note = strip(read("app/notes/[id]/(index)/page.tsx"));
  assert.doesNotMatch(note, /aria-label=\{`\$\{visit\.label\} 노트 보기`\}/);

  const feed = strip(read("app/notes/notes-feed-client.tsx"));
  assert.doesNotMatch(feed, /aria-label=\{`\$\{n\.title\}/);
});
