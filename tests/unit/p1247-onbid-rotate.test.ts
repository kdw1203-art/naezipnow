/* [1247] 온비드 쪽 돌려 받기 — 시도당 하루 상한에 걸려도 며칠이면 전체 쪽을 한 바퀴 돈다 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onbidPagePlan } from "../../lib/onbid/page-plan";

test("[1247] 상한보다 적으면 1쪽부터 끝까지", () => {
  assert.deepEqual(onbidPagePlan(549, 10, 7), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(onbidPagePlan(0, 10, 0), [1]);
});

test("[1247] 상한보다 많으면 1쪽 + 창이 옮겨 가며 전체를 덮는다", () => {
  const total = 6215; // 경기도 63쪽
  const seen = new Set<number>();
  for (let w = 0; w < 7; w += 1) {
    const plan = onbidPagePlan(total, 10, w);
    assert.equal(plan.length, 10);
    assert.equal(plan[0], 1);
    assert.equal(new Set(plan).size, 10);
    for (const p of plan) {
      assert.ok(p >= 1 && p <= 63);
      seen.add(p);
    }
  }
  assert.equal(seen.size, 63);
});

test("[1247] 크론이 창 번호를 넘기고 etl 이 수도권 회차를 더 돈다", () => {
  const route = readFileSync("app/api/cron/onbid-sync/route.ts", "utf8");
  assert.match(route, /syncOnbidSeoul\(\{ sido: s, maxPages, window \}\)/);
  const etl = readFileSync(".github/workflows/etl.yml", "utf8");
  assert.match(etl, /onbid-sync\?\$\{q\}/);
  assert.match(etl, /round=2/);
});

test("[1247] 공매 폰 목록 — 물건명 앞 시도 전체 이름을 줄여 동 · 번지가 보이게", () => {
  const src = readFileSync("app/auctions/AuctionsClient.tsx", "utf8");
  assert.match(src, /\{shortAuctionName\(c\.name\)\}/);
  assert.match(src, /\["대구광역시", "대구"\]/);
});

test("[1247] 요금제 — 폰 기능 비교표는 접어 둔다(카드 기능 목록과 중복)", () => {
  const src = readFileSync("app/subscription/page.tsx", "utf8");
  assert.match(src, /<details className="faq-compact md:hidden">/);
  assert.match(src, /<span>기능 비교표<\/span>/);
});
