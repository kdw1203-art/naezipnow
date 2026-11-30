/* [1219 · 1–12] 시각 디자인 — 커버 폴백 색 · 점수 배지 구간 · 큰 가격 · 버튼 3단 · 칩 한 모양 · 섹션 제목 · 아이콘 선 1.8 ·
   고정폭 숫자 · 브랜드 심볼 빈 화면 · 다크 표면 토큰 · 사진 자리표시 · 이동 진행바. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coverTint, coverTintIndex, COVER_TINTS } from "../../lib/notes/cover-tint";
import { scoreBand, scoreBandClass, SCORE_BAND_GOOD, SCORE_BAND_MID } from "../../lib/format/score-band";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
const css = read("app/globals.css");
const tail = css.slice(css.indexOf("[1219 · 시각 1–12]"));

test("1 커버 폴백 — 브랜드 토큰 세 면 · 같은 시드는 같은 색 · 여러 단지는 세 색이 다 나온다", () => {
  assert.equal(COVER_TINTS.length, 3);
  for (const t of COVER_TINTS) {
    assert.match(t.bg, /^var\(--[a-z-]+\)$/);
    assert.match(t.ink, /^var\(--[a-z-]+\)$/);
  }
  assert.deepEqual(coverTint("래미안 원베일리"), coverTint(" 래미안 원베일리 "));
  assert.equal(coverTintIndex(null), coverTintIndex(""));
  const seen = new Set(["헬리오시티", "잠실엘스", "은마", "파크리오", "래미안 원베일리", "아크로리버파크", "트리마제", "도곡렉슬"].map(coverTintIndex));
  assert.equal(seen.size, 3, "여덟 단지에 세 색이 다 쓰인다");
  const cover = strip(read("app/components/CoverImage.tsx"));
  assert.match(cover, /fallback == null && tintSeed != null/);
  assert.match(cover, /coverTint\(tintSeed\)/);
});

test("2 점수 배지 — 80↑ 성공 · 60↑ 중립 · 60↓ 주의 · 토큰 클래스만", () => {
  assert.equal(SCORE_BAND_GOOD, 80);
  assert.equal(SCORE_BAND_MID, 60);
  assert.equal(scoreBand(100), "good");
  assert.equal(scoreBand(80), "good");
  assert.equal(scoreBand(79.9), "mid");
  assert.equal(scoreBand(60), "mid");
  assert.equal(scoreBand(59), "low");
  assert.equal(scoreBand(0), "low");
  assert.equal(scoreBand(Number.NaN), "mid");
  assert.equal(scoreBandClass(85), "bg-success-soft text-success");
  assert.equal(scoreBandClass(70), "bg-bg text-text-2");
  assert.equal(scoreBandClass(40), "bg-warning-soft text-warning");
  const badge = strip(read("app/components/ScoreBadge.tsx"));
  assert.match(badge, /SCORE_BAND_CLASS\[band\]/);
  assert.doesNotMatch(badge, /#[0-9a-fA-F]{3,6}\b|text-\[\d|rounded-\[\d/);
});

test("3 큰 가격 — 억은 크게 · 만은 한 단계 작게 · eokManParts 하나", () => {
  const src = strip(read("app/components/PriceBig.tsx"));
  assert.match(src, /import \{ eokManParts \} from "@\/lib\/format\/eok-man";/);
  assert.match(src, /title: "t-title"/);
  assert.match(src, /title: "t-section"/);
  assert.match(src, /price-big-man/);
  assert.doesNotMatch(src, /text-\[\d|rounded-\[\d/);
  assert.match(strip(read("app/components/viz/PriceHistoryChart.tsx")), /<PriceBig manwon=\{shown\.avgMan\}/);
});

test("4 버튼 높이 3단 — 40 / 44 / 52 가 파일 끝에서 이긴다 · <Button> 도 같은 눈금", () => {
  assert.match(tail, /\.btn-sm \{\s*height: 40px;\s*\}/);
  assert.match(tail, /\.btn-md \{\s*height: 44px;\s*\}/);
  assert.match(tail, /\.btn-lg \{\s*height: 52px;\s*\}/);
  const btn = read("app/components/ui/Button.tsx");
  assert.match(btn, /sm: "btn-h-sm /);
  assert.match(btn, /md: "btn-h-md /);
  assert.match(btn, /lg: "btn-h-lg /);
});

test("5 칩 한 모양 — 높이 40 · 좌우 14 · 알약 · 표시 방식은 components 층(유틸리티가 이긴다)", () => {
  assert.match(tail, /@layer components \{\s*\.chip:not\(\.chip-pad, \.chip-pad-tight\),/);
  assert.match(tail, /min-height: 40px;\s*padding-block: 0;\s*padding-inline: 14px;\s*border-radius: 999px;/);
  assert.match(tail, /\[data-one-hand="on"\] \.chip:not\(\.chip-pad, \.chip-pad-tight\) \{\s*min-height: 48px;/);
});

test("6 섹션 제목 — 공용 조각의 h2 는 t-section 하나", () => {
  for (const f of ["app/components/CitationBlock.tsx", "app/components/PressSummaryBlock.tsx", "app/components/HomeWatchlistBrief.tsx"]) {
    const s = strip(read(f));
    assert.doesNotMatch(s, /<h2 className="t-body/, f);
    assert.match(s, /<h2 className="t-section text-ink"/, f);
  }
});

test("7 아이콘 선 1.8 — 기본값 1.8 · 공용 조각에 굵은 선 덮어쓰기 없음", () => {
  assert.match(read("app/components/Icon.tsx"), /strokeWidth = 1\.8,/);
  for (const f of [
    "app/components/FollowButton.tsx",
    "app/components/ReportButton.tsx",
    "app/components/ShareLinkButton.tsx",
    "app/components/explain/Explain.tsx",
    "app/components/GuestWatchGate.tsx",
  ]) {
    assert.doesNotMatch(read(f), /<Icon[^>]*strokeWidth=/, f);
  }
  assert.match(read("app/components/BackToTop.tsx"), /strokeWidth="1\.8"/);
  assert.match(read("app/components/ui/ExternalLink.tsx"), /strokeWidth="1\.8"/);
});

test("8 숫자 고정폭 — 가격 · 점수 · 표 칸 · 날짜", () => {
  assert.match(tail, /\.won,\s*\.price-big,\s*\.score-badge,[\s\S]*?td,[\s\S]*?time \{\s*font-variant-numeric: tabular-nums;/);
});

test("9 빈 화면 · 404 그림 = 브랜드 심볼 한 장(EmptyMark)", () => {
  const mark = strip(read("app/components/EmptyMark.tsx"));
  assert.match(mark, /stroke="var\(--brand-symbol-ink\)"/);
  assert.match(mark, /fill="var\(--brand-dot\)"/);
  const nf = strip(read("app/components/NotFoundBody.tsx"));
  assert.match(nf, /<EmptyMark size=\{64\}/);
  assert.doesNotMatch(nf, /<svg/);
  const empty = strip(read("app/components/ui/EmptyState.tsx"));
  assert.match(empty, /<EmptyMark size=\{32\} breathe=\{false\}/);
  assert.doesNotMatch(empty, /<Illust\b/);
});

test("10 다크 — 유리 대체 면 · 고스트/아이콘 단추 호버 · 칩/입력 테두리가 토큰", () => {
  assert.doesNotMatch(css, /\.lg-capsule \{\s*background: rgba\(255, 255, 255, 0\.92\);/);
  assert.match(css, /\.btn-ghost:hover \{\s*background: var\(--divider\);/);
  assert.match(css, /\.icon-btn:hover \{\s*background: var\(--divider\);/);
  assert.match(css, /\.chip-check \{\s*border-radius: 8px;\s*border: 1px solid var\(--border-strong\);/);
});

test("11 사진 자리표시 — 받기 전 .cover-ph · 받으면 뗌 · 움직임 줄이기 존중", () => {
  const cover = strip(read("app/components/CoverImage.tsx"));
  assert.match(cover, /onLoad=\{\(\) => setLoaded\(true\)\}/);
  assert.match(cover, /loaded \? "" : " cover-ph"/);
  assert.match(cover, /el\.complete && el\.naturalWidth > 0\) setLoaded\(true\)/);
  assert.match(tail, /\.cover-ph \{\s*background-color: var\(--divider\);/);
  assert.match(tail, /@media \(prefers-reduced-motion: reduce\) \{\s*\.cover-ph \{\s*animation: none;/);
});

test("12 이동 진행바 — RouteProgress 이름표 = NavigationProgress 하나 · 클릭 + 뒤로/앞으로 · 경로 바뀌면 끝", () => {
  assert.match(read("app/components/RouteProgress.tsx"), /export \{ NavigationProgress as RouteProgress \} from "\.\/motion\/NavigationProgress";/);
  const np = strip(read("app/components/motion/NavigationProgress.tsx"));
  assert.match(np, /document\.addEventListener\("click", onClick, true\)/);
  assert.match(np, /window\.addEventListener\("popstate", onPop\)/);
  assert.match(np, /const pathname = usePathname\(\);/);
  assert.match(np, /finishRef\.current\?\.\(\);\s*\}, \[pathname\]\);/);
  assert.doesNotMatch(np, /useSearchParams/);
});
