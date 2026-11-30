-- [1224] 오늘의 실거래 카드(소유자 2026-11-30 참고 화면 "탭 + 2열 카드") — 거래 많은 · 최근 실거래 · 신고가.
-- 단지마다 직전 거래 · 이전 최고가 · 지난달 가운데 값을 실거래 원장에서 세는 집계가 운영 실측 12초라
-- 화면이 볼 때마다 돌릴 수 없다 → 캐시 표 + 6시간마다 새로 고침(전월세 수익률 캐시 1210 과 같은 꼴).
-- 지어내지 않는다: 비교 값이 없으면 null(화면은 그 줄을 그리지 않는다).

create table if not exists ops.home_deal_cards (
  kind text not null,                 -- 'busy' | 'latest' | 'new_high'
  rank int not null,
  region_name text not null,
  complex_name text not null,
  area_m2 numeric,
  floor int,
  price_krw bigint not null,
  contract_ym text not null,
  contract_day int,
  prev_price_krw bigint,              -- 같은 단지 · 같은 평형(±1.5㎡)의 바로 앞 거래
  prev_max_krw bigint,                -- 같은 단지 · 같은 평형의 이전 최고가(2022-01 이후)
  month_median_krw bigint,            -- 같은 단지 · 같은 평형의 그 앞달 가운데 값
  trades_30d int,                     -- 그 단지 최근 30일 거래 수
  computed_at timestamptz not null default now(),
  primary key (kind, rank)
);
revoke all on ops.home_deal_cards from public, anon, authenticated;

/* [1224] 같은 이름 다른 단지(창원 성산구 "대동" — 상남동 · 대방동 · 사파동)를 하나로 묶지 않게 단지 열쇠 = 지역 + 이름 + 주소(지번) · 이상치(앞 6개월 가운데 값 ±30% 밖) 제외 */
create or replace function ops.refresh_home_deal_cards()
returns int
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  n int;
  d30 text := to_char(now() - interval '30 days', 'YYYYMMDD');
  d14 text := to_char(now() - interval '14 days', 'YYYYMMDD');
begin
  set local statement_timeout = '180s';

  create temp table _base on commit drop as
  select t.region_name, t.complex_name, coalesce(t.address, '') addr, t.area_m2, t.floor, t.deal_amount_krw p, t.contract_ym, t.contract_day,
         t.contract_ym || lpad(coalesce(t.contract_day, 1)::text, 2, '0') d, t.collected_at
  from public.market_transactions t
  where t.transaction_type = 'trade' and t.property_type = 'apartment' and t.is_cancelled = false
    and t.deal_amount_krw > 0 and t.area_m2 > 0
    and coalesce(t.raw->>'dealingGbn', '') <> '직거래'   -- 직거래(가족 간 · 특수 거래)는 카드에서 뺀다
    and t.contract_ym >= left(d30, 6)
    and t.contract_ym || lpad(coalesce(t.contract_day, 1)::text, 2, '0') >= d30;

  create temp table _busy on commit drop as
  select region_name, complex_name, addr, count(*)::int c from _base group by 1, 2, 3;

  -- 후보: 최근 14일 거래 전부 + 거래 많은 단지(상위 40)의 가장 최근 거래
  create temp table _cand on commit drop as
  select b.* from _base b where b.d >= d14
  union
  select x.region_name, x.complex_name, x.addr, x.area_m2, x.floor, x.p, x.contract_ym, x.contract_day, x.d, x.collected_at
  from (select b.*, row_number() over (partition by b.region_name, b.complex_name, b.addr order by b.d desc, b.p desc) rn
        from _base b join (select * from _busy order by c desc limit 40) k using (region_name, complex_name, addr)) x
  where x.rn = 1;

  create temp table _m on commit drop as
  select c.*, k.c trades_30d,
    (select h.deal_amount_krw from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym >= '202201' and h.deal_amount_krw > 0
        and (h.contract_ym, coalesce(h.contract_day, 0)) < (c.contract_ym, coalesce(c.contract_day, 0))
      order by h.contract_ym desc, h.contract_day desc nulls last limit 1) prev_price,
    (select max(h.deal_amount_krw) from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym >= '202201'
        and (h.contract_ym, coalesce(h.contract_day, 0)) < (c.contract_ym, coalesce(c.contract_day, 0))) prev_max,
    (select count(*) from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym >= '202201'
        and (h.contract_ym, coalesce(h.contract_day, 0)) < (c.contract_ym, coalesce(c.contract_day, 0)))::int prev_n,
    (select percentile_cont(0.5) within group (order by h.deal_amount_krw) from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym = to_char(to_date(c.contract_ym || '01', 'YYYYMMDD') - interval '1 month', 'YYYYMM'))::bigint month_median,
    -- 이상치 거르개: 그 앞 6개월 같은 단지 · 같은 평형 가운데 값(3건 이상일 때만)
    (select case when count(*) >= 3 then percentile_cont(0.5) within group (order by h.deal_amount_krw) end from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym >= to_char(to_date(c.contract_ym || '01', 'YYYYMMDD') - interval '6 months', 'YYYYMM')
        and (h.contract_ym, coalesce(h.contract_day, 0)) < (c.contract_ym, coalesce(c.contract_day, 0)))::bigint ref_med
  from _cand c join _busy k using (region_name, complex_name, addr);

  -- [1224] 지분 · 특수 거래로 보이는 이상치(앞 6개월 가운데 값에서 ±30% 넘게 벗어난 거래)는 카드에서 뺀다
  delete from _m where ref_med is not null and abs(p::numeric / ref_med - 1) > 0.3;

  delete from ops.home_deal_cards;

  -- 거래 많은 단지: 30일 거래 수 순 · 단지당 가장 최근 거래 1건
  insert into ops.home_deal_cards (kind, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'busy', row_number() over (order by trades_30d desc, d desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn from _m m) x
  where rn = 1 and trades_30d >= 3
  order by trades_30d desc, d desc limit 20;

  -- 최근 실거래: 계약일 최근 순 · 단지당 1건
  insert into ops.home_deal_cards (kind, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'latest', row_number() over (order by d desc, collected_at desc, p desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn from _m m where m.d >= d14) x
  where rn = 1
  order by d desc, collected_at desc, p desc limit 20;

  -- 신고가: 같은 단지 · 같은 평형 이전 거래 3건 이상 중 최고가를 넘은 거래 · 최근 순 · 단지당 1건
  insert into ops.home_deal_cards (kind, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'new_high', row_number() over (order by d desc, (p - prev_max)::numeric / prev_max desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn
        from _m m where m.d >= d14 and m.prev_max is not null and m.prev_n >= 3 and m.p > m.prev_max) x
  where rn = 1
  order by d desc, (p - prev_max)::numeric / prev_max desc limit 20;

  select count(*) into n from ops.home_deal_cards;
  return n;
end $$;
revoke all on function ops.refresh_home_deal_cards() from public, anon, authenticated;

-- 화면이 읽는 문(캐시만 · 실거래 원장 접근 없음)
create or replace function public.home_deal_cards()
returns table(kind text, rank int, region_name text, complex_name text, area_m2 numeric, floor int, price_krw bigint,
  contract_ym text, contract_day int, prev_price_krw bigint, prev_max_krw bigint, month_median_krw bigint, trades_30d int, computed_at timestamptz)
language sql
stable
security definer
set search_path = public, ops
as $$
  select kind, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d, computed_at
  from ops.home_deal_cards order by kind, rank;
$$;
revoke all on function public.home_deal_cards() from public;
grant execute on function public.home_deal_cards() to anon, authenticated;

-- 6시간마다(실거래 적재 뒤 몇 시간 안에 반영) · 첫 채움은 아래에서 바로
select cron.unschedule('home-deal-cards-refresh') where exists (select 1 from cron.job where jobname = 'home-deal-cards-refresh');
select cron.schedule('home-deal-cards-refresh', '17 */6 * * *', $c$select ops.refresh_home_deal_cards()$c$);
select ops.refresh_home_deal_cards();
