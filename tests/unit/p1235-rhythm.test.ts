/* [1235] 소유자 "테마의 규칙성 · 크기 등 통일성 있게"(홈 폰 캡처) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1235] 홈 공용 규칙 — 섹션 간격 · 머리 줄 · 40px 전체 › · 썸네일 모서리 rounded-2xl", () => {
  const r = readFileSync("app/components/home/home-rhythm.ts", "utf8");
  assert.match(r, /HOME_SECTION = "mt-6 flex flex-col gap-2\.5 md:mt-8"/);
  assert.match(r, /HOME_MORE = "tap-line inline-flex min-h-\[40px\] items-center t-sub font-bold text-text-2 no-underline"/);
  assert.match(r, /rounded-2xl bg-divider/);
  const page = readFileSync("app/page.tsx", "utf8");
  assert.equal((page.match(/className=\{HOME_SECTION\}/g) ?? []).length, 2, "공개 임장노트 · 실거래/신고가 줄");
  assert.doesNotMatch(page, /rounded-xl bg-divider/);
  assert.match(page, /<DealCard key=\{v\.key\} v=\{v\} compact \/>/);
  /* [1249] owner-approved — 디자인 4: PC 는 격자(md 3칸 · lg 5칸) */
  assert.match(page, /\[&>li\]:w-\[42%\] md:grid-cols-3/);
});

test("[1235] 실거래 카드 compact — 글자 한 단계 아래 · 비교 한 줄 · /today 는 큰 카드 그대로", () => {
  const src = readFileSync("app/components/deals/DealCard.tsx", "utf8");
  assert.match(src, /export function DealCard\(\{ v, compact = false \}/);
  assert.match(src, /\(c \? v\.lines\.slice\(0, 1\) : v\.lines\)/);
  assert.match(src, /c \? "t-sub" : "t-body"/);
  assert.match(src, /c \? "mt-0\.5 t-body" : "mt-1\.5 t-section"/);
  assert.doesNotMatch(readFileSync("app/today/page.tsx", "utf8"), /compact/);
});
