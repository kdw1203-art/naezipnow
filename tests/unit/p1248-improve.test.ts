/* [1248] 개선 13가지 — 안정성(A) · 정보수집(B) · 사용자 친화(C) · 간결화(D) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { correctAreaToken } from "../../lib/search/area-typo.ts";
import { stripLoneJamo } from "../../lib/search/normalize-query.ts";
import { suggestKey } from "../../lib/search/fuzzy-suggest.ts";
import { onbidSnippet } from "../../lib/onbid/client.ts";
import { pushAdOnce } from "../../lib/ads/push-when-visible.ts";
import { AUCTION_DEFAULT_SIDO, AUCTION_SIDO_GROUPS } from "../../lib/onbid/sido.ts";

const read = (p: string) => readFileSync(p, "utf8");

/* ── A. 안정성 ─────────────────────────────────────────────────────────── */
test("A1 실거래 카드 재계산 — 새 실거래가 들어왔을 때만(3시간 간격) · 최대 26시간에 한 번은 반드시", () => {
  const m = read("supabase/migrations/20261205090000_deal_cards_refresh_gate.sql");
  assert.match(m, /create or replace function ops\.deal_cards_due\(p_last timestamptz\)/);
  assert.match(m, /interval '3 hours'/);
  assert.match(m, /interval '26 hours'/);
  assert.match(m, /market_ingest_log/);
  assert.match(m, /ops\.refresh_home_deal_cards_if_due\(\)/);
  assert.match(m, /ops\.refresh_region_deal_cards_if_due\(\)/);
  assert.match(m, /revoke all on function ops\.deal_cards_due\(timestamptz\) from public, anon, authenticated/i);
});

test("A2 단지 화면 — 기본 조회가 다 실패해도 주소 이름으로 뼈대 화면(짧은 수명) · 오류 화면 대신", () => {
  const store = read("lib/complex/complex-store.ts");
  assert.match(store, /export function skeletonComplexRowFromId\(id: string\): ComplexRow \| null/);
  const page = read("app/complex/[id]/page.tsx");
  assert.match(page, /if \(!row\) row = skeletonComplexRowFromId\(id\);\s*if \(!row\) throw cause;\s*fallbackBaseRows\.add\(row\);/);
});

test("A3 빌드 — /analysis/timing 의 기본 지역 조회가 실패해도 빌드는 계속(빈 초깃값 · 화면에서 다시 받는다)", () => {
  const t = read("app/analysis/timing/page.tsx");
  assert.match(t, /if \(process\.env\.NEXT_PHASE !== "phase-production-build"\) throw e;/);
  assert.match(t, /loaded = \{ trend: null, volume: \[\], temp: null \};/);
});

/* ── B. 정보수집 ───────────────────────────────────────────────────────── */
test("B4 수집 일정 — 보조 슬롯 + 최근 20시간 판정(gate) · 알림은 수집한 회차만", () => {
  const y = read(".github/workflows/etl.yml");
  assert.match(y, /- cron: "0 6 \* \* \*"/);
  assert.match(y, /- cron: "41 19 \* \* \*"/);
  assert.match(y, /actions: read/);
  assert.match(y, /concurrency:\s*\n\s*group: market-etl/);
  assert.match(y, /gate:\n\s*runs-on: ubuntu-latest/);
  assert.match(y, /date -u -d '-20 hours'/);
  assert.match(y, /etl:\n\s*needs: gate\n\s*if: needs\.gate\.outputs\.go == 'true'/);
  assert.match(y, /alerts:\n\s*needs: \[gate, etl\]\n\s*if: always\(\) && needs\.gate\.outputs\.go == 'true'/);
  assert.doesNotMatch(y, /github\.event\.schedule == '0 6 \* \* \*'/);
});

test("B5 지역 이름 오타 · 덜 친 말 — 하나로 좁혀질 때만 바로잡는다", () => {
  assert.equal(correctAreaToken("부편구"), "부평구");
  assert.equal(correctAreaToken("부펴"), "부평구");
  assert.equal(correctAreaToken("해운데구"), "해운대구");
  assert.equal(correctAreaToken("서쵸구"), "서초구", "여럿이면 첫소리가 같은 쪽");
  assert.equal(correctAreaToken("부평구"), null, "맞게 친 말은 그대로");
  assert.equal(correctAreaToken("중리현대"), null, "단지 이름은 건드리지 않는다");
  assert.equal(correctAreaToken("마포그"), null, "꼬리(구·시·군)가 틀리면 손대지 않는다");
  assert.equal(correctAreaToken("a"), null);
  const srv = read("lib/search/intent-server.ts");
  assert.match(srv, /rows\.length === 0 && parsed\.rest\.length >= 1 && parsed\.rest\.length <= 3/);
  assert.match(srv, /r\.matchToken === normToken\(to\) && r\.matchRank >= 3/, "바로잡은 이름이 그대로 맞을 때만");
  assert.match(srv, /corrected: plan\.corrected/);
  assert.match(read("app/search/SearchScope.tsx"), /\{roParticle\(intent\.corrected\.to\)\} 찾았어요/);
});

test("B5 '서초구 45' — 지역 뒤 숫자(10~80)는 평형으로 · 칩 토큰은 원래 숫자", () => {
  const srv = read("lib/search/intent-server.ts");
  assert.match(srv, /function readBarePyeong\(parsed: ParsedIntent, rows: AreaRow\[\]\): ParsedIntent/);
  assert.match(srv, /if \(!\(n >= 10 && n <= 80\)\) return parsed;/);
  assert.match(srv, /chips: \[\.\.\.parsed\.chips, \.\.\.p\.chips\.map\(\(c\) => \(\{ \.\.\.c, token: tok \}\)\)\]/);
});

test("B5 낱자 지우기 · 브랜드 오타만 다른 같은 이름은 '비슷한 이름' 이 아니다", () => {
  assert.equal(stripLoneJamo("이마크빙 ㄱ"), "이마크빙");
  assert.equal(stripLoneJamo("군ㅅ신흥무지개타운"), "군 신흥무지개타운");
  assert.equal(stripLoneJamo("ㄱ"), "");
  assert.equal(suggestKey("레미안하이어스"), suggestKey("래미안하이어스"));
  const r = read("app/api/search/unified/route.ts");
  assert.match(r, /const rawQ = stripLoneJamo\(typedQ\);/);
  assert.match(r, /query: typedQ,/, "응답의 query 는 친 원문 그대로");
  assert.match(r, /suggestKey\(h\.name\) === wantKey \? \{ \.\.\.h, fuzzy: false \} : h/);
});

test("B6 온비드 실패 — 종류 · 응답 머리를 사유에 남긴다(인증키는 지운다)", () => {
  assert.equal(onbidSnippet("<OpenAPI_ServiceResponse>\n  <cmmMsgHeader> SERVICE ERROR </cmmMsgHeader>"), "<OpenAPI_ServiceResponse> <cmmMsgHeader> SERVICE ERROR </cmmMsgHeader>");
  assert.equal(onbidSnippet("x?serviceKey=ABC%2Fdef&pageNo=1"), "x?serviceKey=***&pageNo=1");
  assert.equal(onbidSnippet("a".repeat(300)).length, 120);
  const sync = read("lib/onbid/sync.ts");
  assert.match(sync, /if \(page === 1\) return \{ ok: false, reason: `조회 실패\(\$\{res\.why\}\)` \};/);
  const client = read("lib/onbid/client.ts");
  assert.match(client, /return \{ ok: false, why: "시간 초과\(20초\)" \};/);
  assert.match(client, /why: `HTTP \$\{res\.status\}/);
});

/* ── C. 사용자 친화 ────────────────────────────────────────────────────── */
test("C8 쿠키 띠 — 폰에서 아래로 내리면 접고 위로 올리면 편다(접힌 동안 inert)", () => {
  const b = read("components/consent/cookie-consent-banner.tsx");
  assert.match(b, /setTucked\(y > lastY && y > 80\);/);
  assert.match(b, /inert=\{tuck\}/);
  assert.match(b, /matchMedia\("\(min-width: 768px\)"\)/, "md+ 코너 카드는 접지 않는다");
});

test("C9 빈 동네 — 이웃 글 0건이면 그 동네 신고가 · 최근 실거래 카드(뉴스는 싣지 않는다)", () => {
  const t = read("app/town/[region]/page.tsx");
  assert.match(t, /<RegionDealCards region=\{dealRegion\} title=\{`\$\{region\.name\} 최근 신고가 · 실거래`\}/);
  assert.match(t, /const dealRegion = dealNames\.length === 1 \? dealNames\[0\] : dealNames\.length === 2 \? dealNames\[1\] : null;/);
});

test("C10 공매 — 첫 화면 기본 수도권 · 전국은 칩 · 고른 칩은 이 기기에 기억", () => {
  assert.equal(AUCTION_DEFAULT_SIDO, "수도권");
  assert.deepEqual([...AUCTION_SIDO_GROUPS["수도권"]], ["서울특별시", "경기도", "인천광역시"]);
  const page = read("app/auctions/page.tsx");
  assert.match(page, /getAuctions\(\{ sido: AUCTION_DEFAULT_SIDO, limit: 200 \}\)/);
  assert.match(page, /import \{ AUCTION_DEFAULT_SIDO \} from "@\/lib\/onbid\/sido";/, "use client 파일의 값은 서버에서 참조로 보인다 — 순수 모듈에서");
  const ui = read("app/auctions/AuctionsClient.tsx");
  assert.match(ui, /useState<Filter>\(\{ usage: null, gu: null, sido: AUCTION_DEFAULT_SIDO, source: "onbid" \}\)/);
  assert.match(ui, /window\.localStorage\.setItem\(SIDO_PREF_KEY, next\.sido \?\? AUCTION_ALL_SIDO\);/);
  assert.match(read("lib/onbid/store.ts"), /q\.in\(st\.column, \[\.\.\.st\.values\]\)/);
});

test("C11 광고 — 스크립트가 붙고 잠금이 풀린 뒤에만 민다(그 전엔 기다렸다가 칸이 남아 있을 때만)", () => {
  const g = globalThis as { adsbygoogle?: unknown };
  const saved = g.adsbygoogle;
  try {
    g.adsbygoogle = Object.assign([] as unknown[], { pauseAdRequests: 1 });
    const attrs = new Map<string, string>();
    const ins = { isConnected: true, hasAttribute: (n: string) => attrs.has(n), setAttribute: (n: string, v: string) => void attrs.set(n, v) };
    const realSetInterval = globalThis.setInterval;
    let scheduled = 0;
    (globalThis as { setInterval: unknown }).setInterval = ((fn: () => void) => {
      scheduled += 1;
      void fn;
      return 0 as unknown as ReturnType<typeof setInterval>;
    }) as typeof setInterval;
    try {
      assert.equal(pushAdOnce(ins), true, "맡았다(표식)");
      assert.equal((g.adsbygoogle as unknown[]).length, 0, "준비 전엔 큐에 쌓지 않는다");
      assert.equal(scheduled, 1, "준비될 때까지 기다린다");
    } finally {
      (globalThis as { setInterval: unknown }).setInterval = realSetInterval;
    }
  } finally {
    g.adsbygoogle = saved;
  }
});

/* ── D. 간결화 ─────────────────────────────────────────────────────────── */
test("D12 폰 푸터 — 핵심 링크 두 줄 + 더보기(나머지도 HTML 에 그대로) · 사업자 고지 그대로", () => {
  const f = read("app/components/Footer.tsx");
  assert.match(f, /const PHONE_LINKS: ReadonlySet<string> = new Set\(\["\/support", "\/subscription", "\/legal\/terms", "\/legal\/privacy"\]\);/);
  assert.match(f, /<FooterMoreToggle \/>/);
  assert.match(f, /PHONE_LINKS\.has\(l\.href\) \? "" : " max-md:hidden max-md:group-data-\[more\]\/ft:inline"/);
  assert.match(f, /NO_PROFIT_GUARANTEE_TEXT/);
  const t = read("app/components/FooterMoreToggle.tsx");
  assert.match(t, /nav\.setAttribute\("data-more", "1"\)/);
  assert.match(t, /aria-expanded=\{open\}/);
});

test("D13 요금제 — 기간별 할인 표를 카드로 합쳤다(월간 보기에도 12개월 값 한 줄)", () => {
  const page = read("app/subscription/page.tsx");
  assert.doesNotMatch(page, /기간별 할인 \(월 환산가\)/);
  assert.doesNotMatch(page, /BILLING_PERIOD_PRICES/);
  const cards = read("app/subscription/PlanCards.tsx");
  assert.match(cards, /12개월 결제 시 월 \{fmtWon\(tierPrice\.annualMonthly\)\} · -\{Math\.round\(tierPrice\.annualDiscountPct\)\}%/);
});
