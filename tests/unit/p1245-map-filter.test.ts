/* [1245] 소유자 "필터 정리정돈 해주고 참조문구는 빼줘" — 지도 필터 정비사업 칸 한 줄씩 · 기준 · 출처 줄 없음 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const m = readFileSync("app/map/map-client.tsx", "utf8");

test("[1245] 필터 묶음 — 이름 한 줄 + 칩은 가로로 넘기는 한 줄(좁은 폰 패널에서 칩이 한 줄에 하나씩 쌓이지 않게)", () => {
  for (const [aria, label] of [["사업종류", "사업종류"], ["진행단계", "진행단계"], ["이름표", "이름표"], ["구역 경계", "경계"], ["마커 색", "색"], ["바탕 지도", "바탕 지도"], ["구 표시", "구 표시"]]) {
    const re = new RegExp(`<div className="flex flex-col gap-1" role="group" aria-label="${aria}">\\s*<span className="t-caption font-bold text-text-2">${label}</span>\\s*<div className="scroll-x-hidden-bar -mx-1 flex gap-1\\.5 overflow-x-auto px-1 pb-0\\.5 \\[&>\\*\\]:shrink-0">`);
    assert.match(m, re, aria);
  }
  assert.doesNotMatch(m, /basis-full t-caption font-bold text-text-2/);
});

test("[1245] 참조 문구 없음 — 경계 출처 · 지정 이력 · 실거래가 기준 · 정비사업 기준", () => {
  for (const s of ["ZONE_SHAPES_CREDIT", "NEWTOWN_SHAPES_NOTE", "ZONE_HISTORY_LABEL", "공개 자료 참고값", "매물 호가 아님", "구 단위로 확대하면 표시"]) assert.ok(!m.includes(s), s);
});
