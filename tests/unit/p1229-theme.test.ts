/* [1229 · D10·E13·E14] 광고 push 칸마다 한 번 · 남은 파랑 → 테마 · 다크 모드 글자 토큰 복구 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pushAdOnce, AD_PUSHED_ATTR } from "../../lib/ads/push-when-visible.ts";

const code = (p: string) => readFileSync(p, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** 가짜 <ins> — 속성 읽기 · 쓰기와 isConnected 만 흉내 낸다 */
function fakeIns(attrs: Record<string, string> = {}, connected = true) {
  const a = new Map(Object.entries(attrs));
  return {
    isConnected: connected,
    hasAttribute: (n: string) => a.has(n),
    setAttribute: (n: string, v: string) => void a.set(n, v),
    getAttribute: (n: string) => a.get(n) ?? null,
  };
}

test("[1229 · D10] pushAdOnce — 같은 <ins> 는 한 번만 민다(엄격 모드 재실행 · 두 부품 공유)", () => {
  const q: unknown[] = [];
  const ins = fakeIns();
  assert.equal(pushAdOnce(ins, q), true);
  assert.equal(q.length, 1);
  assert.deepEqual(q[0], {});
  assert.equal(ins.getAttribute(AD_PUSHED_ATTR), "1", "민 칸에 표시");
  assert.equal(pushAdOnce(ins, q), false, "두 번째는 건너뜀");
  assert.equal(q.length, 1);
});

test("[1229 · D10] pushAdOnce — 이미 처리된 칸 · 문서에서 떨어진 칸 · 칸 없음은 밀지 않는다", () => {
  const q: unknown[] = [];
  assert.equal(pushAdOnce(fakeIns({ "data-adsbygoogle-status": "done" }), q), false, "애드센스가 이미 채운 칸");
  assert.equal(pushAdOnce(fakeIns({}, false), q), false, "떨어진 칸");
  assert.equal(pushAdOnce(null, q), false);
  assert.equal(pushAdOnce(undefined, q), false);
  assert.equal(q.length, 0);
  /* 칸 두 개면 두 번 — 칸 수만큼만 */
  assert.equal(pushAdOnce(fakeIns(), q), true);
  assert.equal(pushAdOnce(fakeIns(), q), true);
  assert.equal(q.length, 2);
});

test("[1229 · D10] pushAdOnce — 큐가 던져도(차단기) 조용히 넘기고 칸은 민 것으로 표시", () => {
  const ins = fakeIns();
  const bad = {
    push() {
      throw new Error("blocked");
    },
  };
  assert.equal(pushAdOnce(ins, bad), true);
  assert.equal(pushAdOnce(ins, bad), false);
});

test("[1229 · D10] 광고 부품 둘 다 자기 <ins> 를 ref 로 잡고 pushAdOnce 로만 민다", () => {
  for (const f of ["app/components/ads/AdZoneUnit.tsx", "app/components/ads/AdSenseUnit.tsx"]) {
    const src = code(f);
    assert.match(src, /const insRef = useRef<HTMLModElement \| null>\(null\);/, f);
    assert.match(src, /pushedRef\.current = pushAdOnce\(insRef\.current\);/, f);
    assert.match(src, /<ins\s+ref=\{insRef\}/, f);
    assert.doesNotMatch(src, /adsbygoogle \|\| \[\]\)\.push\(/, `${f} — 직접 push 없음`);
  }
});

test("[1229 · E13] 장식 · 상태 파랑 → 테마(잉크) — 노트 레일 · 거래 카드 배지 · 비율 막대 · 머리 메뉴", () => {
  const notes = code("app/notes/notes-feed-client.tsx");
  assert.match(notes, /regionPick === null \? "font-bold text-ink" : "text-text-2"/);
  assert.match(notes, /regionPick === r\.label \? "bg-bg font-bold text-ink" : "text-text-2"/);
  assert.match(notes, /rounded-full bg-ink\/50" style=\{\{ width: `\$\{\(r\.count \/ top\) \* 100\}%` \}\}/);
  assert.doesNotMatch(notes, /bg-primary\/60/);
  assert.match(notes, /rounded-full bg-bg text-ink" aria-hidden="true">\s*<Icon name="repeat"/);

  const deal = code("app/components/deals/DealCard.tsx");
  assert.doesNotMatch(deal, /bg-down-soft/, "배지에 하락 파랑 면 없음");
  assert.doesNotMatch(deal, /text-primary/);
  assert.match(deal, /const BADGE = "bg-bg font-bold text-ink";/);
  assert.match(deal, /const TONE = \{ up: "text-up", down: "text-down", flat: "text-text-3" \} as const;/, "등락 색은 그대로");

  assert.match(code("app/tx/TxRegionGroups.tsx"), /block h-full rounded-full bg-ink\/40/);
  assert.match(code("app/complex/[id]/ComplexAreaBands.tsx"), /absolute inset-y-0 rounded-full bg-ink\/20/);
  assert.match(code("app/components/viz/ColumnBars.tsx"), /idx === peak \? "bg-ink" : it\.value > 0 \? "bg-ink\/25" : "bg-line"/);
  assert.match(code("app/my/MyHubView.tsx"), /block h-full rounded-full bg-ink transition-all/);
  const sum = code("app/components/ComplexSummaryTable.tsx");
  assert.match(sum, /ranked && i < 3 \? "text-ink" : "text-text-3"/);
  assert.match(sum, /block h-full rounded-full bg-ink\/50/);
  assert.match(code("app/components/compact/MiniBar.tsx"), /block h-full rounded-full bg-ink\/50/);
  for (const f of ["app/tx/TxRegionGroups.tsx", "app/complex/[id]/ComplexAreaBands.tsx", "app/components/viz/ColumnBars.tsx", "app/components/compact/MiniBar.tsx", "app/components/ComplexSummaryTable.tsx"]) {
    assert.doesNotMatch(code(f), /bg-primary\b/, `${f} — 막대에 파랑 없음`);
  }
});

test("[1229 · E13·E14] globals.css 끝 블록 — 다크 글자 토큰 복구 · 머리 메뉴 잉크 · 토큰만", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const blk = css.slice(css.lastIndexOf("[1229 · E14]"));
  assert.match(blk, /html\.dark \{\s*--ink: var\(--on-dark\);/);
  for (const t of ["--text-1", "--text-2", "--text-3"]) {
    assert.match(blk, new RegExp(`${t}: color-mix\\(in srgb, var\\(--on-dark\\) \\d+%, var\\(--surface\\)\\);`), t);
  }
  assert.match(blk, /--primary-soft: color-mix\(in srgb, var\(--primary\) 16%, var\(--surface\)\);/);
  assert.match(blk, /--primary-strong: color-mix\(in srgb, var\(--primary\) 60%, var\(--on-dark\)\);/);
  assert.match(blk, /\.nav-underline::after \{\s*background: var\(--ink\);/);
  assert.match(blk, /\.nav-underline\[data-active="true"\] \{\s*background: color-mix\(in srgb, var\(--ink\) 7%, transparent\);\s*color: var\(--ink\);/);
  assert.doesNotMatch(blk, /#[0-9a-fA-F]{3,6}\b/, "hex 없음(토큰만)");
  assert.doesNotMatch(blk, /gradient/i);
  assert.doesNotMatch(blk, /font-weight:\s*800/);
  /* 다크 채움 단추([1228])는 --ink 를 따른다 — 복구된 밝은 잉크 위 판 색 글자 */
  assert.match(css, /html\.dark \{\s*--primary-fill: var\(--ink\);\s*--on-primary-fill: var\(--surface\);/);
});

test("[1229 · 테마 정리정돈] 연파랑 칩 · 보조 단추 → 잉크 한 꼴 · 동네 칸 고른 칸 잉크 · 주간 다이제스트 뉴스룸 꼴 · 썸네일 점수 칩 한 꼴", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("app/globals.css", "utf8");
  const tail = css.slice(css.lastIndexOf("[1229 · 테마 정리정돈]"));
  assert.match(tail, /\.btn-soft:not\(:where\(\.tool-scope \*\)\),\s*:is\(a, button, span, div\)\.bg-primary-soft\.text-primary:not\(:where\(\.tool-scope \*\)\)/);
  assert.doesNotMatch(tail, /#[0-9a-fA-F]{3,6}\b/);
  assert.match(readFileSync("app/town/TownCategoryNav.tsx", "utf8"), /"border-ink bg-surface"/);
  const dg = readFileSync("app/digest/(index)/page.tsx", "utf8");
  assert.doesNotMatch(dg, /glass-strong|HouseMark/);
  assert.match(dg, /<p className="m-0 mt-1 t-sub text-text-2">\{previewLine\}<\/p>/);
  const { THUMB_SCORE_CLASS } = await import("../../lib/format/score-band");
  assert.equal(THUMB_SCORE_CLASS, "bg-surface text-ink ring-1 ring-line");
  assert.match(readFileSync("app/components/home/HomeMine.tsx", "utf8"), /typeof n\.score === "number" && n\.score > 0/);
});

test("[1229 · 상태바] 홈 화면 앱 상태바 띠 — 옛 iOS(앵커 위치 미지원)에서만 · iOS 26 은 페이지가 상태바 밑까지", () => {
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /@media \(display-mode: standalone\) \{\s*@supports not \(anchor-name: --nz-status\) \{\s*html::before \{/);
  /* 띠가 조건 없이 그려지는 옛 꼴은 없다 */
  assert.doesNotMatch(css, /@media \(display-mode: standalone\) \{\s*html::before \{/);
  assert.match(readFileSync("app/layout.tsx", "utf8"), /content="black-translucent"/);
});
