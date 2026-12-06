/* [1073] 소유자 2026-10-17 — "홈페이지 전반에 간격, 글씨크기, 글자 위치, 칸 조정, 여유공간, 타 사이트 참고, 디자인 개선, 디테일 보강,
 * 심플한 구성, 간편한 이용, 세련된 디자인 … 모든 페이지를 대상으로" (선택: 공통 틀 + 페이지별 세부, 여러 묶음).
 * 이 묶음은 공통 틀 — 페이지마다 고치지 않고 토큰·공통 부품에서 고쳐 모든 페이지에 한 번에 닿는다(docs/design-review-1073.md).
 *  C1 PC·태블릿 글자 단계 — 본문 14 · 보조 13 · 캡션 12 · 카드 제목 16 · 화면 제목 24 · 홈 헤드라인 30(폰 data-mscale 은 그대로).
 *  C2 간격 눈금 3.5 → 4px(8px 눈금) · 토큰 대신 px 로 적은 글자도 PC 에서 같은 단계로.
 *  C3 화면 제목 하나의 단계 — h1 은 t-title(법적 문서 9 · 다이제스트 · 없는 주소 · 전문가 신청 상태 · 카드 · 프로필 · 위젯 · 데이터 출처 · API).
 *  C4 헤더 "노트 쓰기" 한 줄 고정(1024px 두 줄 접힘).
 *  C5 푸터 — 링크 23개 한 덩어리 → 묶음 4개(서비스 · 데이터 · 회사·고객 · 약관·정책) · 사업자 고지는 그 아래 한 칸.
 *  C6 넘침 — /creators 폰 가로 넘침 539px · /auctions 입찰마감 날짜 칸 밖으로. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const css = read("app/globals.css");
/* [1213] 1073 블록은 다음 큰 절([1074 …] 이후 덧붙임) 전까지 — 뒤에 덧붙은 [1213 · 시안 F] 글자 단계는 이 블록이 아니다 */
const block = (() => {
  const s = css.slice(css.indexOf("[1073 · 전 페이지 공통 틀"));
  const end = s.indexOf("[1213 · 시안 F");
  return end > 0 ? s.slice(0, end) : s;
})();

test("C1·C2 PC·태블릿 토큰 — 글자 단계 · 4px 눈금 · px 글자 매핑 · 폰은 건드리지 않는다", () => {
  assert.ok(block.length > 0, "1073 블록이 없다");
  /* 맨 뒤에 덧붙였다(append-only) — 앞선 정의를 지우지 않고 뒤에서 이긴다 */
  assert.ok(css.lastIndexOf("--fs-body: 14px;") > css.indexOf("[1026c · 폰 글자·상자 90%]"));
  const media = block.slice(block.indexOf("@media (min-width: 768px)"));
  for (const [k, v] of [
    ["--fs-display", "30px"],
    ["--fs-title", "24px"],
    ["--fs-section", "16px"],
    ["--fs-body", "14px"],
    ["--fs-sub", "13px"],
    ["--fs-caption", "12px"],
    ["--spacing", "0.25rem"],
  ]) {
    assert.match(media, new RegExp(`${k}: ${v.replace(".", "\\.")};`), k);
  }
  assert.match(media, /\.text-\\\[10px\\\] \{\s*font-size: var\(--fs-caption\);/);
  assert.match(media, /\.text-\\\[12px\\\],\s*\.text-xs \{\s*font-size: var\(--fs-sub\);/);
  assert.match(media, /\.text-\\\[13px\\\] \{\s*font-size: var\(--fs-body\);/);
  assert.match(media, /\.text-\\\[15px\\\] \{\s*font-size: var\(--fs-section\);/);
  /* 폰 값은 이 블록에 없다 — html[data-mscale] 를 다시 적지 않는다 */
  assert.doesNotMatch(block, /data-mscale\]\s*\{/);
  /* 12px 미만 캡션을 다시 만들지 않는다 */
  assert.doesNotMatch(media, /--fs-caption: (9|10|11)px/);
});

test("C3 화면 제목 하나의 단계 — h1 은 t-title", () => {
  const files = [
    "app/legal/page.tsx",
    "app/legal/terms/page.tsx",
    "app/legal/privacy/page.tsx",
    "app/legal/location/page.tsx",
    "app/legal/youth/page.tsx",
    "app/legal/fees/page.tsx",
    "app/legal/community/page.tsx",
    "app/legal/expert/page.tsx",
    "app/legal/privacy-request/page.tsx",
    "app/digest/(index)/page.tsx",
    "app/components/NotFoundBody.tsx",
    "app/my/expert-profile/page.tsx",
    "app/notes/[id]/card/page.tsx",
    "app/u/[handle]/page.tsx",
    "app/widget/page.tsx",
    "app/data-sources/page.tsx",
    "app/developers/page.tsx",
    "app/dev-deals/(index)/page.tsx",
  ];
  for (const f of files) {
    const s = read(f);
    const h1s = s.match(/<h1 className="[^"]*"/g) ?? [];
    assert.ok(h1s.length > 0, f);
    for (const h of h1s) {
      assert.match(h, /\bt-title\b/, `${f}: ${h}`);
      assert.doesNotMatch(h, /text-2xl|text-\[\d+px\]|\bt-section\b|\bt-display\b|md:text-/, `${f}: ${h}`);
    }
  }
});

test("C4 헤더 '노트 쓰기' — 한 줄 고정 · 줄지 않음", () => {
  const h = read("app/components/Header.tsx");
  /* [1108] md 좌우 패딩 12px · lg 16px(대분류 7칸 가로 예산) — 한 줄 고정(whitespace-nowrap · shrink-0)은 그대로 */
  assert.match(h, /className="btn-outline btn-cta press hidden shrink-0 whitespace-nowrap px-3 py-\[9px\] t-body[^"]*lg:px-4"/);
});

test("C5 푸터 — 묶음 4개 · 링크·목적지 그대로 · 사업자 고지·수익 보장 문구는 보인다", () => {
  const f = read("app/components/Footer.tsx");
  assert.match(f, /const LINK_GROUPS = \[/);
  for (const g of ['{ id: "service", title: "서비스" }', '{ id: "data", title: "데이터" }', '{ id: "help", title: "회사 · 고객" }', '{ id: "policy", title: "약관 · 정책" }']) {
    assert.ok(f.includes(g), g);
  }
  /* 링크 22개([1108] 24 → 18 — 여섯은 상단 메뉴 하위로 · [1110] 실거래 대분류를 빼며 넷(구간 · 동별 · 리포트 · 온도)이 데이터 묶음으로 복귀) */
  const links = f.match(/\{ label: "[^"]+", href: "[^"]+", bold: (true|false), group: "(service|data|help|policy)" \}/g) ?? [];
  /* [1202] 22 → 17 — 결정 카드 · 살까 빌릴까 · 중개사·임대인 · 공개 API · 방법론은 다른 화면이 잇는다(tests/unit/ia-1108 ②) */
  assert.equal(links.length, 17);
  for (const href of ["/legal/terms", "/legal/privacy", "/subscription", "/subscription/payment-methods", "/support", "/imjang"]) {
    assert.ok(f.includes(`href: "${href}"`), href);
  }
  /* 개인정보처리방침은 여전히 굵게 */
  assert.match(f, /label: "개인정보처리방침", href: "\/legal\/privacy", bold: true/);
  /* PC 4열 · 폰 2열 · 세로 피치(폰 gap-y-5) · 쿠키 설정은 약관 묶음 끝 */
  /* [1204] 폰은 묶음마다 제목 + 옆으로 흐르는 링크(컴팩트) · PC 4열 세로 목록 그대로 */
  /* [1248] owner-approved — 폰은 두 줄 + 더보기(접힌 동안 flex 흐름 · data-more 면 예전 grid). PC 4열 그대로 */
  assert.match(f, /className="group\/ft grid grid-cols-1 gap-y-3 pb-4 pt-1 max-md:flex max-md:flex-wrap[^"]*max-md:data-\[more\]:grid[^"]*md:grid-cols-4 md:gap-x-6 md:pb-0 md:pt-0"/ /* [1209] 폰 60% · [1210] PC 브랜드 + 4묶음 한 줄 */);
  /* [1248] owner-approved — 폰 접힘은 묶음 칸을 풀고(contents) 펼침(data-more)이면 예전 flex 묶음 */
  assert.match(f, /flex min-w-0 flex-wrap items-baseline gap-x-3\.5 gap-y-2 max-md:contents max-md:gap-x-2\.5 max-md:gap-y-0\.5 max-md:group-data-\[more\]\/ft:flex md:flex-col md:items-start md:gap-y-1\.5/); /* [1209] 폰 60% · [1210] PC 묶음 안 간격 10 → 6 */
  assert.match(f, /g\.id === "policy" && <CookieSettingsLink \/>/);
  /* 사업자 고지 · 수익 보장 미기재 문구 · 출처 접기는 그대로 */
  for (const t of ["상호: {biz.legalName}", "사업자등록번호:", "통신판매업 신고번호", "대표전화: ", "{NO_PROFIT_GUARANTEE_TEXT}"]) assert.ok(f.includes(t), t);
  /* [1213] 설명은 푸터로 — 푸터 자신의 출처 접기는 제자리(inline) · 화면별 기준 · 출처는 "이 화면의 기준 · 출처" 칸(#page-notes-body)으로 모인다 */
  assert.match(f, /<Fineprint inline className="pe-\[68px\] md:pe-0" label="출처 · 운영 주체">/);
  assert.match(f, /<div id="page-notes-body"/);
  /* 탭바 여유(pb-[76px])는 그대로 */
  /* [1209] 폰 60% · [1210] PC 여백 40 → 24 · [1252 · 4] 좌우 여백은 안쪽 판(본문과 같은 px-3.5 / md:px-5)으로 옮겼다 */
  assert.match(f, /bg-surface pb-\[76px\] pt-4 max-md:pt-3 md:pb-6 md:pt-6/);
  assert.match(f, /max-w-\[1240px\] flex-col gap-2 px-3\.5 t-sub text-text-3 md:px-5/);
});

test("C6 넘침 — /creators 단계 설명은 접히고 · /auctions 날짜는 칸 안에서 접힌다", () => {
  const c = read("app/creators/page.tsx");
  /* [1174] 단계 카드 → 한 줄(StepStrip · 칩 단위로 줄바꿈 · 글자 잘림 없음) */
  assert.match(c, /<StepStrip className="mb-8" label="등록 단계" steps=\{STEPS\} note=\{STEPS_NOTE\} \/>/);
  const a = read("app/auctions/AuctionsClient.tsx");
  /* [1190] 숫자 칸 → 한 줄 문장 — 날짜는 그 줄 안에서 접힌다 */
  /* [1215 · 28] 한 줄 문장 → 숫자 낱말 줄(칸마다 span · 줄바꿈은 칸 단위 · 창 트리거가 같은 줄 끝) */
  assert.match(a, /<div className="flex min-w-0 flex-wrap items-center gap-x-1\.5 t-sub text-text-2">/);
});
