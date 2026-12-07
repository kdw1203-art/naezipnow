-- [1253 · A28] 새벽 일괄 작업을 한 창(05:30~05:56 KST)에 순서대로 · 수집 감시의 "평소 주기"를 묶음 적재에 휘둘리지 않게.
--
-- ── 왜 ────────────────────────────────────────────────────────────────
--   1) 시장 집계(market-agg-smoketest → refresh_market_aggregates_cron · 7일 3분 34초~3분 45초)가 08:00 KST,
--      출근 시간대에 MV 를 다시 계산했다(tx_band_landing_mv 42초 · map_facet_source 42초 · complex_tx_stats_base 25초 ·
--      map_price_point_mv 23초 · tx_band_complex_mv 19초 · complex_pair_mv 18초 · complex_sitemap_mv 13초).
--   2) 예전 04:00 KST 집계(market-aggregates-daily)가 빠진 뒤로, 집계를 읽는 갱신이 집계보다 먼저 돌았다 —
--      VACUUM ANALYZE 04:20 · 검색(지역) 04:45 · 검색(단지) · 임대수익 04:50 → 늘 하루 묵은 집계를 읽고,
--      VACUUM 은 갱신 전 MV 를 훑었다. 주간 지역 월별 전체 재계산은 일요일 한낮(12:20 KST).
--   3) ops.ingest_no_success_check 는 성공 간격의 중앙값을 "평소 주기"로 쓰는데, 묶음 적재(지역별 1~7분 간격 수십 행)가
--      중앙값을 0.04시간으로 끌어내려 molit 이 3시간만 조용해도 "실행 끊김" critical 이었다(7일 17건 · 회복 10건).
--
-- ── 무엇을 ─────────────────────────────────────────────────────────────
--   (KST) 05:30 집계 → 05:40 지역 월별(최근 4달) → [일] 05:42 지역 월별 전체(25달)
--         → 05:45 검색(지역) → 05:47 검색(단지) → 05:50 임대수익 → 05:55 VACUUM ANALYZE(갓 갱신한 MV 의 통계 · 가시성 지도)
--   실거래 적재(12-01~08): 앱 크론 09:40 KST · GitHub 수집 대부분 21~03시 → 05:30 집계가 담는 범위는 08:00 때와 같다
--   (06시에 끝난 GitHub 수집 8일 중 1일은 다음 날 집계로). 지역 화면 재검증(reb-ingest 09:50 KST)은 그대로 집계 뒤.
--   감시: 간격 60초 초과 → 600초 초과만 센다(12-08 실측) — molit 0.04 → 14.0시간 · redevelopment 6.6 → 9.1시간 ·
--   15분 주기(notification-outbox) 0.25시간 그대로 · 나머지 같음.
--
-- ── 되돌리기 ───────────────────────────────────────────────────────────
--   예전 일정(UTC): market-agg-smoketest '0 23 * * *' · market-region-monthly-daily '20 23 * * *' ·
--   market-region-monthly-full '20 3 * * 0' · search-area-refresh-daily '45 19 * * *' ·
--   search-complex-refresh-daily '50 19 * * *' · rent-yield-cache-refresh '50 19 * * *' · matview-warm-daily '20 19 * * *'
--   감시: 아래 do 블록의 v_old · v_new 를 맞바꿔 다시 돌린다.
--
-- [적용 2026-12-08 08:34 KST · 원장 20261207233350] 그날 08:00 집계(3분 45초) · 08:20 지역 월별(16초)이 끝난 뒤 — 그날 몫을 건너뛰지 않게.
-- 적용 직후 확인: 7개 예약 새 시각 · 감시 함수 SECURITY DEFINER 그대로 · 시험 실행(p_dry) 경보 목록 전과 같음(applyhome · 키/신청 대기 4종).
-- pg_cron 시각은 UTC(cron.timezone = GMT). 작업 번호 대신 이름으로 찾는다 — 없으면 아무 일도 없다.

select cron.alter_job(j.jobid, schedule := v.sched)
  from (values
    ('market-agg-smoketest',         '30 20 * * *'),
    ('market-region-monthly-daily',  '40 20 * * *'),
    ('market-region-monthly-full',   '42 20 * * 6'),
    ('search-area-refresh-daily',    '45 20 * * *'),
    ('search-complex-refresh-daily', '47 20 * * *'),
    ('rent-yield-cache-refresh',     '50 20 * * *'),
    ('matview-warm-daily',           '55 20 * * *')
  ) as v(jobname, sched)
  join cron.job j on j.jobname = v.jobname;

-- 감시 함수 본문은 저장소 밖에서 들어갔다(rebuild/README 의 ops 감시 객체) — 운영 정의에서 한 문구만 바꾼다.
do $$
declare
  v_fn  constant regprocedure := to_regprocedure('ops.ingest_no_success_check(boolean)');
  v_old constant text := 'where gap_s > 60';
  v_new constant text := 'where gap_s > 600';
  v_def text;
begin
  if v_fn is null then
    raise notice 'ops.ingest_no_success_check(boolean) 없음 — 건너뜀';
    return;
  end if;
  v_def := pg_get_functiondef(v_fn);
  if position(v_new in v_def) > 0 then
    return;  -- 이미 바뀜
  end if;
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception '"%" 가 정확히 한 번 있어야 한다', v_old;
  end if;
  execute replace(v_def, v_old, v_new);
end $$;
