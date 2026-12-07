/* [1253 · E] 묶음 E/F — 실사용 정리(44) · 계측 정리(45) · 1250(속도·신선도·좌표·OG) · 1251(DB 권한·질의).
 *  DB 쪽(마이그레이션)은 check:migration-grants · ledger · source-views 가 잠그고, 이 파일은 앱 소스의 동작과 자리를 잠근다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBannerRowCache } from "../../lib/admin/banner-cache";

const read = (p: string) => readFileSync(p, "utf8");

test("[1250 · 2] 배너 메모리 캐시 — 5분 재사용 · 동시 미스 1회 · 실패는 1분 쉬고 직전 정상본", async () => {
  let t = 0;
  let calls = 0;
  let fail = false;
  const cache = createBannerRowCache({ ttlMs: 300_000, failBackoffMs: 60_000, staleMaxMs: 3_600_000, now: () => t });
  const fetcher = async () => {
    calls += 1;
    if (fail) throw new Error("db down");
    return [{ id: `b${calls}` }];
  };
  const [a, b] = await Promise.all([cache.get("home", fetcher), cache.get("home", fetcher)]);
  assert.equal(calls, 1, "동시에 놓쳐도 한 번만 읽는다");
  assert.deepEqual(a, b);
  t = 299_999;
  await cache.get("home", fetcher);
  assert.equal(calls, 1, "5분 안은 다시 읽지 않는다");
  t = 300_000;
  fail = true;
  assert.deepEqual(await cache.get("home", fetcher), [{ id: "b1" }], "실패하면 직전 정상본");
  assert.equal(calls, 2);
  t = 330_000;
  await cache.get("home", fetcher);
  assert.equal(calls, 2, "실패 뒤 1분은 다시 묻지 않는다");
  assert.equal(await cache.get("other", fetcher), null, "정상본 없는 키의 실패는 null(빈 목록으로 캐시하지 않는다)");
  t = 361_000;
  fail = false;
  assert.deepEqual(await cache.get("home", fetcher), [{ id: "b4" }]);
  cache.clear();
  await cache.get("home", fetcher);
  assert.equal(calls, 5, "clear 뒤 바로 다시 읽는다");
});

test("[1250 · 2] 배너 — unstable_cache 를 쓰지 않는다(7일 ISR 화면 수명) · 어드민 변경 뒤 비운다", () => {
  const src = read("lib/admin/banners.ts");
  assert.ok(!/unstable_cache\(/.test(src), "AdSlot 이 7일 ISR 화면에서 그려진다 — revalidate 300 이 화면 수명을 끌어내린다");
  assert.match(src, /export const listBanners = cache\(listBannersUncached\)/);
  assert.match(src, /bannerRows\.get\(placement \?\? "\*", \(\) => fetchActiveBannerRows\(placement\)\)/);
  const route = read("app/api/admin/banners/route.ts");
  assert.equal(route.match(/invalidateBannerCache\(\);/g)?.length, 3, "POST · PATCH · DELETE 성공 뒤");
});
