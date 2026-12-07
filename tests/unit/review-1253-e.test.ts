/* [1253 · E] 묶음 E/F — 실사용 정리(44) · 계측 정리(45) · 1250(속도·신선도·좌표·OG) · 1251(DB 권한·질의).
 *  DB 쪽(마이그레이션)은 check:migration-grants · ledger · source-views 가 잠그고, 이 파일은 앱 소스의 동작과 자리를 잠근다. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBannerRowCache } from "../../lib/admin/banner-cache";
import { cleanLotAddress, supplyLotQueries, SUPPLY_GEOCODE_RULES_SINCE, GEOCODE_RULES_SINCE } from "../../lib/map/geocode-query";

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

test("[1250 · 8] 실거래 신선도 — 적재 시각 부분 색인의 조건으로 읽는다(조건 없는 정렬 = 표 전체 → 시간 제한 → 빈칸)", () => {
  const src = read("lib/admin/source-freshness.ts");
  const molit = src.slice(src.indexOf('key: "molit_tx"'), src.indexOf('key: "town_news"'));
  assert.match(molit, /\{ column: "transaction_type", value: "trade" \}/);
  assert.match(molit, /\{ column: "property_type", value: "apartment" \}/);
  assert.match(molit, /\{ column: "is_cancelled", value: false \}/);
  /* 같은 조건의 부분 색인이 있다(20261122010000) */
  assert.match(read("supabase/migrations/20261122010000_mt_trade_created_idx.sql"), /where transaction_type = 'trade' and property_type = 'apartment' and is_cancelled = false/);
  const df = read("lib/admin/data-freshness.ts");
  const tx = df.slice(df.indexOf('key: "transactions"'), df.indexOf('key: "apt-master"'));
  assert.match(tx, /writeCol: "created_at",\s*insertCol: "created_at",/, "색인 없는 updated_at 을 따로 읽지 않는다");
  assert.match(tx, /asOfRecentRows: 200/);
  assert.match(tx, /\{ column: "is_cancelled", value: false \}/);
  assert.match(df, /const res = await scoped\(col\)\.not\(col, "is", null\)\.order\(col, \{ ascending: false \}\)\.limit\(1\);/);
  assert.match(df, /\? recentAsOf\(spec\.insertCol, spec\.asOfCol, spec\.asOfRecentRows\)/);
});

test("[1250 · 9] 입주 예정 단지 지번 후보 — 운영 못 찾음 주소(2026-12-07)로", () => {
  assert.deepEqual(supplyLotQueries("경기도 김포시 풍무역세권도시개발사업 B1BL(김포시 사우동 167-1번지)"), ["경기도 김포시 사우동 167-1", "경기도 김포시 사우동 167"]);
  assert.deepEqual(supplyLotQueries("경기도 김포시 풍무역세권도시개발사업 B2BL(사우동 173-1번지 일원)"), ["경기도 김포시 사우동 173-1", "경기도 김포시 사우동 173"]);
  assert.deepEqual(supplyLotQueries("경기도 안양시 동안구 비산3동 354-10번지").slice(0, 2), ["경기도 안양시 동안구 비산3동 354-10", "경기도 안양시 동안구 비산동 354-10"]);
  assert.deepEqual(supplyLotQueries("울산광역시 남구 무거동 822-1번지 일원"), ["울산광역시 남구 무거동 822-1", "울산광역시 남구 무거동 822"]);
  assert.deepEqual(supplyLotQueries("충청북도 청주시 흥덕구 문암동 산28-3번지 일원(청주테크노폴리스 S3블록)"), ["충청북도 청주시 흥덕구 문암동 산28-3"], "산 지번은 본번으로 넓히지 않는다");
  assert.deepEqual(supplyLotQueries("경기도 화성시 반월동40-41번지 일원")[0], "경기도 화성시 반월동 40-41");
  assert.deepEqual(supplyLotQueries("서울특별시 영등포구 영등포동5가 32-8번지 일원")[0], "서울특별시 영등포구 영등포동5가 32-8", "숫자 뒤 '가'는 동 이름");
  assert.equal(cleanLotAddress("경기도 화성시 반월동 40~45번지"), "경기도 화성시 반월동 40");
  /* 블록만 있는 공고는 여전히 묻지 않는다 — 동 한가운데로 지어내지 않는다 */
  for (const a of ["인천광역시 서구 검단신도시 AA28BL(마전동)", "경기도 고양시 덕양구 원흥동, 동산동, 용두동 외 6개동 일원", "경기도 평택시 고덕국제화계획지구 Abc-14블록", ""]) {
    assert.deepEqual(supplyLotQueries(a), [], a);
  }
  assert.ok(supplyLotQueries("부산광역시 강서구 대저2동 1234-5").length <= 4, "단지당 호출 상한 4");
  assert.ok(Date.parse(SUPPLY_GEOCODE_RULES_SINCE) > Date.parse(GEOCODE_RULES_SINCE));
  assert.ok(Date.parse(SUPPLY_GEOCODE_RULES_SINCE) <= Date.parse("2026-12-08T00:00:00Z"), "미래 시각이면 그때까지 매일 같은 행을 다시 묻는다");
  const bf = read("lib/market/supply-geocode.ts");
  assert.match(bf, /\.limit\(3000\);/, "입주 예정 행 전부(600 이면 2028년 말 이후 입주 단지가 영영 후보에 못 든다)");
  assert.match(bf, /\.\.\.open\.filter\(\(r\) => !tried\.has\(/, "안 물은 단지 먼저");
  assert.match(bf, /if \(Date\.now\(\) - startedAt > budgetMs\) break;/);
  assert.match(read("lib/map/complex-geocode.ts"), /const plan: GeocodeQuery\[\] = supplyLotQueries\(query\)\.map/);
});

test("[1250 · 10] 유형별 공유 그림 — 1200×630 PNG 넷 · 가이드 · 용어 · 지역 리포트 메타에 연결", () => {
  for (const k of ["guide", "dong", "glossary", "region-report"]) {
    const png = readFileSync(`public/og/${k}.png`);
    assert.equal(png.subarray(1, 4).toString("latin1"), "PNG", k);
    assert.equal(png.readUInt32BE(16), 1200, k);
    assert.equal(png.readUInt32BE(20), 630, k);
    assert.ok(png.length < 120_000, `${k} ${png.length}B`);
  }
  assert.match(read("app/guides/[slug]/page.tsx"), /images: typeOgImages\("guide"\)/);
  assert.match(read("app/guides/page.tsx"), /images: typeOgImages\("guide"\)/);
  assert.match(read("app/glossary/[term]/page.tsx"), /images: typeOgImages\("glossary", t\.term\)/);
  assert.match(read("app/region/[id]/report/[ym]/page.tsx"), /images: typeOgImages\("region-report", /);
});

test("[1250 · 7] 노트 — 기기 저장 뒤 칸(가입 단추 · 계속 쓰기 · 들고 돌아옴)을 노트 깔때기에 · 작성 화면 첫 로드는 그대로", () => {
  const panel = read("app/notes/new/QuickDeviceSaved.tsx");
  assert.match(panel, /trackPlatformEvent\(\{ eventName: step, source: "note_form", campaign: "funnel", metadata: \{ funnel: "note", count \} \}\);/);
  assert.match(panel, /noteDeviceStep\("note_device_signup", props\.count\);\s*props\.onSignup\(copy\);/);
  assert.match(panel, /noteDeviceStep\("note_device_continue", props\.count\);\s*props\.onContinue\(\);/);
  const dn = read("lib/notes/device-notes.ts");
  assert.match(dn, /eventName: "note_device_resume", source: "note_form", campaign: "funnel", metadata: \{ funnel: "note", resume \}/);
  assert.match(dn, /void import\("@\/lib\/platform-events-client"\)/, "지연 모듈 안에서도 계측은 부를 때만");
  /* 작성 화면(첫 로드 469.9/470KB)에는 새 계측 글자를 더하지 않았다 */
  assert.doesNotMatch(read("app/notes/new/NoteForm.tsx"), /note_device_/);
  const traffic = read("app/admin/traffic/page.tsx");
  for (const k of ["note_device_signup", "note_device_continue", "note_device_resume"]) assert.match(traffic, new RegExp(`${k}: "`));
});

test("[1250 · 4] 지도 마커 — 한 번에 다 그리지 않는다(첫 6ms · 나머지는 다음 그림 뒤 8ms 조각) · 바뀌면 남은 일 버림", () => {
  const nm = read("components/map/NaverMap.tsx");
  const fx = nm.slice(nm.indexOf("type MarkerOp ="), nm.indexOf("}, [loaded, markers, fitToMarkers, declutterState]);"));
  assert.match(fx, /if \(existing\.signature !== signature\) ops\.push\(\{ kind: "update", data, signature \}\);/);
  assert.match(fx, /ops\.push\(\{ kind: "create", data, signature \}\);/);
  assert.match(fx, /runFor\(6\);/);
  assert.match(fx, /raf = window\.requestAnimationFrame\(\(\) => \(timer = window\.setTimeout\(step, 0\)\)\)/);
  assert.match(fx, /if \(cancelled \|\| mapRef\.current !== map\) return;/);
  assert.match(fx, /return \(\) => \{\s*cancelled = true;\s*window\.cancelAnimationFrame\(raf\);\s*window\.clearTimeout\(timer\);/);
  /* 클릭 · 호버가 읽는 data 는 그리기를 기다리지 않고 바로 최신 */
  assert.match(fx, /if \(existing\) \{\s*existing\.data = data;/);
});
