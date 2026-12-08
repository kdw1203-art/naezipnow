/* [1254] 성능 — 지역 화면 폰 INP(펼치기 · 지표 탭 · 한 줄 맞춤 쉬는 틈 작업)와 대출 계산기 첫 JS 예산 여유. 되돌아가지 않게 핵심 꼴만 본다 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

test("1 · 단지 목록 펼치기 — 전환(startTransition)으로 그려 탭 응답을 먼저 보낸다", () => {
  const src = read("app/region/[id]/ExpandableComplexRows.tsx");
  assert.match(src, /onClick=\{\(\) => startTransition\(\(\) => setOpen\(true\)\)\}/);
});

test("2 · 시세 흐름 지표 탭 — 탭 표시는 바로, 그래프는 늦춘 값(useDeferredValue) + memo 로 따로", () => {
  const src = read("app/region/[id]/RegionTrendCard.tsx");
  assert.match(src, /const shownKey = useDeferredValue\(key\);/);
  assert.match(src, /const TrendChart = memo\(function TrendChart/);
  assert.match(src, /<TrendChart cur=\{cur\} \/>/);
});

test("3 · 한 줄 맞춤 — 쉬는 틈마다 조각(SLICE_MS)으로 나눠 재고, 창 크기 바뀔 때만 되돌린 뒤 다시 잰다", () => {
  const src = read("app/components/OneLineFit.tsx");
  assert.match(src, /const SLICE_MS = 8;/);
  assert.match(src, /if \(performance\.now\(\) - t0 >= SLICE_MS\) break;/);
  assert.match(src, /fitter\.start\(true\)/);
  assert.match(src, /fitter\.stop\(\);/);
});

test("4 · 대출 계산기 — 셸은 서버 page.tsx 에서, 결과 카드는 따로 받는 조각(LoanResults)으로", () => {
  const client = read("app/calculator/calculator-client.tsx");
  assert.doesNotMatch(client, /import \{ PageShell \}/, "클라이언트에서 PageShell 을 부르면 서버 푸터까지 첫 JS 에 실린다");
  assert.match(client, /const loadLoanResults = \(\) => import\("\.\/LoanResults"\);/);
  assert.match(client, /requestIdleCallback/);
  const page = read("app/calculator/page.tsx");
  assert.match(page, /<PageShell breadcrumb="투자 도구 › 대출 계산기" title="대출 계산기" wide>/);
  const results = read("app/calculator/LoanResults.tsx");
  assert.match(results, /^"use client";/);
  assert.match(results, /export function LoanResultCard/);
});
