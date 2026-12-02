/* [1242] 소유자 "지도도 더 개선해줘"(구역 위치도 참고) — 진행단계 색 기본 · 범례 단계순 · 구역 면 짙게 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REDEV_COLOR_MODES, redevLegend } from "../../lib/redevelopment/map-layer";

test("[1242] 색 기준 첫 칸 = 진행단계 · 지도 기본값도 진행단계", () => {
  assert.equal(REDEV_COLOR_MODES[0].key, "stage");
  const m = readFileSync("app/map/map-client.tsx", "utf8");
  assert.match(m, /useState<RedevColorMode>\("stage"\)/);
});

test("[1242] 범례 — 한 칸씩 · 진행단계는 구역지정 → 준공 순서", () => {
  const items = [
    { typeKey: "redev", stageKey: "moving" },
    { typeKey: "garo", stageKey: "union" },
    { typeKey: "redev", stageKey: "designated" },
    { typeKey: "redev", stageKey: "union" },
  ] as never[];
  assert.deepEqual(redevLegend(items, "stage").map((e) => e.label), ["구역지정", "조합설립", "이주·철거·착공"]);
  assert.equal(redevLegend(items, "type").length, 2);
});

test("[1242] 구역 면 — 면 0.32 · 테두리 2.5(이력 점선은 그대로)", () => {
  const n = readFileSync("components/map/NaverMap.tsx", "utf8");
  assert.match(n, /strokeOpacity: 1, strokeWeight: 2\.5, fillColor: p\.color, fillOpacity: 0\.32/);
  assert.match(n, /strokeStyle: "shortdash", fillColor: p\.color, fillOpacity: 0\.04/);
});
