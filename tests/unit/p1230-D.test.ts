/* [1230 · D1..D13] 홈 · 검색 · 동네 · 정비사업 · 메뉴 · 탭바 — 테마 한 꼴(파랑 → 잉크) · 중복 정리 · 누름 칸 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MENU_ORDER, NAV, menuOrder } from "@/app/components/nav-data";

const read = (p: string) => readFileSync(p, "utf8");
/* 주석은 빼고 본다 — 걷어낸 문구가 [1230] 주석에 남아 있다 */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "");
const css = read("app/globals.css");
const tail = css.slice(css.indexOf("[1230 · D1]"));

test("D1 선택 칩 — 잉크 채움 한 꼴(공용 .chip-active · 다중선택 · 옅은 칩)", () => {
  assert.ok(css.indexOf("[1230 · D1]") > 0);
  assert.match(tail, /\.chip-active \{\s*background: var\(--ink\);\s*color: var\(--surface\);/);
  assert.match(tail, /\.chip-check-active \{[^}]*var\(--ink\)/);
  assert.match(tail, /\.chip-soft:not\(:where\(\.tool-scope \*\)\) \{[^}]*var\(--ink\)/);
  assert.doesNotMatch(tail, /#[0-9a-fA-F]{3,8}\b|gradient|font-weight:\s*800/, "토큰만");
});

test("D2 목록 판 색 순환 걷기 — 파랑 · 한지 · 민트 · 모래 판이 모두 중립 선(다크 포함)", () => {
  assert.match(tail, /:root,\s*html\.dark \{[^}]*--lq-blue: var\(--border\);[^}]*--lq-sand: var\(--border\);[^}]*--lq-fill: var\(--surface\);/);
  assert.match(tail, /t-section::before[^{]*\{\s*content: none;/);
});

test("D3 탭바 — 현재 탭 · 기록 칸 강조는 잉크(파랑 아님)", () => {
  const t = read("app/components/TabBar.tsx");
  assert.match(t, /isActive\(tab\) \|\| tab\.center \? "text-ink" : "text-text-2"/);
  assert.match(t, /var\(--ink\)_8%/);
  assert.doesNotMatch(t, /var\(--primary\)_10%/);
});

test("D4 전체 메뉴 순서 — PC 머리 메뉴와 같은 순서(뉴스가 도구 앞)", () => {
  assert.deepEqual([...MENU_ORDER], ["임장노트", "지도·분석", "동네", "뉴스", "도구"]);
  assert.deepEqual(menuOrder(NAV).map((g) => g.label), NAV.map((g) => g.label));
});

test("D5 전체 메뉴 — 파랑 상태색 · 손 rgba 없음 · 아래 마이페이지 중복 단추 없음", () => {
  const m = code("app/components/MobileMenu.tsx");
  assert.doesNotMatch(m, /rgba\(27, 75, 145/);
  assert.doesNotMatch(m, /text-primary|bg-primary-soft/);
  assert.match(m, /aria-current=\{activeNavLabel === item\.label \? "true" : undefined\}/);
  assert.doesNotMatch(m, /href="\/my" className="glass/);
});

test("D6 · D7 · D8 검색 — 잉크 입력 칸 · 괄호 단서 없음 · 결과 없음 한 칸 · 공용 선택 칩 · 판 색 없음", () => {
  const s = code("app/search/search-client.tsx");
  assert.match(s, /border-\[1\.5px\] border-ink bg-surface/);
  assert.match(s, /placeholder="단지 · 지역 · 예: 마포구 신축"/);
  assert.doesNotMatch(s, /인기 순위 아님|최근 6개월 실거래·조회 기준|매물·임장노트·이웃 이야기·뉴스에도 없음/);
  assert.doesNotMatch(s, /NO_MATCH_EXAMPLE/);
  assert.match(s, /const noResults = hasQuery && !busy && !notice && failed\.length === 0 && total === 0;/);
  assert.match(s, /filter === t\.key \? "chip-active"/);
  assert.doesNotMatch(s, /data-tone=\{g\.key === "complexes" \? "blue"/);
  assert.doesNotMatch(s, /border-primary bg-primary-soft text-primary/);
  const p = code("app/search/UnifiedSuggestPanel.tsx");
  assert.doesNotMatch(p, /bg-primary-soft|NO_MATCH_EXAMPLE/);
});

test("D9 동네 — 같은 숫자 한 번 · 전체 목록 여는 줄 40px", () => {
  const t = read("app/town/page.tsx");
  assert.doesNotMatch(t, /<span className="t-caption text-text-3">\{total\}곳<\/span>/);
  assert.match(t, /<summary className="flex min-h-10 cursor-pointer/);
});

test("D10 본문 아래 수익 보장 고지 상자 → 푸터 한 곳(푸터는 늘 같은 글)", () => {
  for (const f of ["app/apply/(index)/page.tsx", "app/auctions/page.tsx", "app/town/experts/page.tsx"]) {
    assert.doesNotMatch(code(f), /<ComplianceNotice/, f);
  }
  assert.match(read("app/components/Footer.tsx"), /\{NO_PROFIT_GUARANTEE_TEXT\}/);
});

test("D11 정비사업 — 제목 옆 안내 걷기 · 중립 단계 칩 · 목록 설명은 푸터로", () => {
  const r = code("app/redevelopment/(index)/page.tsx");
  assert.doesNotMatch(r, /단계를 누르면 설명 · 도시정비법 일반 절차 기준/);
  assert.match(r, /rounded-full bg-ink t-caption font-bold text-surface/);
  const l = read("app/redev-list/page.tsx");
  assert.match(l, /<FooterNote label="전국 정비구역 목록">/);
});

test("D12 자료 — 제목(PageHead) · 같은 곳 링크 한 번", () => {
  const l = code("app/town/library/page.tsx");
  assert.match(l, /<PageHead title="자료" \/>/);
  assert.doesNotMatch(l, /<TownHero/);
  assert.equal((l.match(/href="\/my\/creator"/g) ?? []).length, 1);
  assert.doesNotMatch(l, /공개 임장노트 보기 ›/);
});

test("D13 분석 — 지도로 찾기 보조 단추 · 입력 포커스는 잉크", () => {
  for (const f of ["app/analysis/ComplexPicker.tsx", "app/analysis/region-search-box.tsx"]) {
    const s = read(f);
    assert.doesNotMatch(s, /font-bold text-primary hover:border-primary|focus:border-primary/, f);
  }
});
