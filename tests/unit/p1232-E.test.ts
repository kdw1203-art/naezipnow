/* [1232 · E] 오늘의 실거래 · 지도 · 분석 · 청약 — 손끝 40px · 출처 캡션 · 중복 · 잉크 테마 · PC 정리 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

test("[1232 · E1] 오늘의 실거래 — 지역 칩 · 구 칩 40px · 고른 칩 테두리 안쪽(가로 스크롤에 잘리지 않게)", () => {
  const s = strip(read("app/today/TodayTabs.tsx"));
  assert.match(s, /`inline-flex min-h-10 items-center rounded-full px-3\.5 t-sub font-bold/);
  assert.match(s, /inline-flex min-h-10 shrink-0 items-center rounded-lg px-2\.5 t-caption font-bold/);
  assert.match(s, /ring-1 ring-inset ring-ink/);
  assert.doesNotMatch(s, /py-1 t-caption|px-3\.5 py-1\.5 t-sub/);
  assert.match(s, /aria-label="서울 구" className="scroll-x-hidden-bar/);
});

test("[1232 · E2] AI 분석 허브 — 계열 배지는 헛 앵커가 아니다 · 바로가기 칩 40px · 아래 링크 줄 40px", () => {
  const page = strip(read("app/analysis/page.tsx"));
  assert.doesNotMatch(page, /href=\{`#tier-\$\{id\}`\}/);
  const hero = strip(read("app/analysis/hub-hero.tsx"));
  assert.match(hero, /chip t-sub inline-flex min-h-10 shrink-0 items-center px-3\.5/);
  assert.match(hero, /flex w-full flex-col items-start gap-2 md:w-auto md:items-end/);
  const entry = strip(read("app/analysis/region-sise-entry.tsx"));
  assert.match(entry, /href="\/analysis\/timing" className="inline-flex min-h-10 items-center font-bold text-primary no-underline"/);
  assert.match(entry, /<summary className="inline-flex min-h-10 cursor-pointer/);
});

test("[1232 · E3·E4] 지역 시세 분석 — 머리 출처 줄 · 카드 출처 꼬리표 없음 · 링크 40px · 실패 문구 띄어쓰기", () => {
  const s = strip(read("app/analysis/timing/TimingClient.tsx"));
  assert.doesNotMatch(s, /sourceLine|규칙 기반 판정|규칙 계산 · 공공데이터/);
  assert.doesNotMatch(s, /font-bold text-text-3">국토교통부 실거래<\/span>/);
  assert.match(s, /<PageHead\s+icon="trending-up"\s+title="지역 시세 분석"\s+actions=/);
  assert.equal((s.match(/inline-flex min-h-10 items-center t-sub font-bold text-primary no-underline/g) ?? []).length, 2, "계산 공식 · 주간 기록 40px");
  assert.match(s, /\{selected\.label\} 불러오기 실패/);
  assert.doesNotMatch(s, /\{selected\.label\}분석/);
});

test("[1232 · E5] 추천 기능 카드 — 알림 줄 · 그림은 알림 단추(lg+)와 같이 · 행은 잉크", () => {
  const s = strip(read("app/analysis/timing/region-verdict.tsx"));
  assert.match(s, /<p className="m-0 t-sub text-text-2 max-lg:hidden">/);
  assert.match(s, /\{extra \? <div className="max-lg:hidden">\{extra\}<\/div> : null\}/);
  assert.match(s, /justify-between gap-2 t-sub font-bold text-ink no-underline/);
  assert.doesNotMatch(s, /font-bold text-primary no-underline/);
});

test("[1232 · E6] 후보 단지 비교 — 출처 부제 없음 · '최대 5곳'은 검색칸 이름 하나", () => {
  const s = strip(read("app/analysis/compare/page.tsx"));
  assert.match(s, /<PageHead icon="scale" title="후보 단지 비교" \/>/);
  assert.match(s, />담은 단지 없음<\/p>/);
  assert.match(strip(read("app/analysis/compare/ComparePicker.tsx")), /label=\{`단지 검색 · 최대 \$\{COMPARE_TRAY_MAX\}곳`\}/);
});

test("[1232 · E7] AI 도구 — 검색칸 · 지도 단추를 글로 되읽는 줄은 그리지 않는다(도구 고유 단추 줄은 남김)", () => {
  const s = strip(read("app/analysis/ai/[tool]/page.tsx"));
  assert.match(s, /emptyLine=\{EMPTY_LINE\[tid\] && EMPTY_LINE\[tid\] !== PICK_WAYS \? EMPTY_LINE\[tid\] : null\}/);
  assert.match(s, /"ai-compare": `2~3곳 담기 · \$\{PICK_WAYS\}`/);
});

test("[1232 · E8·E9] 청약 — 파란 알약 · 파란 더보기 없음 · PC 타일 세 칸 → 사실 한 줄", () => {
  const page = strip(read("app/apply/(index)/page.tsx"));
  assert.doesNotMatch(page, /rounded-full px-3\.5 py-2 t-sub font-bold text-primary/);
  const c = strip(read("app/apply/ApplySearchClient.tsx"));
  assert.match(c, /text-center t-body font-bold text-ink disabled:opacity-60/);
  assert.doesNotMatch(c, /function Tile|<Tile|지금 화면에 표시 중|"청약홈 공공데이터"/);
  assert.match(c, /\{showTiles && \(\s*<p className="rise-in-2 px-1 t-sub text-text-2">/);
  assert.doesNotMatch(c, /t-sub text-text-2 md:hidden/);
});

test("[1232 · E10] 지도 — 인기 단지 목록 파랑 걷음 · 필터 패널 닫기 단추 40px", () => {
  const s = strip(read("app/map/map-client.tsx"));
  assert.match(s, /i < 3 \? "font-bold text-ink" : "text-text-3"/);
  assert.match(s, /<span className="t-num font-bold text-ink">· 평균 \{priceLabel\}<\/span>/);
  assert.match(s, /<span className="rank-track text-text-3" aria-hidden="true">/);
  assert.match(s, /className="btn-primary inline-flex min-h-10 items-center rounded-lg px-4 t-sub md:min-h-8"/);
});
