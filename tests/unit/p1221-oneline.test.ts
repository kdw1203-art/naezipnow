/* [1221] 소유자 2026-11-30 "이런건 한줄로" · "이런문구는 생략" 후속 — 같은 꼴을 다른 화면에서도 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const code = (p: string) => readFileSync(p, "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

test("인근 단지 줄 — 이름 · 연식 · 거래가 한 줄(세로 쌓기 없음) · 아래 출처 꼬리 줄 없음", () => {
  const s = code("app/complex/[id]/ComplexNearby.tsx");
  assert.match(s, /className="press flex min-h-10 min-w-0 flex-1 items-center no-underline"/);
  assert.doesNotMatch(s, /flex-1 flex-col justify-center/);
  assert.doesNotMatch(s, /국토교통부 신고 건수/);
});

test("홈 노트 쓰기 검색 결과 — 단지명 · 지역 한 줄", () => {
  const s = code("app/components/home/NoteStartSearch.tsx");
  assert.doesNotMatch(s, /<span className="flex min-w-0 flex-col">\s*<span className="truncate t-body font-bold text-ink">\{c\.name\}/);
  assert.match(s, /<span className="min-w-0 truncate">\s*<span className="t-body font-bold text-ink">\{c\.name\}<\/span>/);
});

test("출처 · 기준 꼬리표 생략 — 지도 목록 머리 · 면적대 · 지역 · 정비구역 · 동 화면", () => {
  assert.doesNotMatch(code("app/map/map-client.tsx"), /국토부 실거래 평균/);
  assert.doesNotMatch(code("app/complex/[id]/ComplexAreaBands.tsx"), /구간 · 국토부/);
  assert.doesNotMatch(code("app/town/[region]/page.tsx"), /` : ""\} · 한국부동산원/);
  assert.doesNotMatch(code("app/redevelopment/seoul/page.tsx"), /국토교통부 공표<\/span>/);
  assert.doesNotMatch(code("app/redevelopment/seoul/[gu]/page.tsx"), /프로젝트 코드 기준/);
  assert.doesNotMatch(code("app/tx/[region]/page.tsx"), /법정동 기준 · 최근 6개월/);
  assert.doesNotMatch(code("app/dong/[region]/[dong]/page.tsx"), /전용면적 기준 ·/);
  assert.doesNotMatch(code("app/region/[id]/page.tsx"), /국토부 신고 \{txBandRegion/);
});
