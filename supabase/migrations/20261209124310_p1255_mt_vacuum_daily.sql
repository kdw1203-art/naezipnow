-- [1255 · B] market_transactions(413만 행 · 표 2.0GB · 색인 1.9GB) 가시성 지도 — 색인만 읽어도 될 조회가 표까지 다녀온다.
--
-- ── 왜 ────────────────────────────────────────────────────────────────
--   운영 12-09 13:3x KST: 259,007쪽 중 가시성 지도에 "모두 보임"으로 찍힌 쪽 178,066(69%) — 31%(약 8.1만 쪽)가 비어 있다.
--   12-08 주간 신고가 조회는 색인 35.8만 칸 중 27.6만 칸을 이 때문에 표에서 다시 읽었다(20261208092754 주석).
--   자동 VACUUM 은 이 표에서 한 번도 돌지 않았다(last_autovacuum 없음 · 12-07 재시작 뒤 통계). 이 표는 삽입이 대부분인데
--   삽입 기준 문턱이 기본 1,000 + 20%(약 82.6만 행)라, 평일 삽입(12-03~09 하루 0.04~1.8만 행)으로는 영영 넘지 못하고
--   가끔 오는 대량 백필(12-01 50.9만 · 12-02 45.0만)도 한 번에 넘지 못한다.
--
-- ── 무엇을 ─────────────────────────────────────────────────────────────
--   1) 삽입 기준 자동 VACUUM 문턱을 1%(약 4.2만 행)로 — 백필이 들어온 날 그 뒤에 알아서 돈다(자동 VACUUM 은 속도 조절이 걸려 있다).
--   2) 매일 05:20 KST(20:20 UTC) VACUUM (ANALYZE) — GitHub 실거래 수집(대부분 21~03시)이 끝난 뒤, 05:30 집계 창
--      (20261207233350_p1253_a28_batch_window) 바로 앞. 집계 · 검색 MV 갱신이 이 표를 색인만으로 읽게 된다.
--      이미 "모두 보임"인 쪽은 건너뛰므로 평소에는 몇 초다. 첫 밤(12-10 05:20)만 밀린 8.1만 쪽(약 630MB)을 훑는다.
--   예약은 이름으로 다시 만든다(있으면 지우고 다시) — 몇 번 적용해도 같다.
--
-- ── 되돌리기 ───────────────────────────────────────────────────────────
--   alter table public.market_transactions reset (autovacuum_vacuum_insert_scale_factor);
--   select cron.unschedule('market-transactions-vacuum-daily');
alter table public.market_transactions set (autovacuum_vacuum_insert_scale_factor = 0.01);

select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'market-transactions-vacuum-daily';
select cron.schedule('market-transactions-vacuum-daily', '20 20 * * *', 'VACUUM (ANALYZE) public.market_transactions');
