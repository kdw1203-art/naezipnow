/* [1213 · 간결 공통] 소유자 2026-11-29 "1줄 이상은 1줄로 · 중복은 하나로 · 간결 · 직관 · 기능 레이어가 깊지 않게" — 공통 장치 잠금 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error — .mjs 스크립트(타입 없음)
import { measure } from "../../scripts/check-simple-ui.mjs";
import { dedupeNotes } from "../../lib/ui/dedupe-notes";

const read = (p: string) => readFileSync(p, "utf8");

test("간결 게이트 — 접기 안 접기 · 70자 넘는 문장 · 같은 고지 두 번(FooterNote 안은 제외)을 센다", () => {
  assert.equal(measure("<details><summary>a</summary><details><summary>b</summary></details></details>").nest, 1);
  assert.equal(measure("<details><summary>a</summary></details><details></details>").nest, 0);
  /* [1218] 소유자 "2줄 이상 설명 최소화" — 긴 문장 기준 70 → 40자 · 제네릭(useState<…>)은 글자로 세지 않는다 */
  assert.equal(measure(`<p>${"가".repeat(41)}</p>`).long, 1);
  assert.equal(measure(`<p>${"가".repeat(40)}</p>`).long, 0);
  assert.equal(measure(`useState<string>("서울특별시가나다라마바사아자차카타파하가나다라마바사아자차카타파하"); const [a] = useState<`).long, 0);
  assert.equal(measure("<p>투자 권유 아님</p><p>투자 권유 아님</p>").dup, 1);
  assert.equal(measure("<p>투자 권유 아님</p><FooterNote>투자 권유 아님</FooterNote>").dup, 0);
  assert.equal(measure("{/* 투자 권유 투자 권유 */}<p>x</p>").dup, 0, "주석은 세지 않는다");
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.scripts.build, /npm run check:ai-look && npm run check:simple-ui &&/);
  assert.equal(pkg.scripts["check:simple-ui"], "node scripts/check-simple-ui.mjs");
});

test("푸터 기준 · 출처 — 같은 글은 하나만(뒤의 것을 숨김)", () => {
  assert.deepEqual(dedupeNotes(["출처 국토부", "출처  국토부", "다른 줄", ""]), [false, true, false, false]);
  const footer = read("app/components/Footer.tsx");
  assert.match(footer, /<div id="page-notes-body"[^>]*\/>\s*<PageNotesDedupe \/>/);
});

test("2번 안에 — 메뉴 정비사업 = 통합 지도 정비 필터", () => {
  assert.match(read("app/components/nav-data.ts"), /\{ label: "정비사업", href: "\/map\?filter=redev" \}/);
});
