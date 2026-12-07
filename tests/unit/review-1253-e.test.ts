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

/* ── [1253 · E45] "사람 방문" 한 기준 — 기록할 때 거른다 ─────────────────────────────── */

const UA = {
  x11: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36",
  win: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  androidTab: "Mozilla/5.0 (Linux; Android 14; SM-X710N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
  cubot: "Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  yeti: "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
  meta: "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  uptime: "Mozilla/5.0 (compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)",
};

test("[1253 · E45] 사람 방문 규칙 — 로봇 목록 하나 · 컴퓨터 꼴은 사람 증거(hv) · 폰은 그대로", async () => {
  const hv = await import("../../lib/metrics/human-visit");
  for (const ua of [UA.yeti, UA.meta, UA.google, UA.uptime, "", "curl/8.5.0", "short ua"]) assert.equal(hv.isRobotAgent(ua), true, ua);
  for (const ua of [UA.x11, UA.win, UA.iphone, UA.cubot]) assert.equal(hv.isRobotAgent(ua), false, ua);
  assert.equal(hv.deviceBase(UA.x11), "d");
  assert.equal(hv.deviceBase(UA.win), "d");
  assert.equal(hv.deviceBase(UA.iphone), "m");
  assert.equal(hv.deviceBase(UA.ipad), "t");
  assert.equal(hv.deviceBase(UA.androidTab), "t");
  /* 7일 성능 표본 79% 의 꼴 — UA 로는 사람처럼 보여도 증거 없이는 받지 않는다 */
  assert.equal(hv.isHumanBeacon(UA.x11, undefined), false);
  assert.equal(hv.isHumanBeacon(UA.x11, 1), true);
  assert.equal(hv.isHumanBeacon(UA.win, "1"), false, "문자열 '1' 은 표시가 아니다");
  assert.equal(hv.isHumanBeacon(UA.win, true), true);
  assert.equal(hv.isHumanBeacon(UA.iphone, undefined), true, "폰은 증거 없이");
  assert.equal(hv.isHumanBeacon(UA.google, 1), false, "로봇은 표시가 있어도 아니다");
  /* 방문 수의 옛 좁은 목록은 이 기준에 맡긴다 — 표식 없는 Yeti · meta 수집기는 이제 로봇, Cubot 폰은 사람 */
  const pc = await import("../../lib/metrics/page-count");
  assert.equal(pc.isBotAgent(UA.yeti), true);
  assert.equal(pc.isBotAgent(UA.meta), true);
  assert.equal(pc.deviceClass(UA.cubot), "m");
  assert.equal(pc.deviceClass(UA.x11), "d");
});

test("[1253 · E45] 브라우저 걸쇠 — 컴퓨터 꼴은 진짜 입력(또는 다른 사이트에서 온 문서) 뒤 · 스크립트 입력은 아님 · 자동화는 영영", async () => {
  type Fn = (e: { isTrusted: boolean }) => void;
  const listeners = new Map<string, Set<Fn>>();
  const win: Record<string, unknown> = {
    location: { host: "naezipnow.com" },
    localStorage: { getItem: () => null },
    addEventListener: (t: string, fn: Fn) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)?.add(fn);
    },
    removeEventListener: (t: string, fn: Fn) => listeners.get(t)?.delete(fn),
  };
  const nav = { userAgent: UA.x11, webdriver: false };
  const doc = { referrer: "" };
  const saved = {
    window: Object.getOwnPropertyDescriptor(globalThis, "window"),
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    document: Object.getOwnPropertyDescriptor(globalThis, "document"),
  };
  Object.defineProperty(globalThis, "window", { value: win, configurable: true, writable: true });
  Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true, writable: true });
  const fire = (t: string, isTrusted: boolean) => [...(listeners.get(t) ?? [])].forEach((fn) => fn({ isTrusted }));
  try {
    const hi = await import("../../lib/client/human-input");
    assert.equal(hi.isHumanVisit(), false, "컴퓨터 꼴 · 입력 없음");
    let calls = 0;
    const stop = hi.whenHumanVisit(() => (calls += 1));
    assert.equal(calls, 0);
    assert.deepEqual([...listeners.keys()].sort(), ["keydown", "pointerdown", "touchstart", "wheel"], "스크롤은 듣지 않는다");
    fire("pointerdown", false);
    assert.equal(calls, 0, "스크립트가 만든 입력(isTrusted=false)은 아니다");
    let dropped = 0;
    const cancel = hi.whenHumanVisit(() => (dropped += 1));
    cancel();
    fire("wheel", true);
    assert.equal(calls, 1);
    assert.equal(dropped, 0, "거둔 기다림은 부르지 않는다");
    assert.equal(hi.isHumanVisit(), true, "켜지면 이 문서 끝까지");
    assert.equal([...listeners.values()].reduce((n, s) => n + s.size, 0), 0, "켜지면 듣기를 거둔다");
    let now = 0;
    hi.whenHumanVisit(() => (now += 1));
    assert.equal(now, 1, "이미 사람 방문이면 바로");
    stop();
    /* 자동화(webdriver) · 로봇 UA 는 입력이 있어도 영영 아니다 */
    nav.webdriver = true;
    assert.equal(hi.isHumanVisit(), false);
    let never = 0;
    hi.whenHumanVisit(() => (never += 1));
    assert.equal(never, 0);
    nav.webdriver = false;
    nav.userAgent = UA.google;
    assert.equal(hi.isHumanVisit(), false);
    /* 폰 꼴은 증거 없이 · 컴퓨터 꼴도 다른 사이트에서 온 문서면 */
    nav.userAgent = UA.iphone;
    win.__nzHumanInput = false;
    assert.equal(hi.isHumanVisit(), true);
    nav.userAgent = UA.win;
    assert.equal(hi.isHumanVisit(), false);
    doc.referrer = "https://m.search.naver.com/search.naver?query=x";
    assert.equal(hi.isHumanVisit(), true, "검색에서 링크로 들어온 문서");
    doc.referrer = "https://naezipnow.com/map";
    assert.equal(hi.isHumanVisit(), false, "우리 주소에서 온 문서는 증거가 아니다");
  } finally {
    for (const [k, d] of Object.entries(saved)) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  }
});

test("[1253 · E45] 기록하는 네 곳이 같은 기준 — 방문 수 · 방문 기록 · 웹 바이탈 · 활동 이벤트", () => {
  const rec = read("app/components/TrafficRecorder.tsx");
  const send = rec.slice(rec.indexOf("function send("), rec.indexOf("export function TrafficRecorder"));
  assert.match(send, /if \(!isHumanVisit\(\)\) return;\s*const body = JSON\.stringify\(\{ \.\.\.payload, hv: 1 \}\);/);
  assert.match(rec, /return whenHumanVisit\(\(\) => \{\s*if \(n\.counted \|\| nav\.current !== n\) return;\s*n\.counted = true;/);
  assert.match(rec, /const stopWaiting = whenHumanVisit\(\(\) => \{/);
  assert.match(rec, /current\.current = \{ viewId, startedAt: shownAt, closed: false \};/, "체류는 화면이 열린 때부터");
  assert.match(rec, /return \(\) => \{\s*stopWaiting\(\);/);

  const pv = read("app/api/metrics/pageview/route.ts");
  const human = 'if (!isHumanBeacon(req.headers.get("user-agent"), body.hv)) return NextResponse.json({ ok: true, stored: false });';
  assert.equal(pv.split(human).length - 1, 2, "익명 수 · view/leave 두 곳");
  assert.ok(pv.indexOf(human) < pv.indexOf("const stored = await bumpCount(req, rawPath, body);"));
  assert.ok(pv.lastIndexOf(human) > pv.indexOf('if (isBotAgent(req.headers.get("user-agent")))'));
  assert.ok(pv.lastIndexOf(human) < pv.indexOf('if (body.t === "view")'));

  const wv = read("app/api/metrics/web-vitals/route.ts");
  assert.ok(wv.indexOf("isBotUserAgent(ua)") < wv.indexOf("rateLimit("), "봇 204 는 여전히 속도 제한보다 앞");
  const wvHuman = wv.indexOf("if (!isHumanBeacon(ua, list.some(");
  assert.ok(wvHuman > wv.indexOf("const list: VitalsPayload[]") && wvHuman < wv.indexOf("const rows = list.map("));
  const rep = read("app/components/WebVitalsReporter.tsx");
  const sq = rep.slice(rep.indexOf("function sendQueued()"), rep.indexOf("function enqueue("));
  assert.ok(sq.indexOf("if (!isHumanVisit()) return;") > 0 && sq.indexOf("if (!isHumanVisit()) return;") < sq.indexOf("navigator.sendBeacon("));
  assert.match(rep, /sampleRate: VITALS_SAMPLE_RATE,[\s\S]{0,200}hv: 1,/);
  assert.ok(rep.indexOf("armHumanInput();") > rep.indexOf("if (!isSampledSession()) return;"));

  const ev = read("app/api/platform/event/route.ts");
  assert.match(ev, /isBotUserAgent\(ua\) \|\| isRobotAgent\(ua\)\) \{/);
});

test("[1253 · E45] 핵심 깔때기 — 검색 결과 · 단지 보기(사람 방문) · 관심·알림 누름 · 담기 입구", () => {
  const sc = read("app/search/search-client.tsx");
  assert.match(sc, /\} else if \(outcome === "results" && !resultsTrackedRef\.current\) \{[\s\S]{0,400}resultsTrackedRef\.current = true;[\s\S]{0,200}whenHumanVisit\(\(\) =>\s*trackPlatformEvent\(\{\s*eventName: "search_results",/);
  const beacon = read("lib/client/complex-view-beacon.ts");
  assert.match(beacon, /return whenHumanVisit\(\(\) => \{\s*if \(sent\.has\(id\)\) return;\s*sent\.add\(id\);\s*trackPlatformEvent\(\{\s*eventName: "complex_view",/);
  /* 단지 화면 첫 로드(예산 435KB)에는 불러오기 한 줄뿐 */
  const cvb = read("app/components/ComplexViewBeacon.tsx");
  assert.doesNotMatch(cvb, /^import .*(platform-events-client|human-input)/m);
  assert.match(cvb, /void import\("@\/lib\/client\/complex-view-beacon"\)/);
  const cta = read("app/components/WatchAlertCta.tsx");
  assert.match(cta, /eventName: "watch_alert_click",\s*source,\s*campaign: "funnel",/);
  assert.match(cta, /body: JSON\.stringify\(\{ complexId, complexName, source \}\)/);
  const wl = read("app/api/me/watchlist/route.ts");
  assert.match(wl, /const WATCH_SOURCES = new Set\(\["search", "complex"\]\);/);
  assert.match(wl, /metadata: source \? \{ complexId, source \} : \{ complexId \},/);
  const traffic = read("app/admin/traffic/page.tsx");
  for (const k of ["search_results", "complex_view", "watch_alert_click"]) assert.match(traffic, new RegExp(`\\b${k}: "핵심 `));
});

/* ── [1253 · E44] 관심 단지 + 가격 알림 한 단추 · 실사용 없는 입구 숨김 ─────────────────── */

test("[1253 · E44] 관심 + 가격 알림 — 담기 하나로 알림이 켜진다(문구는 크론이 실제로 하는 일) · 비로그인은 가입 뒤 단지 화면에서 마저 담기", () => {
  const cta = read("app/components/WatchAlertCta.tsx");
  /* "1% 넘게" — price-alerts 크론 문턱과 같아야 한다 */
  assert.match(read("app/api/cron/price-alerts/route.ts"), /const CHANGE_THRESHOLD = 0\.01;/);
  assert.match(cta, /시세가 1% 넘게 움직이면 알려 드려요/);
  assert.doesNotMatch(cta, /메일로/, "메일 발송은 지금 막혀 있다(SMTP) — 경로를 약속하지 않는다");
  assert.match(cta, /if \(res\.status === 401\) \{[\s\S]{0,200}savePendingWatch\(complexId, complexName\);\s*promptSignup\(\{\s*action: PENDING_WATCH_ACTION,/);
  assert.match(cta, /callbackUrl: complexHrefFromId\(complexId\),\s*onDismiss: \(\) => clearPendingWatch\(\),/);
  /* 단지 화면의 관심 단추가 마저 담는다 — 같은 창 이름 · 같은 상태 이벤트 */
  const hub = read("app/complex/[id]/hub-client.tsx");
  assert.match(hub, /if \(takePendingWatch\(complexId\)\) void applyRef\.current\?\.\(true, \{ replay: true \}\);/);
  assert.ok(hub.includes('"nuguzip:watchlist"') && cta.includes('const WATCHLIST_EVENT = "nuguzip:watchlist";'), "같은 상태 이벤트");
  assert.match(cta, /primeWatching\(complexId, true\);/);
  /* 담은 뒤 권유 한 줄(WatchAlertHint)은 하트용 — 이 단추는 상태 이벤트 하나만 낸다(토스트와 같은 말 두 번 없음) */
  assert.equal((cta.match(/dispatchEvent\(/g) ?? []).length, 1);
  /* 검색 결과 — 이름으로 찾은 첫 단지(비슷한 이름 아님) · 조건 검색에는 달지 않는다 */
  const sc = read("app/search/search-client.tsx");
  assert.match(sc, /const watchTarget = !filterMode && results\.complexes\[0\] && !results\.complexes\[0\]\.fuzzy \? results\.complexes\[0\] : null;/);
  assert.match(sc, /\{g\.key === "complexes" && watchTarget && \(\s*<WatchAlertCta variant="strip" source="search" complexId=\{watchTarget\.id\} complexName=\{watchTarget\.name\} \/>/);
  /* 담는 id 는 이름 id — K-apt 와 맞은 단지의 화면 id(kapt.…)는 두 알림 크론이 건너뛴다(검색 결과 id = complex_id(지역, 이름) 는 이름 id) */
  assert.match(read("lib/complex/complex-store.ts"), /if \(id\.startsWith\(KAPT_COMPLEX_ID_PREFIX\)\) return null;/);
  assert.match(read("app/api/cron/watchlist-new-tx/route.ts"), /!decodeComplexId\(complexId\)\) \{\s*checked\+\+;\s*skip\("unresolvable"\);/);
  assert.match(read("lib/market/complex-price.ts"), /const decoded = decodeComplexId\(complexId\);\s*if \(!decoded\) return \{ ok: false, reason: "unresolvable-id" \};/);
  /* 데스크톱 레일 — 이름 id(watchId)를 받으면 비교 담기 자리에 관심 + 가격 알림(통합자가 page.tsx 에서 넘긴다) */
  const rail = read("app/complex/[id]/ComplexRail.tsx");
  /* [예산] 숨긴 비교 담기 대체 분기는 걷었다(통합 · 단지 화면 첫 로드 435KB) — 단지 화면은 늘 이름 id 를 넘긴다 */
  assert.match(rail, /<WatchAlertCta complexId=\{watchId\} complexName=\{name\} source="complex" \/>/);
  assert.doesNotMatch(rail, /CompareTrayButton/);
  assert.match(rail, /watchId: string;/);
  /* [예산] hub-client("use client" 경계)의 호환 재수출이 비교함 코드(약 4KB)를 단지 화면 첫 로드에 붙였다 — 걷은 채로 남는다 */
  assert.doesNotMatch(hub, /export \{ CompareTrayButton \}/);
});

test("[1253 · E44] 실사용 없는 입구 숨김 — 지우지 않고 깃발 · 목록 한 곳(비교 담기 · 포인트 메뉴 · 단지 Q&A 탭)", async () => {
  const h = await import("../../lib/nav/hidden-entries");
  assert.equal(h.COMPARE_TRAY_ENTRY_VISIBLE, false);
  const menu = [{ href: "/my" }, { href: "/my/points" }, { href: "/my/points?tab=referral" }, { href: "/support" }];
  assert.deepEqual(h.visibleMenuItems(menu).map((m) => m.href), ["/my", "/support"]);
  const ask = [{ href: "/board" }, { href: "/talk" }, { href: "/qna" }];
  assert.deepEqual(h.visibleTabs(ask, "/board").map((t) => t.href), ["/board", "/talk"]);
  assert.deepEqual(h.visibleTabs(ask, "/qna").map((t) => t.href), ["/board", "/talk", "/qna"], "그 화면에 오면 제 탭은 보인다");
  /* 주소 · 화면은 그대로(지우지 않았다) */
  for (const f of ["app/qna/page.tsx", "app/my/points/page.tsx", "app/analysis/compare/page.tsx"]) assert.ok(readFileSync(f).length > 0, f);
  assert.match(read("app/components/CompareTrayButton.tsx"), /export function CompareTrayButton\(props: CompareTrayButtonProps\) \{\s*if \(!COMPARE_TRAY_ENTRY_VISIBLE\) return null;/);
  assert.match(read("app/components/nav/SectionTabs.tsx"), /\{visibleTabs\(tabs, current\)\.map\(\(t\) =>/);
  assert.match(read("app/components/MobileMenu.tsx"), /\{visibleMenuItems\(\[\.\.\.ACCOUNT_LINKS, \.\.\.SUPPORT_LINKS\]\)\.map\(\(l\) => \(/);
  assert.match(read("app/components/HeaderAuth.tsx"), /\{visibleMenuItems\(MENU\)\.map\(\(m\) => \(/);
  assert.match(read("app/components/DesktopSideNavGroups.tsx"), /\{visibleMenuItems\(g\.children \?\? \[\]\)\.map\(\(c\) => \{/);
});
