-- [1254 · 2] 지역 화면(/region/[id]) 곁다리 — 전월세 스냅샷(lib/market/rent.ts) · 평형대별 시세(lib/market/area-bands-lite.ts)를
-- 지역(region_name)마다 미리 계산해 둔다. 지역 실거래 카드(ops.region_deal_cards)와 같은 꼴: ops 표 → ops.refresh_* → public RPC.
--
-- 왜: 운영 "[/region/ulsan-ulju] 곁다리 섹션 7개 중 5개 조회 실패" · "[rent] 월별 집계 조회 실패(busan-gijang)" · "[area-bands] 조회 실패
-- (ulsan-ulju)". 질의 하나하나는 빠르다(울주군 면적대 한 쪽 6.7ms · 동탄구 전월세 한 달 0.6ms · 평택 면적대 한 쪽 차갑게 105ms) — 몰릴 때
-- 8초 공유 예산을 같이 쓰는 곁다리 13개 가운데 이 둘이 렌더 한 번에 PostgREST 요청 5~10개(달별 3 + 넘치면 정렬 재읽기 · 면적대 쪽
-- 1~4개 직렬)와 원본 행 최대 8,000줄(동탄구 전월세 2,145 · 평택 매매 1,293)을 끌어와 JS 로 중앙값을 냈다. 이제 렌더당 RPC 한 번(~1KB).
--
-- 규칙은 앱 계산과 같다(같은 필터 · 같은 반올림 — Math.round(x) = floor(x + 0.5) · 짝수 표본 중앙값 = 가운데 둘 평균):
--   · 창: 이번 달(KST) 포함 3개 캘린더 월(contract_ym >= 그 첫 달 — 앱의 ymMonthsBefore(currentYm(), 2) 와 같은 달)
--   · 전월세: rent · 해제 아님 · 아파트 · 보증금 있음. 보증금 > 0 만 세고, 월세 > 0 이면 월세 · 아니면 전세. 59~85㎡ 전세 따로.
--   · 매매: trade · 해제 아님 · 아파트 · 금액 · 면적 있음. 면적대 [0,60) [60,85.001) [85.001,102) [102,∞) · 5건 미만 면적대는 뺀다.
--   · 앱은 표본을 4,000행에서 잘랐다 — 여기선 자르지 않는다(sampleTruncated 없음 · 표본 수가 곧 신고 수).
-- 같은 화면의 12개월 전월세 건수는 market_region_monthly(매일 20:40 갱신)에서 RPC 안에서 그대로 읽는다(요약에 복사하면 하루 늦는다).
--
-- 갱신은 있는 크론에 얹는다 — region-deal-cards-refresh(매시 :27 · ops.deal_cards_due: 새 아파트 실거래 적재 뒤 · 3시간 간격 · 26시간
-- 안전망). 지역마다 (region_name, contract_ym) 색인 범위만 읽는다(LATERAL) — 전 지역 한 번에 훑는 꼴은 색인 전체를 읽어 21초(디스크
-- 7.8만 블록)였고, 지역별은 차갑게 1.3초 · 따뜻하게 0.2초였다. 실패해도 카드 갱신은 남는다(하위 트랜잭션).
-- 앱은 요약이 이번 창으로 · 30시간 안에 계산됐고 후보 표기 중 하나에만 행이 있을 때만 쓴다 — 아니면 예전 실시간 조회.

create table if not exists ops.region_side_summary (
  region_name text primary key,
  from_ym text not null,                 -- 표본 첫 달(KST 이번 달 포함 3개월)
  to_ym text not null,                   -- 이번 달(KST)
  rent_rows int not null,                -- 전월세 표본 행(보증금 있음) — rent.ts sampleCount
  jeonse_count int not null,
  jeonse_median_krw bigint,
  jeonse_5985_count int not null,
  jeonse_5985_median_krw bigint,
  wolse_count int not null,
  wolse_deposit_median_krw bigint,
  wolse_monthly_median_krw bigint,
  trade_rows int not null,               -- 매매 표본 행(금액 · 면적 있음) — area-bands-lite sampleCount
  bands jsonb not null default '[]'::jsonb, -- [{key, count, median_krw, median_per_pyeong_krw}] 면적대 순 · 5건 이상만
  computed_at timestamptz not null default now()
);
revoke all on ops.region_side_summary from public, anon, authenticated;

create or replace function ops.refresh_region_side_summary()
returns int
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  n int;
  v_kst timestamp := now() at time zone 'Asia/Seoul';
  v_to text := to_char(v_kst, 'YYYYMM');
  v_from text := to_char(date_trunc('month', v_kst) - interval '2 months', 'YYYYMM');
begin
  delete from ops.region_side_summary;

  -- 지역 표기 목록 — 두 부분 색인(전월세 · 매매)의 앞 키(region_name)를 건너뛰며 훑는다(표기마다 색인 한 번 내려가기 · 254곳 0.5초).
  -- market_region_monthly 의 표기는 137곳이 실거래 표기와 달라("가평군" 등) 목록으로 쓰지 않는다.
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
  select g.region_name, v_from, v_to, r.rent_rows, r.jeonse_count, r.jeonse_med, r.j5985_count, r.j5985_med,
    r.wolse_count, r.wolse_dep_med, r.wolse_mon_med, t.trade_rows, coalesce(t.bands, '[]'::jsonb), now()
  from (select region_name from rn where region_name is not null
        union select region_name from tn where region_name is not null) g
  cross join lateral (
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
      where x.region_name = g.region_name and x.transaction_type = 'rent' and x.is_cancelled = false
        and x.deposit_krw is not null and x.contract_ym >= v_from and x.property_type = 'apartment'
    ) s
  ) r
  cross join lateral (
    with tr as (
      select y.deal_amount_krw::float8 p, y.area_m2::float8 a
      from public.market_transactions y
      where y.region_name = g.region_name and y.transaction_type = 'trade' and y.property_type = 'apartment'
        and y.is_cancelled = false and y.deal_amount_krw is not null and y.area_m2 is not null and y.contract_ym >= v_from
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
  ) t
  where r.rent_rows > 0 or t.trade_rows > 0;

  select count(*) into n from ops.region_side_summary;
  return n;
end $$;
revoke all on function ops.refresh_region_side_summary() from public, anon, authenticated;

-- 화면 한 번 = 이 RPC 한 번. 후보 표기(p_names) 각각의 요약 행 + 12개월 전월세 건수(market_region_monthly 그대로 · 달마다 합).
-- 앱(lib/market/region-side-summary)은 서비스 키로만 부른다 — anon · authenticated 에는 열지 않는다.
create or replace function public.region_side_summary(p_names text[], p_rent_from_ym text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'computed_at', (select max(s.computed_at) from ops.region_side_summary s),
    'from_ym', (select min(s.from_ym) from ops.region_side_summary s),
    'to_ym', (select max(s.to_ym) from ops.region_side_summary s),
    'rows', coalesce((select jsonb_agg(to_jsonb(s) - 'from_ym' - 'to_ym' - 'computed_at')
                      from ops.region_side_summary s where s.region_name = any(p_names)), '[]'::jsonb),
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

-- 있는 크론(region-deal-cards-refresh · 매시 :27)에 얹는다 — 같은 문(ops.deal_cards_due) · 요약 갱신이 실패해도 카드 갱신은 남긴다.
create or replace function ops.refresh_region_deal_cards_if_due()
returns text
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  v text := 'skipped';
begin
  if ops.deal_cards_due((select max(computed_at) from ops.region_deal_cards)) then
    perform ops.refresh_region_deal_cards();
    v := 'refreshed';
  end if;
  if ops.deal_cards_due((select max(computed_at) from ops.region_side_summary)) then
    begin
      perform ops.refresh_region_side_summary();
      v := v || ' · side refreshed';
    exception when others or query_canceled then
      raise warning '[1254] refresh_region_side_summary 실패 — 지역 화면은 실시간 조회로 물러선다: %', sqlerrm;
      v := v || ' · side failed';
    end;
  end if;
  return v;
end $$;
revoke all on function ops.refresh_region_deal_cards_if_due() from public, anon, authenticated;

-- 처음 한 번 채운다(다음부터는 크론)
select ops.refresh_region_side_summary();
