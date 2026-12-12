/* [1256 · D2] Web Vitals 쌍둥이 줄 — 첫 화면 줄(route) = 문서 줄(doc)이면 한 줄(scope "both")로.
 * 운영 3일 258행 중 51쌍이 scope 만 다른 같은 줄이었다. 장부 · 합치기는 실제 코드를 부르고, 배선 · SQL 은 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { MIN_DWELL_MS, RouteVitalsLedger, SOFT_NAV, mergeScopeTwins, type RouteVitalSample } from "../../lib/metrics/vitals-route";
import { vitalRowUsable } from "../../lib/metrics/vitals-scope";

const ROOT = new URL("../../", import.meta.url);
const raw = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const code = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const brief = (rows: RouteVitalSample[]) => rows.map((r) => `${r.metric}:${r.scope}:${r.path}:${Math.round(r.value * 1000) / 1000}`);

test("[1256 · D2] 화면을 옮기지 않은 방문 — 예전 쌍둥이(CLS · INP 의 route + doc)가 both 한 줄씩, 한 번 재는 LCP 는 doc 그대로", () => {
  const l = new RouteVitalsLedger("/region/bucheon", 0);
  const lcp = l.oneShot({ name: "LCP", value: 2140, rating: "good", navType: "navigate", element: "h1" });
  l.addDelta({ name: "CLS", value: 0.05, delta: 0.05, rating: "good", navType: "navigate", element: "div.hero" });
  l.addWorst({ name: "INP", value: 120, rating: "good", navType: "navigate", element: "button.more" });
  const batch = [lcp, ...l.flush(6_000)];
  /* 고치기 전 보내던 모양 — 운영 표의 같은 줄 두 개(scope 만 다르다) */
  assert.deepEqual(brief(batch).sort(), [
    "CLS:doc:/region/bucheon:0.05",
    "CLS:route:/region/bucheon:0.05",
    "INP:doc:/region/bucheon:120",
    "INP:route:/region/bucheon:120",
    "LCP:doc:/region/bucheon:2140",
  ]);
  const sent = mergeScopeTwins(batch);
  assert.deepEqual(brief(sent), ["LCP:doc:/region/bucheon:2140", "CLS:both:/region/bucheon:0.05", "INP:both:/region/bucheon:120"]);
  /* 합친 줄은 잃는 칸이 없다 — 요소 · 등급 · 열린 방식이 그대로 */
  const cls = sent.find((r) => r.metric === "CLS")!;
  assert.deepEqual([cls.element, cls.rating, cls.navType, cls.navIndex], ["div.hero", "good", "navigate", 0]);
  /* 같은 (지표 · 값 · 화면) 줄이 둘 이상인 묶음이 없다 */
  const keys = sent.map((r) => `${r.metric}|${r.value}|${r.path}`);
  assert.equal(new Set(keys).size, keys.length);
});

test("[1256 · D2] CLS 0 방문 — 머문 방문은 both 한 줄, 스쳐 간 방문(1.5초 미만)은 원래대로 문서 줄 하나", () => {
  const stay = new RouteVitalsLedger("/", 0);
  stay.addWorst({ name: "INP", value: 64, rating: "good", navType: "reload" });
  assert.deepEqual(brief(mergeScopeTwins(stay.flush(MIN_DWELL_MS))).sort(), ["CLS:both:/:0", "INP:both:/:64"]);
  const pass = new RouteVitalsLedger("/", 0);
  pass.addWorst({ name: "INP", value: 64, rating: "good", navType: "reload" });
  assert.deepEqual(brief(mergeScopeTwins(pass.flush(MIN_DWELL_MS - 1))).sort(), ["CLS:doc:/:0", "INP:both:/:64"]);
});

test("[1256 · D2] 여러 화면 방문 — 값이 다르면 그대로(문서 합계 ≠ 첫 화면) · 첫 화면 값과 같을 때만 합친다", () => {
  const a = new RouteVitalsLedger("/", 0);
  a.addDelta({ name: "CLS", value: 0.02, delta: 0.02, navType: "navigate" });
  const leftHome = a.enterRoute("/map", 3_000);
  a.addDelta({ name: "CLS", value: 0.32, delta: 0.3, navType: "navigate" });
  const batchA = [...leftHome, ...a.flush(9_000)];
  assert.deepEqual(mergeScopeTwins(batchA), batchA, "합칠 쌍 없음 — 그대로");
  /* 흔들림이 전부 첫 화면에서 났으면 문서 줄 = 첫 화면 줄 — 그 쌍만 합치고 다음 화면 줄(CLS 0 · soft-nav)은 둔다 */
  const b = new RouteVitalsLedger("/", 0);
  b.addDelta({ name: "CLS", value: 0.02, delta: 0.02, navType: "navigate" });
  const batchB = [...b.enterRoute("/map", 3_000), ...b.flush(9_000)];
  const sentB = mergeScopeTwins(batchB);
  assert.deepEqual(brief(sentB), ["CLS:route:/map:0", "CLS:both:/:0.02"]);
  assert.equal(sentB.find((r) => r.path === "/map")?.navType, SOFT_NAV);
});

test("[1256 · D2] 같은 화면을 다시 연 화면 줄끼리(route + route · soft-nav)는 합치지 않는다 — 실제 방문이 둘이다", () => {
  /* 운영 남은 3묶음의 모양: 한 방문에서 /map 을 두 번 열고 두 번 다 흔들림 0 → 같은 값 · 같은 화면 · 같은 비콘 */
  const l = new RouteVitalsLedger("/", 0);
  const rows = [
    ...l.enterRoute("/map", 2_000),
    ...l.enterRoute("/complex/x", 4_000),
    ...l.enterRoute("/map", 6_000),
    ...l.enterRoute("/complex/y", 8_000),
    ...l.flush(11_000),
  ];
  const sent = mergeScopeTwins(rows);
  const maps = sent.filter((r) => r.path === "/map");
  assert.deepEqual(brief(maps), ["CLS:route:/map:0", "CLS:route:/map:0"]);
  assert.deepEqual(maps.map((r) => [r.navIndex, r.navType]), [[1, SOFT_NAV], [3, SOFT_NAV]]);
  /* 첫 화면(/) 줄과 문서 줄만 합쳐진다 */
  assert.deepEqual(brief(sent.filter((r) => r.path === "/")), ["CLS:both:/:0"]);
  /* 두 번째 숨김(다시 보인 뒤)에는 문서 줄이 없다 — 합칠 것도 없다 */
  const again = l.flush(20_000);
  assert.ok(again.length > 0 && again.every((r) => r.scope === "route"));
  assert.deepEqual(mergeScopeTwins(again), again);
  assert.deepEqual(mergeScopeTwins([]), []);
});

test("[1256 · D2] 읽는 쪽 — both 는 화면 단위(CLS · INP)로도 문서 단위(LCP · FCP · TTFB)로도 센다 · 옛 규칙은 그대로", () => {
  for (const m of ["CLS", "INP", "LCP", "FCP", "TTFB"]) assert.equal(vitalRowUsable(m, "both"), true, m);
  assert.equal(vitalRowUsable("CLS", "route"), true);
  assert.equal(vitalRowUsable("CLS", "doc"), false);
  assert.equal(vitalRowUsable("LCP", "route"), false);
  assert.equal(vitalRowUsable("LCP", null), false);
  assert.equal(vitalRowUsable("FID", "both"), false, "모르는 지표는 세지 않는다");
  assert.match(code("app/admin/perf/page.tsx"), /const usable = humanRows\.filter\(\(r\) => vitalRowUsable\(r\.metric, r\.scope\)\);/);
});

test("[1256 · D2] 배선 — 리포터는 보내기 직전 합치고 · 수신부는 both 를 저장한다(모르는 값이면 NULL = 옛 표본이 된다)", () => {
  const rep = code("app/components/WebVitalsReporter.tsx");
  assert.match(rep, /const batch = mergeScopeTwins\(queue\);\s*queue = \[\];/);
  assert.match(rep, /scope: s\.scope,/);
  /* 걸쇠(문서당 한 번) · 리포터 한 곳 — 두 번 등록이 원인이 아니었다는 근거가 그대로인지 */
  assert.match(rep, /if \(w\.__nzVitalsWired\) return;/);
  assert.equal(code("app/layout.tsx").match(/<WebVitalsReporter \/>/g)?.length, 1);
  const route = code("app/api/metrics/web-vitals/route.ts");
  assert.match(route, /const VALID_SCOPES = new Set\(\["route", "doc", "both"\]\);/);
});

test("[1256 · D2] 마이그레이션 SQL — cwv_page_check 는 기준 줄 두 개만 바꾸고(각 한 번 · 이미 적용이면 건너뜀) · 주간 뷰는 문서 단위 · 지우는 문 없음", () => {
  const f = readdirSync(new URL("supabase/migrations/", ROOT)).find((n) => /^\d{14}_p1256_vitals_both_scope\.sql$/.test(n));
  assert.ok(f, "운영에 적용한 마이그레이션 파일(20261212084447)");
  const sql = raw(`supabase/migrations/${f}`);
  const body = sql.replace(/^\s*--.*$/gm, "");
  assert.match(body, /a_route constant text := \$q\$\(scope = 'route' and metric in \('CLS','INP'\)\)\$q\$;/);
  assert.match(body, /a_doc {3}constant text := \$q\$or \(scope = 'doc' {3}and metric = 'LCP'\)\$q\$;/);
  assert.match(body, /n_route constant text := \$q\$\(scope in \('route','both'\) and metric in \('CLS','INP'\)\)/);
  assert.match(body, /n_doc {3}constant text := \$q\$or \(scope in \('doc','both'\) and metric = 'LCP'\)\$q\$;/);
  assert.match(body, /if position\('\[1256 · D2\]' in d\) > 0 then/);
  assert.match(body, /raise exception '1256 · D2: 기준 줄이 정확히 한 번씩 있지 않다/);
  assert.match(body, /execute replace\(replace\(d, a_route, n_route\), a_doc, n_doc\);/);
  assert.match(body, /where created_at >= now\(\) - interval '84 days'\s*and scope is distinct from 'route'\s*group by 1, 2;/);
  assert.match(body, /revoke all on public\.web_vitals_weekly from anon, authenticated;\s*grant select on public\.web_vitals_weekly to service_role;/);
  assert.doesNotMatch(body, /\b(delete from|truncate|drop table|drop column)\b/i, "운영 행을 지우지 않는다");
});
