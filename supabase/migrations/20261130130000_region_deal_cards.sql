-- [1229 · A3] 지역 실거래(/tx/[region]) 머리 카드 — 시군구(region_name)마다 신고가 · 최근 실거래 몇 건.
-- 오늘의 실거래(ops.home_deal_cards)와 같은 규칙(직거래 제외 · 같은 평형 ±1.5㎡ · 앞 6개월 가운데 값 ±30% 이상치 제외 · 2022년 이후 최고가)을
-- 지역마다 따로 낸다(전국 표는 지역 묶음마다 20건이라 시군구 대부분이 비었다). 6시간마다 다시 채운다.
create table if not exists ops.region_deal_cards (
  region_name text not null,
  kind text not null,                 -- 'new_high' | 'latest'
  rank int not null,
  complex_name text not null,
  area_m2 numeric,
  floor int,
  price_krw bigint not null,
  contract_ym text not null,
  contract_day int,
  prev_price_krw bigint,
  prev_max_krw bigint,
  month_median_krw bigint,
  trades_30d int,
  computed_at timestamptz not null default now(),
  primary key (region_name, kind, rank)
);
revoke all on ops.region_deal_cards from public, anon, authenticated;

create or replace function ops.refresh_region_deal_cards()
returns int
language plpgsql
security definer
set search_path = public, ops
as $$
declare
  n int;
  d30 text := to_char(now() - interval '30 days', 'YYYYMMDD');
begin
  set local statement_timeout = '240s';

  create temp table _rb on commit drop as
  select t.region_name, t.complex_name, coalesce(t.address, '') addr, t.area_m2, t.floor, t.deal_amount_krw p, t.contract_ym, t.contract_day,
         t.contract_ym || lpad(coalesce(t.contract_day, 1)::text, 2, '0') d, t.collected_at
  from public.market_transactions t
  where t.transaction_type = 'trade' and t.property_type = 'apartment' and t.is_cancelled = false
    and t.deal_amount_krw > 0 and t.area_m2 > 0
    and coalesce(t.raw->>'dealingGbn', '') <> '직거래'
    and t.contract_ym >= left(d30, 6)
    and t.contract_ym || lpad(coalesce(t.contract_day, 1)::text, 2, '0') >= d30;

  -- 단지마다 가장 최근 거래 한 건(최근 실거래 카드 후보) + 신고가 후보는 단지 · 평형마다 가장 비싼 최근 거래
  create temp table _rc on commit drop as
  select * from (
    select b.*, k.c trades_30d, row_number() over (partition by b.region_name, b.complex_name, b.addr order by b.d desc, b.p desc) rn
    from _rb b join (select region_name, complex_name, addr, count(*)::int c from _rb group by 1, 2, 3) k using (region_name, complex_name, addr)
  ) x where x.rn <= 3;

  create temp table _rm on commit drop as
  select c.*,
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
    (select case when count(*) >= 3 then percentile_cont(0.5) within group (order by h.deal_amount_krw) end from public.market_transactions h
      where h.transaction_type = 'trade' and h.property_type = 'apartment' and h.is_cancelled = false
        and h.region_name = c.region_name and h.complex_name = c.complex_name and coalesce(h.address, '') = c.addr and abs(h.area_m2 - c.area_m2) < 1.5 and coalesce(h.raw->>'dealingGbn', '') <> '직거래'
        and h.contract_ym >= to_char(to_date(c.contract_ym || '01', 'YYYYMMDD') - interval '6 months', 'YYYYMM')
        and (h.contract_ym, coalesce(h.contract_day, 0)) < (c.contract_ym, coalesce(c.contract_day, 0)))::bigint ref_med
  from _rc c;

  delete from _rm where ref_med is not null and abs(p::numeric / ref_med - 1) > 0.3;

  delete from ops.region_deal_cards;

  -- 신고가: 이전 거래 3건 이상 중 최고가를 넘은 거래 · 최근 순 · 단지당 1건 · 지역마다 4건
  insert into ops.region_deal_cards (region_name, kind, rank, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, trades_30d)
  select region_name, 'new_high', r, complex_name, area_m2, floor, p, contract_ym, contract_day, prev_price, prev_max, trades_30d
  from (
    select y.*, row_number() over (partition by region_name order by d desc, (p - prev_max)::numeric / prev_max desc) r
    from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) k
          from _rm m where m.prev_max is not null and m.prev_n >= 3 and m.p > m.prev_max) y
    where y.k = 1
  ) z where z.r <= 4;

  -- 최근 실거래: 계약일 최근 순 · 단지당 1건 · 지역마다 4건
  insert into ops.region_deal_cards (region_name, kind, rank, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, trades_30d)
  select region_name, 'latest', r, complex_name, area_m2, floor, p, contract_ym, contract_day, prev_price, prev_max, trades_30d
  from (
    select y.*, row_number() over (partition by region_name order by d desc, collected_at desc, p desc) r
    from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) k from _rm m) y
    where y.k = 1
  ) z where z.r <= 4;

  select count(*) into n from ops.region_deal_cards;
  return n;
end $$;
revoke all on function ops.refresh_region_deal_cards() from public, anon, authenticated;

create or replace function public.region_deal_cards(p_region text)
returns table(kind text, rank int, region_name text, complex_name text, area_m2 numeric, floor int, price_krw bigint,
  contract_ym text, contract_day int, prev_price_krw bigint, prev_max_krw bigint, trades_30d int, computed_at timestamptz)
language sql
stable
security definer
set search_path = public, ops
as $$
  select kind, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, trades_30d, computed_at
  from ops.region_deal_cards where region_name = p_region order by kind, rank;
$$;
revoke all on function public.region_deal_cards(text) from public;
grant execute on function public.region_deal_cards(text) to anon, authenticated;

select cron.schedule('region-deal-cards-refresh', '27 */6 * * *', $c$select ops.refresh_region_deal_cards()$c$);
-- (적용 뒤 한 번 채움: select ops.refresh_region_deal_cards();)
