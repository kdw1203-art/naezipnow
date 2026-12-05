/* [1231] 소유자 "임장노트 · 실거래 · 신고가를 오른쪽에서 왼쪽으로 자동 슬라이드" */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1231] 홈 세 줄 자동 슬라이드 — 임장노트 · 실거래 · 신고가", () => {
  const home = readFileSync("app/page.tsx", "utf8");
  assert.equal((home.match(/<AutoSlide\s/g) ?? []).length, 2, "노트 한 곳 + 실거래 · 신고가 두 줄을 그리는 한 곳");
  assert.match(home, /title: "오늘의 실거래", href: "\/today\?tab=latest", cards: latestPreview, ms: 3400 \}/);
  assert.match(home, /title: "신고가", href: "\/today\?tab=new_high", cards: dealPreview, ms: 4100 \}/);
  assert.match(home, /const dealPreview = seoulFirst\("new_high"\);/);
  assert.match(home, /const latestPreview = seoulFirst\("latest"\);/);
});

test("[1231] AutoSlide — 한 칸씩 왼쪽으로 · 끝이면 처음 · 멈춤 조건 · 동작 줄이기", () => {
  const src = readFileSync("app/components/motion/AutoSlide.tsx", "utf8");
  assert.match(src, /export const AUTO_SLIDE_MS = 3200;/);
  assert.match(src, /el\.scrollBy\(\{ left: stride, behavior: "smooth" \}\)/);
  assert.match(src, /el\.scrollTo\(\{ left: 0, behavior: "smooth" \}\)/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /new IntersectionObserver/);
  assert.match(src, /document\.hidden/);
  for (const ev of ["pointerenter", "pointerleave", "touchstart", "touchend", "focusin", "focusout"]) assert.match(src, new RegExp(`addEventListener\\("${ev}"`), ev);
  assert.match(src, /scroll-x-hidden-bar m-0 flex list-none snap-x snap-mandatory/);
});
