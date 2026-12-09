-- [1255 · D] 지역 곁다리 요약 — 후보 표기가 여럿인 지역(부천: 소사구 · 원미구 · 오정구)도 RPC 한 번으로.
--
-- ── 왜 ────────────────────────────────────────────────────────────────
--   20261208114734_p1254_region_side_summary 는 표기(region_name)마다 한 행을 미리 계산한다. 중앙값은 행끼리 합칠 수 없어서,
--   후보 표기 가운데 둘 이상에 행이 있는 지역(카탈로그 109곳 중 부천 하나)은 앱이 예전 실시간 조회(PostgREST 5~10번 · JS 중앙값)로
--   물러섰다 — 1254 가 고친 "곁다리 조회 실패"가 그 지역에는 그대로 남았다.
--
-- ── 무엇을 ─────────────────────────────────────────────────────────────
--   1) 계산 규칙을 함수 하나(ops.region_side_row(표기 배열, 첫 달))로 모은다 — 갱신(표기마다)과 RPC(여러 표기 합산)가 같은 규칙을 쓴다.
--      규칙은 20261208114734 와 글자 그대로 같다(필터 · 반올림 floor(x + 0.5) · 면적대 경계 · 5건 미만 면적대 제외).
--   2) public.region_side_summary: 요약표에 행이 있는 후보 표기가 둘 이상이면, 그 표기들을 합쳐 그 자리에서 한 행을 계산해 돌려준다
--      (창은 요약표와 같은 첫 달). 앱(lib/market/region-side-summary-view pickSideSummaryRow)은 행이 하나면 쓰므로 바꿀 것이 없다.
--      부천 운영 실측(12-09 · EXPLAIN ANALYZE): 전월세 1,515행 · 매매 1,153행 · 디스크를 읽어도 56.6ms — 색인만 읽는 두 범위 조회.
--   3) ops.refresh_region_side_summary 는 같은 함수를 표기마다 부른다.
--   적용 뒤 확인(12-09 21:48 KST): 기존 요약 252곳 전부 새 함수 결과와 같음(행 수 · 중앙값 · 면적대) · 갱신 0.57초 · 252행 ·
--   부천 RPC 한 행("부천 소사구 + 부천 오정구 + 부천 원미구" 전월세 1,515 = 378 + 918 + 219 · 매매 1,153 = 392 + 664 + 97) · 울주 한 행 그대로.
--
-- ── 되돌리기 ───────────────────────────────────────────────────────────
--   20261208114734 의 refresh_region_side_summary · region_side_summary 본문을 다시 적용하고 drop function ops.region_side_row(text[], text).

create or replace function ops.region_side_row(p_names text[], p_from text)
returns table (
  rent_rows int, jeonse_count int, jeonse_med bigint, j5985_count int, j5985_med bigint,
  wolse_count int, wolse_dep_med bigint, wolse_mon_med bigint, trade_rows int, bands jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
  select r.rent_rows, r.jeonse_count, r.jeonse_med, r.j5985_count, r.j5985_med,
    r.wolse_count, r.wolse_dep_med, r.wolse_mon_med, t.trade_rows, coalesce(t.bands, '[]'::jsonb)
  from (
    select count(*)::int rent_rows,
      count(*) filter (where s.dep > 0 and s.mon <= 0)::int jeonse_count,
      floor(percentile_cont(0.5) within group (order by s.dep) filter (where s.dep > 0 and s.mon <= 0) + 0.5)::bigint jeonse_med,
      count(*) filter (where s.dep > 0 and s.mon <= 0 and s.area_m2 >= 59 and s.area_m2 <= 85)::int j5985_count,
      floor(percentile_cont(0.5) within group (order by s.dep)
        filter (where s.dep > 0 and s.mon <= 0 and s.area_m2 >= 59 and s.area_m2 <= 85) + 0.5)::bigint j5985_med,
      count(*) filter (where s.dep > 0 and s.mon > 0)::int wolse_count,
      floor(percentile_cont(0.5) within group (order by s.dep) filter (where s.dep > 0 and s.mon > 0) + 0.5)::bigint wolse_dep_med,
      floor(percentile_cont(0.5) within group (order by s.mon) filter (where s.dep > 0 and s.mon > 0) + 0.5)::bigint wolse_mon_med
    from (
      select x.deposit_krw::float8 dep, coalesce(x.monthly_rent_krw, 0)::float8 mon, x.area_m2
      from public.market_transactions x
      where x.region_name = any(p_names) and x.transaction_type = 'rent' and x.is_cancelled = false
        and x.deposit_krw is not null and x.contract_ym >= p_from and x.property_type = 'apartment'
    ) s
  ) r
  cross join (
    with tr as (
      select y.deal_amount_krw::float8 p, y.area_m2::float8 a
      from public.market_transactions y
      where y.region_name = any(p_names) and y.transaction_type = 'trade' and y.property_type = 'apartment'
        and y.is_cancelled = false and y.deal_amount_krw is not null and y.area_m2 is not null and y.contract_ym >= p_from
    )
    select (select count(*)::int from tr) trade_rows,
      (select jsonb_agg(jsonb_build_object('key', b.band, 'count', b.c, 'median_krw', b.med, 'median_per_pyeong_krw', b.med_ppy)
                order by array_position(array['lt60', 'b6085', 'b85102', 'gte102'], b.band))
         from (
           select z.band, count(*)::int c,
             floor(percentile_cont(0.5) within group (order by z.p) + 0.5)::bigint med,
             floor(percentile_cont(0.5) within group (order by z.ppy) + 0.5)::bigint med_ppy
           from (
             select tr.p, floor(tr.p / (tr.a / 3.305785) + 0.5) ppy,
               case when tr.a < 60 then 'lt60' when tr.a < 85.001 then 'b6085' when tr.a < 102 then 'b85102' else 'gte102' end band
             from tr where tr.p > 0 and tr.a > 0
           ) z
           group by z.band
         ) b
         where b.c >= 5) bands
  ) t;
$$;
revoke all on function ops.region_side_row(text[], text) from public, anon, authenticated;

create or replace function ops.refresh_region_side_summary()
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  n int;
  v_kst timestamp := now() at time zone 'Asia/Seoul';
  v_to text := to_char(v_kst, 'YYYYMM');
  v_from text := to_char(date_trunc('month', v_kst) - interval '2 months', 'YYYYMM');
begin
  delete from ops.region_side_summary;

  -- 지역 표기 목록 — 두 부분 색인(전월세 · 매매)의 앞 키(region_name)를 건너뛰며 훑는다(20261208114734 와 같다).
  insert into ops.region_side_summary (region_name, from_ym, to_ym, rent_rows, jeonse_count, jeonse_median_krw,
    jeonse_5985_count, jeonse_5985_median_krw, wolse_count, wolse_deposit_median_krw, wolse_monthly_median_krw,
    trade_rows, bands, computed_at)
  with recursive rn as (
    (select x.region_name from public.market_transactions x
      where x.transaction_type = 'rent' and x.is_cancelled = false and x.deposit_krw is not null
      order by x.region_name limit 1)
    union all
    select (select x.region_name from public.market_transactions x
            where x.transaction_type = 'rent' and x.is_cancelled = false and x.deposit_krw is not null and x.region_name > rn.region_name
            order by x.region_name limit 1)
    from rn where rn.region_name is not null
  ), tn as (
    (select y.region_name from public.market_transactions y
      where y.deal_amount_krw is not null and y.is_cancelled = false
      order by y.region_name limit 1)
    union all
    select (select y.region_name from public.market_transactions y
            where y.deal_amount_krw is not null and y.is_cancelled = false and y.region_name > tn.region_name
            order by y.region_name limit 1)
    from tn where tn.region_name is not null
  )
  select g.region_name, v_from, v_to, s.rent_rows, s.jeonse_count, s.jeonse_med, s.j5985_count, s.j5985_med,
    s.wolse_count, s.wolse_dep_med, s.wolse_mon_med, s.trade_rows, s.bands, now()
  from (select region_name from rn where region_name is not null
        union select region_name from tn where region_name is not null) g
  cross join lateral ops.region_side_row(array[g.region_name], v_from) s
  where s.rent_rows > 0 or s.trade_rows > 0;

  select count(*) into n from ops.region_side_summary;
  return n;
end $$;
revoke all on function ops.refresh_region_side_summary() from public, anon, authenticated;

create or replace function public.region_side_summary(p_names text[], p_rent_from_ym text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with hit as (
    select s.* from ops.region_side_summary s where s.region_name = any(p_names)
  ), win as (
    select max(s.computed_at) computed_at, min(s.from_ym) from_ym, max(s.to_ym) to_ym from ops.region_side_summary s
  )
  select jsonb_build_object(
    'computed_at', (select computed_at from win),
    'from_ym', (select from_ym from win),
    'to_ym', (select to_ym from win),
    'rows', case
      when (select count(*) from hit) > 1 then (
        -- 행이 있는 표기가 둘 이상 — 그 표기들을 합쳐 같은 규칙으로 지금 계산한 한 행(중앙값은 행끼리 합칠 수 없다)
        select jsonb_build_array(jsonb_build_object(
          'region_name', (select string_agg(h.region_name, ' + ' order by h.region_name) from hit h),
          'rent_rows', m.rent_rows, 'jeonse_count', m.jeonse_count, 'jeonse_median_krw', m.jeonse_med,
          'jeonse_5985_count', m.j5985_count, 'jeonse_5985_median_krw', m.j5985_med,
          'wolse_count', m.wolse_count, 'wolse_deposit_median_krw', m.wolse_dep_med, 'wolse_monthly_median_krw', m.wolse_mon_med,
          'trade_rows', m.trade_rows, 'bands', m.bands))
        from ops.region_side_row(array(select h.region_name from hit h), (select from_ym from win)) m)
      else coalesce((select jsonb_agg(to_jsonb(h) - 'from_ym' - 'to_ym' - 'computed_at') from hit h), '[]'::jsonb)
    end,
    'rent_monthly', coalesce((select jsonb_agg(jsonb_build_object('month', m.month, 'count', m.c) order by m.month)
                              from (select mrm.month, sum(mrm.transaction_count)::bigint c
                                    from public.market_region_monthly mrm
                                    where mrm.region_name = any(p_names) and mrm.deal_type = 'rent'
                                      and mrm.property_type = 'apartment' and mrm.month >= p_rent_from_ym
                                    group by mrm.month) m), '[]'::jsonb)
  );
$$;
revoke all on function public.region_side_summary(text[], text) from public, anon, authenticated;
grant execute on function public.region_side_summary(text[], text) to service_role;
