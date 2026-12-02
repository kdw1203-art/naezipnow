/* [1237] 추가 개선 — Q&A 접기 · 지역 "관련" 중복 정리 · 고른 칩 테두리 잉크 · 게시판 빈 목록 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

test("[1237] QaBlock — 답은 접힌 줄(details) · JSON-LD 는 같은 배열", () => {
  const q = read("app/components/QaBlock.tsx");
  assert.match(q, /<details className="faq-compact">/);
  assert.match(q, /faqJsonLd\(items\)/);
  assert.doesNotMatch(q, /<dl /);
});

test("[1237] 지역 화면 — 관련 칸은 용어 · 가이드만(탭 줄 · 머리 칩과 겹치는 다섯 줄 삭제)", () => {
  const p = read("app/region/[id]/page.tsx");
  assert.match(p, /aria-labelledby="region-related"/);
  for (const dup of ["면적대·가격대 실거래 ›", "시장 온도 주간 기록 ›", "월간 리포트 ›</Link>", "동네이야기 ›"]) assert.ok(!p.includes(dup), dup);
  assert.ok(p.includes('"/glossary/jeonse-garyul"'));
});

test("[1237] 고른 칩 테두리 · 게시판 빈 목록", () => {
  const css = read("app/globals.css");
  assert.match(css, /\.border-primary\.bg-primary-soft\.text-primary:not\(:where\(\.tool-scope \*\)\) \{\s*border-color: var\(--ink\);/);
  const b = read("app/board/page.tsx");
  assert.match(b, /res\.total > 0 \|\| p\.q \?/);
  assert.match(b, /BOARD_KINDS\.filter\(\(k\) => k !== p\.kind\)/);
  assert.doesNotMatch(b, /"게시글 없음"/);
});
