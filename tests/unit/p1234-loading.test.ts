/* [1234] 소유자 "로딩 화면을 지도 띄우거나 할 때 다양하게" */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("[1234] LoadingStage — 종류별 장면 · 팁(실제 기능만) · 2.8초 교체 · 하이드레이션 안전", () => {
  const src = readFileSync("app/components/ui/LoadingStage.tsx", "utf8");
  assert.match(src, /export type LoadingKind = "map" \| "complex" \| "analysis" \| "notes" \| "generic";/);
  assert.match(src, /export const LOADING_TIP_MS = 2800;/);
  assert.match(src, /const \[i, setI\] = useState\(0\);/, "서버 HTML 은 첫 칸");
  assert.match(src, /setI\(Math\.floor\(Math\.random\(\) \* tips\.length\)\);/, "무작위 시작은 마운트 뒤");
  assert.match(src, /aria-hidden="true">\s*\{tips\[i\]\}/, "바뀌는 팁은 낭독하지 않는다");
  /* 팁 목록은 소스에서 읽는다(클라이언트 부품은 node:test 가 불러오지 않는다) — 종류마다 2개 이상 · 한 줄(24자 이하) */
  const block = src.slice(src.indexOf("export const LOADING_TIPS"), src.indexOf("export const LOADING_TIP_MS"));
  for (const k of ["map", "complex", "analysis", "notes", "generic"]) {
    const m = block.match(new RegExp(`${k}: \\[([\\s\\S]*?)\\]`));
    assert.ok(m, k);
    const tips = [...m![1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    assert.ok(tips.length >= 2, k);
    for (const t of tips) assert.ok(t.length <= 24, `${k}: "${t}" 한 줄`);
  }
});

test("[1234] 적용 — 지도 라우트 스켈레톤 · 지도 청크 자리표시 · 지도 SDK 덮개 · AI 분석 · AI 정리", () => {
  assert.match(readFileSync("app/map/loading.tsx", "utf8"), /<LoadingStage kind="map" \/>/);
  assert.match(readFileSync("app/map/MapClientLazy.tsx", "utf8"), /<LoadingStage kind="map" \/>/);
  assert.match(readFileSync("components/map/NaverMap.tsx", "utf8"), /<LoadingOverlay text="지도 불러오는 중" kind="map" \/>/);
  assert.match(readFileSync("app/components/ui/BrandLoader.tsx", "utf8"), /<LoadingStage kind=\{kind\} tone="dark" title=\{text\} \/>/);
  assert.match(readFileSync("app/analysis/ai/[tool]/WorkbenchClient.tsx", "utf8"), /<LoadingStageLazy kind="analysis" tone="plain" \/>/);
  assert.match(readFileSync("app/notes/[id]/AiPendingCard.tsx", "utf8"), /<LoadingStage kind="analysis" tone="dark"/);
});

test("[1234] 장면 CSS — 끝 블록 · 토큰만(그라데이션 · hex 없음) · 동작 줄이기", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const tail = css.slice(css.indexOf("[1234] 로딩 장면"));
  assert.doesNotMatch(tail, /gradient|#[0-9a-fA-F]{3,6}\b|font-weight:\s*8/i);
  for (const k of ["map", "complex", "analysis", "notes"]) assert.ok(tail.includes(`.lstage--${k}`), k);
  assert.match(tail, /@media \(prefers-reduced-motion: reduce\)/);
});
