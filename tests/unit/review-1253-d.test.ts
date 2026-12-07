/* [1253 · D] 디자인 · 사용자 편의 묶음(31~43) — 푸터 자리 높이 · 첫 화면 밀림 · 더 보기 · 날짜 한 꼴 · 공매 두 줄 · 글자 잘림 ·
   축 라벨 겹침 · 히트맵 대비 · 터치 영역 · 폰 viewport · 요금제 안내 하나 · 로그인 기본값 · 보이는 글 = 낭독 이름. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fitTicks, layoutOverlay, tickWidth, TICK_GAP } from "../../app/analysis/timing/overlay-geometry.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

/* 13달(25.12 ~ 26.12) 거래량 — 폰에서 축 라벨이 겹치던 꼴 */
const months13 = ["202512", "202601", "202602", "202603", "202604", "202605", "202606", "202607", "202608", "202609", "202610", "202611", "202612"];
const volume13 = months13.map((month, i) => ({ month, count: 100 + i * 7 }));
const box = (width: number) => ({ width, height: 200, padL: 8, padR: 8, padT: 10, padB: 22 });
const noClash = (ticks: { x: number; label: string }[]) => {
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1];
    const b = ticks[i];
    assert.ok(b.x - a.x >= (tickWidth(a.label) + tickWidth(b.label)) / 2 + TICK_GAP, `${a.label} · ${b.label} 겹침`);
  }
};

test("37 · 축 라벨 — 폰 폭(350)에서 이웃 라벨이 겹치지 않고 해가 바뀌는 '26.01' 은 남는다", () => {
  const l = layoutOverlay({ index: [], weekly: false, volume: volume13, box: box(350) });
  assert.ok(l);
  noClash(l.ticks);
  assert.ok(l.ticks.some((t) => t.label === "26.01"), "해 라벨");
  assert.ok(!l.ticks.some((t) => t.label === "25.12"), "첫 칸 해 라벨은 비킨다");
  assert.ok(l.ticks.length >= 9, `라벨이 너무 많이 빠졌다(${l.ticks.length})`);
});

test("37 · 축 라벨 — 넓은 화면(900)에서는 하나도 빠지지 않는다(첫 칸 '25.12' 그대로)", () => {
  const l = layoutOverlay({ index: [], weekly: false, volume: volume13, box: box(900) });
  assert.ok(l);
  assert.equal(l.ticks.length, 13);
  assert.equal(l.ticks[0].label, "25.12");
  assert.equal(l.ticks[1].label, "26.01");
  assert.equal(l.ticks[2].label, "02");
  noClash(l.ticks);
});

test("37 · fitTicks — 첫 칸 해 라벨은 'mm' 으로 줄여 보고 맞으면 남긴다 · 달 라벨은 앞과 겹치면 비킨다", () => {
  /* 간격 30 — "25.12"+"26.01" 은 겹치고, "12"+"26.01" 은 7+15.5+5=27.5 ≤ 30 이라 맞는다 */
  const t = fitTicks([
    { x: 20, label: "25.12", ym: "202512" },
    { x: 50, label: "26.01", ym: "202601" },
    { x: 80, label: "02", ym: "202602" },
    { x: 110, label: "03", ym: "202603" },
  ]);
  assert.deepEqual(t.map((x) => x.label), ["12", "26.01", "02", "03"]);
  /* 간격 20 — 달 라벨끼리(7+7+5=19)는 맞고, 해 라벨 옆 달 라벨은 비킨다 */
  const u = fitTicks([
    { x: 20, label: "02", ym: "202602" },
    { x: 40, label: "03", ym: "202603" },
    { x: 60, label: "04", ym: "202604" },
  ]);
  assert.equal(u.length, 3);
});

test("37 · 16칸 넘게 걸러 1월이 빠지면 해가 바뀐 첫 라벨에 'yy.' 를 붙인다", () => {
  const months = Array.from({ length: 18 }, (_, i) => {
    const m = ((6 + i) % 12) + 1; // 25.07 부터
    const y = 2025 + Math.floor((6 + i) / 12);
    return `${y}${String(m).padStart(2, "0")}`;
  });
  const l = layoutOverlay({ index: [], weekly: false, volume: months.map((month) => ({ month, count: 10 })), box: box(1200) });
  assert.ok(l);
  /* 25.07 · 09 · 11 · 26.01 · 03 … — 짝수 칸만 남아도 1월(인덱스 6)이 남는 배열이라, 홀수 시작 배열로 한 번 더 */
  assert.ok(l.ticks.some((t) => t.label.startsWith("26.")));
  const odd = months.slice(1).concat("202701");
  const m = layoutOverlay({ index: [], weekly: false, volume: odd.map((month) => ({ month, count: 10 })), box: box(1200) });
  assert.ok(m);
  const years = m.ticks.filter((t) => t.label.includes("."));
  assert.ok(years.length >= 2, `해 라벨 ${years.map((t) => t.label).join(",")}`);
  assert.ok(years.some((t) => t.label.startsWith("26.")), "1월이 걸러져도 26 년 라벨이 있다");
});
