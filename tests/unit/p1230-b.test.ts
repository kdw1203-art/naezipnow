/* [1230 · B] 단지 화면 · 지역 실거래 · 지역 · 동 · 단지 목록 — 13개 손질 소스 잠금(정규식) + 순수 함수 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("B1 · 그래프 세로축 눈금 = 짧은 꼴(8.5억 · 5,000만) — 폰 왼쪽 여백 안", async () => {
  const src = strip(read("app/components/viz/TxTrendChart.tsx"));
  assert.match(src, /\{axisTick\(t\.valueMan\)\}/);
  /* 순수 함수 사본(컴포넌트 파일은 JSX 라 직접 읽어 같은 식을 검사) */
  assert.match(src, /if \(m < 10_000\) return `\$\{m\.toLocaleString\("ko-KR"\)\}만`;/);
  assert.match(src, /\(m \/ 10_000\)\.toFixed\(2\)\.replace\(\/\\\.\?0\+\$\/, ""\)\}억`/);
  const axisTick = (man: number) => {
    const m = Math.round(man);
    if (m < 10_000) return `${m.toLocaleString("ko-KR")}만`;
    return `${(m / 10_000).toFixed(2).replace(/\.?0+$/, "")}억`;
  };
  assert.equal(axisTick(85_000), "8.5억");
  assert.equal(axisTick(80_000), "8억");
  assert.equal(axisTick(82_500), "8.25억");
  assert.equal(axisTick(5_000), "5,000만");
  for (const v of [45_000, 105_000, 250_000]) assert.ok(axisTick(v).length <= 6, axisTick(v));
});

test("B2 · 신고가 · 신저가 표식 옆 글은 걷고(머리 줄과 중복) 값은 title 로", () => {
  const src = strip(read("app/components/viz/TxTrendChart.tsx"));
  assert.match(src, /<title>\{`\$\{up \? "신고가" : "신저가"\} \$\{tick\(m\.valueMan\)\}`\}<\/title>/);
  assert.doesNotMatch(src, /\{up \? "신고가" : "신저가"\} \{tick\(m\.valueMan\)\}/);
});

test("B3 · 타입이 하나면 탭 줄 없음 · 면적은 가격 머리 줄이 말한다", () => {
  const src = strip(read("app/complex/[id]/TxTrendSection.tsx"));
  assert.match(src, /\{data\.types\.length > 1 && \(/);
  assert.match(src, /data\.types\.length === 1 \? `\$\{typeLabel\} · ` : ""/);
});

test("B4 · 다음 행동 이름 = '이 단지 노트 쓰기'(본문 · 레일 · 폰 하단 바) · 셋째 단추면 채움이 한 줄", () => {
  const page = strip(read("app/complex/[id]/page.tsx"));
  assert.match(page, /이 단지 노트 쓰기/);
  assert.match(page, /\$\{showAsking \? "col-span-2" : ""\}/);
  assert.doesNotMatch(page, /grid-cols-3/);
  const rail = strip(read("app/complex/[id]/ComplexRail.tsx"));
  assert.match(rail, /이 단지 노트 쓰기/);
  assert.match(rail, /\$\{askingHref \? "col-span-2" : ""\}/);
  assert.match(strip(read("app/complex/[id]/MobileActionBar.tsx")), /이 단지 노트 쓰기/);
});

test("B5 · 전월세(폰) — 파란 판 → 흰 카드 · '중앙값 · 건수'는 머리 한 번", () => {
  const src = strip(read("app/complex/[id]/ComplexRentSection.tsx"));
  assert.doesNotMatch(src, /data-tone="blue"/);
  assert.equal((src.match(/중앙값 · 건수/g) ?? []).length, 1);
  assert.match(src, /<div className="card rounded-2xl px-4 pb-1 pt-2\.5 md:hidden">/);
});

test("B6 · 요약 탭 아래 같은 이름 카드 제목 없음", () => {
  assert.match(strip(read("app/complex/[id]/page.tsx")), /aiTitle=""/);
  assert.match(strip(read("app/complex/[id]/hub-client.tsx")), /\{aiTitle && <span className="t-body font-bold text-ink">\{aiTitle\}<\/span>\}/);
});

test("B7 · 동 화면 면적대 카드에 면적대 표(같은 최근 실거래 표가 두 번 나오던 버그)", () => {
  const src = strip(read("app/dong/[region]/[dong]/page.tsx"));
  const band = src.slice(src.indexOf("면적대별 거래금액"), src.indexOf(">최근 실거래<"));
  assert.match(band, /bands\.map\(\(b\) =>/);
  assert.doesNotMatch(band, /dealTable\(/);
  assert.equal((src.match(/>최근 실거래</g) ?? []).length, 1);
});

test("B8 · 동 최근 실거래 열 = 단지 → 금액 → 전용 → 층 → 계약(폰에서 금액이 화면 안)", () => {
  const src = strip(read("app/dong/[region]/[dong]/page.tsx"));
  const head = src.slice(src.indexOf("const dealTable"), src.indexOf("</thead>", src.indexOf("const dealTable")));
  const order = ["단지", "금액", "전용", "층", "계약"].map((w) => head.indexOf(`>${w}</th>`));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), String(order));
});

test("B9 · 동 단지 표 — 폰 네 열 · 이름 잉크 · 판 없음 · 접힘 단추 40px", () => {
  const src = strip(read("app/dong/[region]/[dong]/DongComplexTable.tsx"));
  assert.equal((src.match(/\$\{WIDE\}/g) ?? []).length, 6);
  assert.match(src, /const WIDE = "max-md:hidden";/);
  assert.doesNotMatch(src, /text-primary no-underline md:max-w-none|data-tone="blue"/);
  assert.match(src, /<summary className="tap-line flex min-h-10/);
});

test("B10 · 동 머리 아래 링크 한 줄(회색 · 40px) · 사실 줄 꼬리 없음 · 관련 화면 흰 카드", () => {
  const src = strip(read("app/dong/[region]/[dong]/page.tsx"));
  assert.match(src, /const TOP_LINK = "tap-line inline-flex min-h-10 items-center font-bold text-text-2 no-underline hover:text-ink md:min-h-6";/);
  assert.doesNotMatch(src, /className="tap-line font-bold text-primary"/);
  assert.doesNotMatch(src, /건<\/strong> · 국토교통부 실거래 · 매물 호가 아님/);
  assert.doesNotMatch(src, /data-tone="blue"/);
  assert.match(src, /<nav aria-label="관련 화면" className="card rounded-2xl px-4 py-1">/);
});

test("B11 · 지역 실거래 — 표 색판 없음 · 사실 줄 한 줄 · 관련 화면 흰 카드", () => {
  const src = strip(read("app/tx/[region]/page.tsx"));
  assert.doesNotMatch(src, /data-tone="blue"/);
  assert.doesNotMatch(src, /곳 이상<\/strong> · 국토교통부 실거래 · 매물 호가 아님/);
  assert.match(src, /<nav aria-label="관련 화면" className="card rounded-2xl px-4 py-1">/);
  const css = read("app/globals.css");
  const tail = css.slice(css.lastIndexOf("[1230 · B]"));
  assert.match(tail, /:is\(main, \.lq-scope\) \[data-tone="plain"\] > \.lq-panel \{/);
  assert.doesNotMatch(tail, /#[0-9a-fA-F]{3,8}\b|gradient|font-weight:\s*800/);
});

test("B12 · 지역 화면 — 단지 목록 판 없음 · 가격 잉크 · 전체 단추 한 줄 40px · 제목 옆 기준 꼬리는 푸터", () => {
  const list = strip(read("app/region/[id]/RegionComplexList.tsx"));
  assert.match(list, /data-tone="plain"/);
  assert.match(list, /t-body font-bold t-num text-ink/);
  const exp = strip(read("app/region/[id]/ExpandableComplexRows.tsx"));
  assert.match(exp, /press mt-2 flex min-h-10 w-full items-center justify-center rounded-lg border border-line/);
  assert.doesNotMatch(exp, /text-primary/);
  const page = strip(read("app/region/[id]/page.tsx"));
  assert.doesNotMatch(page, /서울 전체 단지 보기 →|구간 전체 보기 →|임장 가이드 →/);
  /* 24px 글자 링크는 문장 속 개편 후 지역 이름 하나만(글 속 파란 링크) — 카드 끝 링크는 MORE_LINK(40px) */
  assert.equal((page.match(/min-h-\[24px\]/g) ?? []).length, 1);
  assert.match(page, /const MORE_LINK = "tap-line inline-flex min-h-10 items-center t-sub font-bold text-text-2 no-underline hover:text-ink md:min-h-8";/);
  assert.equal((page.match(/className=\{(`mt-1 \$\{)?MORE_LINK/g) ?? []).length, 6);
  assert.match(page, /\{txRegion\.name\} 단지 목록 ›/);
  assert.match(page, /<h2 className="t-section text-ink">전월세 시장<\/h2>\s*<FooterNote label="전월세 시장">/);
  assert.match(page, /<h2 className="t-section text-ink">평형대별 매매 실거래<\/h2>\s*<FooterNote label="평형대별 매매 실거래">/);
});

test("B13 · 단지 목록 — 첫 화면 파란 링크 줄 없음 · 파란 채움 단추 → btn-primary · 고른 구 = chip-active", () => {
  const src = strip(read("app/complex/browse/page.tsx"));
  assert.doesNotMatch(src, /bg-primary px-5|text-white|bg-primary-soft text-primary|text-primary/);
  assert.match(src, /btn-primary inline-flex min-h-11/);
  assert.match(src, /active \? "chip-active border"/);
  assert.match(src, /\{!summariesFailed && summaries\.length > 0 && \(/);
  /* 면적대·가격대 링크는 목록 아래(다음 행동 줄) */
  assert.ok(src.indexOf("지역별 면적대·가격대 실거래 보기 ›") > src.indexOf("<ComplexSummaryTable"));
});
