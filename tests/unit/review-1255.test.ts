/* [1255] 1254 후속 — 적재 경보 회복 구분(A) · 실거래 표 정리 설정(B) · 다중 표기 지역 요약(D).
 * 순수 함수는 실제 코드를 부르고, 수신부 · 마이그레이션은 소스 문자열로 잠근다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitIngestErrors, type IngestLogSummaryRow } from "../../lib/admin/data-health-extras";

const ROOT = new URL("../../", import.meta.url);
const raw = (p: string) => readFileSync(new URL(p, ROOT), "utf8");
const code = (p: string) => raw(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const row = (source: string, error: number, lastStatus: string | null): IngestLogSummaryRow => ({
  source,
  ok: 1,
  skipped: 0,
  error,
  lastMessage: null,
  lastError: error ? `${source} 실패` : null,
  lastStatus,
});

/* ── A · 적재 오류 경보: 마지막이 오류인 소스만 ─────────────────────────── */

test("[1255 · A] 오류 뒤 성공한 소스는 회복 — 경보하지 않는다(운영 12-09 청약홈)", () => {
  const { failing, recovered } = splitIngestErrors([
    row("kosis", 2, "error"),
    row("applyhome", 1, "ok"),
    row("molit", 0, "ok"),
    row("supply", 1, "skipped"),
  ]);
  assert.deepEqual(failing.map((r) => r.source), ["kosis"]);
  assert.deepEqual(recovered.map((r) => r.source), ["applyhome", "supply"]);
});

test("[1255 · A] 마지막 상태를 모르면(옛 요약) 예전처럼 경보한다", () => {
  const { failing, recovered } = splitIngestErrors([row("x", 1, null)]);
  assert.equal(failing.length, 1);
  assert.equal(recovered.length, 0);
});

test("[1255 · A] 요약은 최신순으로 읽어 소스마다 처음 본 행을 마지막 상태로 둔다 · 경보는 회복을 가른다", () => {
  const src = code("lib/admin/data-health-extras.ts");
  assert.match(src, /\.order\("created_at", \{ ascending: false \}\)/);
  assert.match(src, /if \(row\.lastStatus == null\) row\.lastStatus = status \|\| null;/);
  const route = code("app/api/cron/freshness-watch/route.ts");
  assert.match(route, /const \{ failing, recovered \} = splitIngestErrors\(ingest\);/);
  assert.match(route, /recovered: recovered\.map/);
});

/* ── B · 실거래 표 가시성 지도 ──────────────────────────────────────────── */

test("[1255 · B] market_transactions — 삽입 문턱 1% · 매일 05:20 KST(20:20 UTC) VACUUM (ANALYZE) · 이름으로 다시 만든다", () => {
  const sql = raw("supabase/migrations/20261209124310_p1255_mt_vacuum_daily.sql");
  assert.match(sql, /alter table public\.market_transactions set \(autovacuum_vacuum_insert_scale_factor = 0\.01\);/);
  assert.match(sql, /select cron\.unschedule\(j\.jobid\) from cron\.job j where j\.jobname = 'market-transactions-vacuum-daily';/);
  assert.match(sql, /cron\.schedule\('market-transactions-vacuum-daily', '20 20 \* \* \*', 'VACUUM \(ANALYZE\) public\.market_transactions'\)/);
  /* 05:30 집계 창(20:30 UTC)보다 앞이어야 집계 MV 가 갓 정리된 표를 읽는다 */
  const batch = raw("supabase/migrations/20261207233350_p1253_a28_batch_window.sql");
  assert.match(batch, /\('market-agg-smoketest',\s*'30 20 \* \* \*'\)/);
});

/* ── D · 다중 표기 지역(부천) 곁다리 요약 ─────────────────────────────── */

test("[1255 · D] 계산 규칙은 ops.region_side_row 하나 — 갱신은 표기마다, RPC 는 행이 둘 이상이면 합쳐서 한 행", () => {
  const sql = raw("supabase/migrations/20261209124707_p1255_side_summary_multi_names.sql");
  assert.match(sql, /create or replace function ops\.region_side_row\(p_names text\[\], p_from text\)/);
  assert.match(sql, /x\.region_name = any\(p_names\) and x\.transaction_type = 'rent'/);
  assert.match(sql, /y\.region_name = any\(p_names\) and y\.transaction_type = 'trade'/);
  assert.match(sql, /cross join lateral ops\.region_side_row\(array\[g\.region_name\], v_from\) s/);
  assert.match(sql, /when \(select count\(\*\) from hit\) > 1 then/);
  assert.match(sql, /from ops\.region_side_row\(array\(select h\.region_name from hit h\), \(select from_ym from win\)\) m/);
  /* 권한: 새 함수는 소유자만 · RPC 는 서비스 키만 */
  assert.match(sql, /revoke all on function ops\.region_side_row\(text\[\], text\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.region_side_summary\(text\[\], text\) to service_role;/);
  assert.doesNotMatch(sql, /grant execute on function [^;]* to (anon|authenticated)/);
});

/* ── F · 홈 첫 칸 제목 자리 = 홈에 추가 단추 ─────────────────────────────── */

test("[1255 · F] 홈 첫 칸 — 보이는 '임장노트' 제목 대신 홈에 추가 단추 · 아래 띠는 없다(같은 칸 둘 X)", () => {
  const page = code("app/page.tsx");
  assert.match(page, /<h2 id="home-note-h" className="sr-only">임장노트<\/h2>\s*<HomeInstall \/>/);
  assert.equal(page.match(/<HomeInstall \/>/g)?.length, 1);
  /* 단추는 설치할 수 있을 때만 그려진다 — 줄 높이를 단추 높이(h-9)로 미리 잡아 뜰 때 아래가 밀리지 않게 */
  assert.match(page, /className="page-head flex min-h-9 items-center justify-between gap-2 px-1"/);
  const btn = code("app/components/home/HomeInstall.tsx");
  assert.match(btn, /className="press inline-flex h-9 items-center/);
  assert.match(btn, /홈에 추가/);
  assert.match(btn, /requestIosInstallHint\(\);/);
  assert.match(btn, /이 앱에서는 안 됨 · 사파리 · 크롬에서 열기/);
});
