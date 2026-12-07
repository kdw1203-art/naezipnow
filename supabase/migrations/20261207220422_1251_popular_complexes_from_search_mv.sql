-- [1251 · 5] 지도 "인기 단지" + 조건 필터(popular_complexes · 13인자)를 하루 1번 미리 합친 표에서 거른다.
--
-- 운영 실측(2026-12-07 · pg_stat_statements 02:39 UTC 이후, 읽기 전용): 이 RPC 가 DB 시간 1위 —
--   21회 · 평균 1,671ms · 최대 4,229ms (제안 1251-5: 평균 1.5초 · 최대 4.7초).
-- 왜 느린가(운영 정의 그대로 읽음): 부를 때마다
--   complex_geocode(42,322행 · 위치) ⨝ complex_tx_stats(뷰 = complex_tx_stats_base MV ⨝ market_agg.complex_spec_resolved MV · 실거래·대장)
--   ⟕ complex_engagement(조회수) ON e.complex_id = public.complex_id(g.region_name, g.complex_name)
-- 을 새로 합친다. 마지막 조인 키는 행마다 base64 를 계산하는 함수라 인덱스를 못 타고, 전국(범위 없음) 호출은 4만 2천 행을
-- 다 합친 뒤 점수로 정렬한다. complex_engagement 는 지금 0행이다(실측) — 조회수 가중은 이름만 있고 값은 늘 0.
--
-- 고친 것: 같은 값을 이미 하루 1번 미리 합쳐 두는 market_agg.search_complex_mv(20261001060232 · 단지 한 줄에
-- complex_id · 이름 · 6개월/누적 매매 · 평균가 · 면적 · 준공 · 세대수 · 좌표(geocode status='ok' 만))를 읽는다.
--   · 갱신: pg_cron 'search-complex-refresh-daily' 19:50 UTC = 새벽 04:50 KST(밤 창 02~05시 안) · CONCURRENTLY(유니크 키 있음).
--   · 같은 결과 규칙: 좌표 있음(= geocode ok) · 실거래 집계가 있는 단지만 · 필터 의미(null = 조건 없음) · 정렬(점수 → 누적 매매 → 이름) ·
--     상한 50 · 반환 열과 순서 그대로(CREATE OR REPLACE 로 바뀌는 건 몸통뿐).
--   · 조회수(complex_engagement)는 계속 그 자리에서 잇는다 — 이제 미리 계산된 complex_id 끼리라 인덱스 조인이다(표가 비어 있어도 같은 답).
--   · 달라지는 점: 새로 좌표를 얻은 단지가 인기 목록에 들어오는 때가 "즉시"에서 "다음 새벽 갱신 뒤"로 — 실거래 집계(MV)도 원래 하루 1번이다.
-- 좌표 범위 인덱스는 따로(20261207100400 · CONCURRENTLY · execute_sql 로 적용 — 원장 행 없음). 그 전에도 이 함수는 맞게 돈다(25MB MV 순차 읽기 · 조인·base64 없음).
--
-- 적용 뒤 확인(ANALYZE 없이):
--   explain select * from public.popular_complexes(37.4, 37.7, 126.8, 127.2, 10);
--   → market_agg.search_complex_mv 만 읽는다(complex_geocode · complex_tx_stats_base · complex_spec_resolved 조인 없음).
-- 권한: 예전과 같다(service_role 만 — app/api/map/popular 는 서버 읽기 클라이언트). 잠금: 함수 교체뿐(표 잠금 없음).

create or replace function public.popular_complexes(
  p_min_lat double precision default null::double precision,
  p_max_lat double precision default null::double precision,
  p_min_lng double precision default null::double precision,
  p_max_lng double precision default null::double precision,
  p_limit integer default 20,
  p_price_min bigint default null::bigint,
  p_price_max bigint default null::bigint,
  p_area_min numeric default null::numeric,
  p_area_max numeric default null::numeric,
  p_year_min integer default null::integer,
  p_year_max integer default null::integer,
  p_hh_min integer default null::integer,
  p_hh_max integer default null::integer)
returns table(complex_id text, region_name text, complex_name text, lat double precision, lng double precision,
              trade_count bigint, recent_trade_count bigint, view_count bigint, score numeric,
              avg_price_manwon numeric, avg_area_m2 numeric, build_year integer, households integer)
language sql
stable
security definer
set search_path to 'public', 'market_agg', 'pg_temp'
as $function$
  select m.complex_id, m.region_name, m.complex_name, m.lat::double precision, m.lng::double precision,
         coalesce(m.trade_count, 0)::bigint, coalesce(m.recent_trade_count, 0)::bigint, coalesce(e.view_count, 0)::bigint,
         (coalesce(m.recent_trade_count, 0) * 1.0 + coalesce(e.view_count, 0) * 0.3)::numeric,
         m.avg_price_manwon::numeric, m.avg_area_m2::numeric, m.build_year::integer, m.households::integer
    from market_agg.search_complex_mv m
    left join public.complex_engagement e on e.complex_id = m.complex_id
   where m.lat is not null and m.lng is not null
     and (p_min_lat is null or m.lat between p_min_lat and p_max_lat)
     and (p_min_lng is null or m.lng between p_min_lng and p_max_lng)
     and (p_price_min is null or m.avg_price_manwon >= p_price_min) and (p_price_max is null or m.avg_price_manwon <= p_price_max)
     and (p_area_min is null or m.avg_area_m2 >= p_area_min) and (p_area_max is null or m.avg_area_m2 <= p_area_max)
     and (p_year_min is null or m.build_year >= p_year_min) and (p_year_max is null or m.build_year <= p_year_max)
     and (p_hh_min is null or m.households >= p_hh_min) and (p_hh_max is null or m.households <= p_hh_max)
   order by 9 desc, m.trade_count desc, m.complex_name
   limit greatest(1, least(50, coalesce(p_limit, 20)));
$function$;

revoke all on function public.popular_complexes(double precision, double precision, double precision, double precision, integer, bigint, bigint, numeric, numeric, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.popular_complexes(double precision, double precision, double precision, double precision, integer, bigint, bigint, numeric, numeric, integer, integer, integer, integer) to service_role;
