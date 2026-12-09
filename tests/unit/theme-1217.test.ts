/* [1217 · 테마 통일 · 머리 · 메뉴칸] 소유자 2026-11-29~30 "홈에서부터 내정보까지 화면 테마가 맞도록"(흰 바탕 통일) ·
   "헤더의 여분공간 · 메뉴칸 개선"(캡처: 설치 앱에서 머리줄이 상태바 띠에 붙음 · 홈 첫 화면 머리 가운데 빈칸). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1217] 머리줄 — 세이프에어리어 아래 8px 더 · 홈에서도 검색칸을 감추지 않는다", () => {
  const h = strip(read("app/components/Header.tsx"));
  /* [1223] 소유자 캡처 "위쪽 공간이 비어 보인다" — 세이프에어리어 아래 8 → 4px · 탭 14 → 10px(바깥 띠는 바탕색) */
  /* [1229 · 상태바] 설치 앱(iOS 26) 알약 윗변이 시스템 흐림에 들어 흐렸다 — 4 → 14px(탭은 10px 그대로) */
  assert.match(h, /paddingTop: "max\(10px, calc\(env\(safe-area-inset-top, 0px\) \+ 14px\)\)"/);
  assert.doesNotMatch(h, /hideHeaderSearch|pastHero/);
  assert.match(h, /<div className="hidden lg:block">\s*<HeaderSearch \/>/);
});

test("[1217] 메뉴칸 — 대분류는 작은 머리(›) · 하위 링크와 계정 줄은 높이 44 타일", () => {
  const m = strip(read("app/components/MobileMenu.tsx"));
  assert.match(m, /flex min-h-11 items-center truncate rounded-xl bg-bg px-3 t-body font-semibold text-text-1/);
  assert.match(m, /<span aria-hidden="true" className="t-sub text-text-3">›<\/span>/);
  assert.match(m, /"flex min-h-11 items-center gap-2\.5 rounded-xl bg-bg px-3 t-body font-semibold text-text-1/);
});

test("[1217] 테마 — 홈은 흰 카드 · 비회원 마이 제목 · 지도 머리줄은 사이트 머리줄 부품", () => {
  assert.doesNotMatch(read("app/page.tsx"), /bg-brand-navy/);
  assert.match(strip(read("app/my/(index)/page.tsx")), /<ShellTitle as="h2">마이<\/ShellTitle>/);
  const map = read("app/map/map-client.tsx");
  assert.match(map, /import \{ HeaderAuth \} from "\.\.\/components\/HeaderAuth";/);
  assert.match(map, /h-12 w-\[calc\(100%-28px\)\] max-w-\[1180px\] -translate-x-1\/2 items-center gap-2 rounded-2xl/);
});

test("[1217] 노트 목록 — 폰에서도 [전체 · 분석]은 제목 줄 · 검색 · 정렬은 한 줄(첫 노트 위 네 줄 → 두 줄)", () => {
  const f = strip(read("app/notes/notes-feed-client.tsx"));
  assert.match(f, /className="px-1"\s*inlineActions/);
  assert.match(f, /field-focus relative flex h-10 min-w-\[120px\] flex-1 items-center rounded-full/);
  assert.doesNotMatch(f, /basis-full items-center rounded-full border border-line bg-surface/);
});

test("[1217] 메뉴가 안 닫혀 — ✕ · 딤으로 닫은 직후 click 은 삼키고(아래 ☰ · 링크로 안 떨어짐) · 닫은 뒤 400ms 는 다시 안 열림", () => {
  const m = strip(read("app/components/MobileMenu.tsx"));
  assert.match(m, /if \(Date\.now\(\) - closedAtRef\.current < 400\) return;/);
  assert.match(m, /document\.addEventListener\("click", swallow, \{ capture: true, once: true \}\);/);
  assert.match(m, /if \(e\?\.type === "pointerdown"\) swallowNextClick\(\);/);
  assert.match(m, /onPointerDown=\{closeMenu\}\s*onClick=\{closeMenu\}/);
  assert.match(m, /style=\{\{ minHeight: "100lvh" \}\}/);
});

test("[1217 · 개선 10가지] 단지 빈 칸 · 겹친 단추 · 비회원 벨 · 노트 쓰기 문구 · 지도 면적 · 설치 줄 · 노트 상세 요약 · 칩", () => {
  assert.match(read("app/complex/[id]/JeonseGapCards.tsx"), /if \(!jeonse && gap == null\) return null;/);
  assert.match(read("app/complex/[id]/ComplexRelatedNews.tsx"), /if \(news\.length === 0\) return null;/);
  assert.match(read("app/complex/[id]/ComplexRecordsSection.tsx"), /text-center t-sub font-bold max-md:hidden">\s*이 단지 임장노트 쓰기/);
  const layout = read("app/layout.tsx");
  assert.match(layout, /<script dangerouslySetInnerHTML=\{\{ __html: AUTHED_SCRIPT \}\} \/>/);
  assert.match(read("app/components/NotificationBell.tsx"), /"nz-authed-only press relative -my-\[2px\] flex h-10 w-10/);
  assert.match(read("app/globals.css"), /html:not\(\[data-authed="1"\]\) \.nz-authed-only \{\s*display: none;/);
  assert.match(read("app/notes/new/NoteForm.tsx"), /"30초 노트 · 단지 · 별점 · 한 줄"/);
  assert.match(read("app/notes/new/AiDraftPanel.tsx"), /공개 데이터 참고용 · 투자 판단은 본인 책임/);
  assert.doesNotMatch(read("app/map/page.tsx"), /size: "면적 통합"/);
  /* [1255 · F] 홈 화면에 추가 띠(× 닫기 30일)는 첫 칸 제목 자리의 작은 단추로 옮겼다 — 띠가 없으니 닫기도 없다 */
  const inst = read("app/components/home/HomeInstall.tsx");
  assert.doesNotMatch(inst, /nz_home_install_dismissed_at/);
  assert.match(inst, /홈에 추가/);
  const note = strip(read("app/notes/[id]/(index)/page.tsx"));
  assert.doesNotMatch(note, /방문 기록 기준 항목 평점/);
  assert.match(note, /const chips = \[n\.region\]\.filter\(Boolean\);/);
});
