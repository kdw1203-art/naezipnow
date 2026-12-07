import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";

/* [1012 · 폰 배율] 소유자가 시안(지금·80·70·60%)을 보고 60% 를 고른 뒤 "글씨는 75% 로" — 폰에서만 뷰포트 배율(0.75)로
   줄이고 여백은 0.8 배로 더 조이며, 탭바는 85% 로 되돌린다. 아래는 그 장치가 조용히 풀리지 않게 잡는 잠금이다. */
const layout = readFileSync("app/layout.tsx", "utf8");
const css = readFileSync("app/globals.css", "utf8");
const tabbar = readFileSync("app/components/TabBar.tsx", "utf8");

test("폰만 — 짧은 변 600px 미만에서만 표식(data-mscale)을 단다(태블릿·데스크톱은 그대로)", () => {
  /* [1026c] 배율 0.75 → 1(네이버 90%). [1253 · 40] 배율 1 이라 viewport 바꿔치기는 지웠다 — 폰 판정 · 표식만 남는다(의도한 변경) */
  assert.match(layout, /Math\.min\(screen\.width,screen\.height\);if\(n>0&&n<600\)document\.documentElement\.setAttribute\('data-mscale','1'\);/);
  assert.match(layout, /<script dangerouslySetInnerHTML=\{\{ __html: MSCALE_SCRIPT \}\} \/>/);
});

test("[1253 · 40] viewport 메타를 고쳐 쓰지 않는다 — 가로 화면 폭 고정 · maximum-scale 없음", () => {
  const start = layout.indexOf("const MSCALE_SCRIPT =");
  const script = layout.slice(start, layout.indexOf('})();";', start) + 7);
  assert.ok(start > 0 && script.includes("data-mscale"));
  assert.doesNotMatch(script, /meta\[name|maximum-scale|MutationObserver|width='\+/);
});

test("iOS 포커스 확대는 입력칸 1rem 규칙이 막는다(maximum-scale 대신)", () => {
  assert.match(css, /select,\s*textarea \{\s*font-size: 1rem;/);
});

test("탭바는 85% — 안쪽 줄만 0.85/0.75 배, 탭바 위 오프셋도 같은 배율", () => {
  assert.match(tabbar, /className="tabbar-row /);
  assert.match(css, /html\[data-mscale\] \.tabbar-row \{\s*zoom: 1\.1333;/);
  assert.match(css, /--nz-tabbar-offset: calc\(77px \+ env\(safe-area-inset-bottom, 0px\)\);/);
});

test("[글씨 75%] 글자는 배율 0.75, 여백은 0.8 배로 더 조여 화면에서 60% · 두세 줄 말줄임은 한 줄로", () => {
  assert.match(css, /html\[data-mscale\] \{\s*--spacing: 3px;/);
  assert.match(css, /html\[data-mscale\] :is\(\.clamp-2, \.line-clamp-2, \.line-clamp-3\) \{\s*-webkit-line-clamp: 1;/);
  assert.match(css, /html\[data-mscale\] :is\(h2, h3, h4\),/);
});
