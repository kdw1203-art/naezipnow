/* [1219] 소유자 승인 50항 중 단지 상세(/complex/[id]) 몫 27~31.
 *  27 머리를 지나면 사이트 머리 아래 얇은 한 줄(단지명 · 최근가) — 따로 받는 청크 · 관찰자 · 모션 최소화 · 폰은 그래프 카드와 비켜 선다
 *  28 로그인 관심 등록 뒤 "가격 알림도 받기 ›" 한 줄 — 단지마다 한 번 · 관심 단지 화면(알림 범위)으로
 *  29 하단 단추 줄 52px · 아이콘 위 글 아래 같은 간격 · 글 t-caption · 채움 하나
 *  30 PC 레일 맨 위 붙는 요약(최근가 + 노트 쓰기)
 *  31 최근 실거래 표 "내 평형만" 토글 하나(거래 가장 많은 타입 · JS 0) */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recentDealRows, type MarkedDeal } from "../../app/complex/[id]/complex-v2-model";
import { areaTypeKey } from "../../lib/market/tx-extremes";

const read = (p: string) => readFileSync(p, "utf8");
const strip = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const D = "app/complex/[id]";
const page = strip(read(`${D}/page.tsx`));

test("27 · 위에 붙는 한 줄 — 머리 끝 표식 · 따로 받는 청크 · 관찰자 · 모션 최소화 · lg 는 레일", () => {
  const head = page.slice(page.indexOf("<PageHead"), page.indexOf("{headNote &&"));
  assert.match(head, /<div id="complex-head-end" aria-hidden="true" \/>/);
  assert.match(page, /mini=\{\{ name: v\.name, price: latestPrice, typeM2: latestDeal\?\.typeM2 \?\? null, sentinelId: "complex-head-end", hideWhileId: "tx-trend" \}\}/);
  assert.doesNotMatch(page, /from "\.\/ComplexMiniBar"/, "page 는 본체를 직접 가져오지 않는다(첫 로드 JS 밖)");
  const lazy = strip(read(`${D}/MobileActionBarLazy.tsx`));
  assert.match(lazy, /const ComplexMiniBar = nextDynamic\(\(\) => import\("\.\/ComplexMiniBar"\)/);
  assert.match(lazy, /\{mini && <ComplexMiniBar \{\.\.\.mini\} \/>\}/);
  const bar = strip(read(`${D}/ComplexMiniBar.tsx`));
  assert.match(bar, /new IntersectionObserver/);
  assert.doesNotMatch(bar, /addEventListener\("scroll"/, "스크롤 핸들러 없음");
  assert.match(bar, /motion-reduce:transition-none/);
  assert.match(bar, /lg:hidden/);
  assert.match(bar, /aria-hidden="true"/);
  assert.match(bar, /e\.boundingClientRect\.top < 0/, "표식이 위로 지나갔을 때만");
  assert.match(bar, /\(max-width: 767px\)/, "폰에서만 그래프 카드와 비켜 선다");
  /* [1256 · E] 서버 fallback 사본(fallbackCopy)만 id 를 뺀다 — 본문은 그대로 tx-trend */
  assert.match(strip(read(`${D}/TxTrendSection.tsx`)), /<div id=\{fallbackCopy \? undefined : "tx-trend"\} className="flex flex-col gap-2">/);
});

test("28 · 관심 등록 뒤 가격 알림 한 줄 — 새로 담기 성공에서만 · 단지마다 한 번 · /my/watchlist", () => {
  const hub = strip(read(`${D}/hub-client.tsx`));
  assert.match(hub, /const WATCH_ADDED_EVENT = "nuguzip:watch-added";/);
  /* 성공 경로(setPop 뒤) 한 곳에서만 낸다 — 되돌리기 · 동기화(syncWatching)는 내지 않는다 */
  assert.equal((hub.match(/new CustomEvent<string>\(WATCH_ADDED_EVENT/g) ?? []).length, 1);
  const ok = hub.indexOf("setPop((n) => n + 1);");
  assert.ok(ok > hub.indexOf("if (res.status === 401)"), "401(비로그인) 뒤 — 로그인 사용자만");
  assert.ok(hub.indexOf("WATCH_ADDED_EVENT, { detail: complexId }") > ok);
  const hint = hub.slice(hub.indexOf("export function WatchAlertHint"), hub.indexOf("const TABS ="));
  assert.match(hint, /localStorage\.getItem\(ALERT_HINT_KEY\)/);
  assert.match(hint, /if \(seen\.includes\(complexId\)\) return;/);
  assert.match(hint, /<Link href="\/my\/watchlist"/);
  assert.match(hint, /가격 알림도 받기 ›/);
  assert.doesNotMatch(hint, /btn-primary/, "채움 파랑 아님");
  assert.match(page, /<WatchAlertHint complexId=\{watchId\} \/>/);
  /* 비로그인 변형(GuestWatchGate)은 이 이벤트를 내지 않는다 */
  assert.doesNotMatch(read("app/components/GuestWatchGate.tsx"), /nuguzip:watch-added/);
});

/* [1222 · 24] 판 하나 안으로 — 바 전체 높이는 52px 그대로(판 p-1 + 단추 44px), 단추마다 따로 뜬 유리판 · 그림자는 걷었다.
   단추 44px(탭 영역 44px+ 그대로) · 아이콘 위 글 아래 gap-0.5 · 글 t-caption 한 줄 · 채움 하나는 그대로 본다. */
test("29 · 하단 단추 줄 — [1222] 판 하나 52px · 단추 44px · 아이콘 위 글 아래 · t-caption 한 줄 · 채움 하나 · 44px+", () => {
  const bar = strip(read(`${D}/MobileActionBar.tsx`));
  assert.match(bar, /h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0\.5/);
  assert.match(bar, /btn-primary press ml-1 inline-flex h-11 /, "채움 단추도 같은 높이");
  assert.doesNotMatch(bar, /h-12|min-h-12/);
  /* [1254 · 1] 채움은 두 갈래 중 하나만 그린다(담기 전 = 가격 알림 받기(WatchAlertCta) · 담은 뒤 = 노트 쓰기) · 담기 전 노트 아이콘 칸에 글 하나 */
  assert.equal((bar.match(/\bbtn-primary\b/g) ?? []).length, 1);
  assert.equal((bar.match(/t-caption font-bold leading-none/g) ?? []).length, 3);
  const hub = strip(read(`${D}/hub-client.tsx`));
  assert.match(hub, /"h-11 min-w-11 flex-col gap-0\.5 rounded-xl px-1\.5"/);
});

test("30 · PC 레일 맨 위 붙는 요약 — 최근가 + 노트 쓰기(채움 하나) · 지도는 그 아래", () => {
  const rail = strip(read(`${D}/ComplexRail.tsx`));
  const card = rail.slice(rail.indexOf('aria-label="요약"') - 200, rail.indexOf("</section>"));
  assert.match(card, /lg:sticky lg:top-24/);
  assert.match(card, /\{latest\.price\}/);
  assert.match(card, /노트 쓰기/);
  assert.equal((rail.match(/\bbtn-primary\b/g) ?? []).length, 1);
  assert.ok(rail.indexOf('aria-label="요약"') < rail.indexOf('media="desktop"'));
  assert.match(page, /latest=\{\s*latestDeal && latestPrice/);
});

test("31 · 내 평형만 — 체크 상자 하나(JS 0) · 거래 가장 많은 타입 이름을 적는다 · 같은 재료", () => {
  const t = strip(read(`${D}/RecentDealsTable.tsx`));
  assert.doesNotMatch(read(`${D}/RecentDealsTable.tsx`), /^"use client"/, "서버 조각 그대로");
  assert.equal((t.match(/<input type="checkbox"/g) ?? []).length, 1);
  assert.match(t, /내 평형만 · <AreaText unitM2=\{band\.key\} \/>/);
  assert.match(t, /거래 가장 많은 타입/);
  assert.match(t, /group-has-\[:checked\]\/deals:hidden/);
  assert.match(t, /hidden group-has-\[:checked\]\/deals:table-row/);
  assert.match(t, /<details className="group card rise-in-1 mt-3 rounded-2xl [^"]*group\/deals"/);
  assert.match(page, /band=\{txFailed \? null : tableBand\}/);
  assert.match(page, /\(d\) => areaTypeKey\(d\.area\) === repType\.key/);

  /* 표 10건 가운데 그 타입 줄 = 그 타입 6건 목록의 앞부분(같은 순서) — 이어 붙인 줄은 모두 표 10건보다 이르다 */
  const deals: MarkedDeal[] = [];
  for (let i = 0; i < 30; i++) {
    const area = i % 3 === 0 ? 84.9 : i % 3 === 1 ? 59.8 : 114.2;
    deals.push({ ym: `2026${String(12 - Math.floor(i / 3)).padStart(2, "0")}`, day: 28 - (i % 3), man: 50000 + i * 100, area, floor: 3 + i } as MarkedDeal);
  }
  const all = recentDealRows(deals, 10);
  const band = recentDealRows(deals.filter((d) => areaTypeKey(d.area) === "84"), 6);
  const inAll = all.filter((r) => r.typeM2 === 84);
  assert.ok(inAll.length > 0 && inAll.length < 6);
  assert.deepEqual(band.slice(0, inAll.length), inAll);
  const last = all[all.length - 1];
  for (const r of band.slice(inAll.length)) assert.ok(r.ym < last.ym || (r.ym === last.ym && (r.day ?? 0) <= (last.day ?? 0)));
});
