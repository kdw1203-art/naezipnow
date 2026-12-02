/* [1238] 소유자 "위아래 빈공간이 없도록 검색, 목록보기 등을 위아래로 붙여줘" — /map 폰 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const m = readFileSync("app/map/map-client.tsx", "utf8");

test("[1238] 폰 검색 칸은 머리줄(16+48) 바로 밑 70 · 칩 120 · 목록 뷰 122", () => {
  assert.equal((m.match(/top: "calc\(env\(safe-area-inset-top, 0px\) \+ 70px\)"/g) ?? []).length, 2);
  assert.ok(!m.includes('top: "calc(env(safe-area-inset-top, 0px) + 82px)"'));
  assert.ok(m.includes('top: "calc(env(safe-area-inset-top, 0px) + 122px)"'));
});

test("[1238] 목록 보기 · 내 위치는 탭바 위(max(6px, 안전 영역) + 62) — 96 · 78 빈칸 없음", () => {
  assert.ok(m.includes('style={{ bottom: "calc(max(6px, env(safe-area-inset-bottom, 0px)) + 62px)" }}'));
  assert.ok(m.includes("max-md:bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+62px)] md:bottom-[calc(env(safe-area-inset-bottom,0px)+78px)]"));
  assert.ok(m.includes("max-md:bottom-[calc(max(6px,env(safe-area-inset-bottom,0px))+118px)] md:bottom-[calc(env(safe-area-inset-bottom,0px)+134px)]"));
  assert.ok(!m.includes('"calc(env(safe-area-inset-bottom, 0px) + 96px)" }}\n        >\n          {/* [1012'));
});
