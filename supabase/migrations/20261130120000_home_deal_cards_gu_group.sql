-- [1229 · B5] 오늘의 실거래 서울 구 묶음 칩(강남3구 · 마용성 · 노도강 · 그 외) — 캐시 표에 gu_group · group_rank.
alter table ops.home_deal_cards add column if not exists gu_group text;
alter table ops.home_deal_cards add column if not exists group_rank int;

/* [1229 · B5] 서울 구 묶음 순위 추가 · [1225] 지역 묶음(서울 · 경기·인천 · 지방)마다 20건 — 전국 순위만 두면 거래 많은 단지가 창원 · 김해로 채워졌다(소유자 화면 확인) */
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

  -- 후보: 최근 14일 거래 전부 + 지역 묶음마다 거래 많은 단지 30곳의 가장 최근 거래
  create temp table _cand on commit drop as
  select b.* from _base b where b.d >= d14
  union
  select x.region_name, x.complex_name, x.addr, x.area_m2, x.floor, x.p, x.contract_ym, x.contract_day, x.d, x.collected_at
  from (select b.*, row_number() over (partition by b.region_name, b.complex_name, b.addr order by b.d desc, b.p desc) rn
        from _base b join (select region_name, complex_name, addr from (
              select k0.*, row_number() over (partition by case when k0.region_name like '서울 %' then 'seoul-' || case when split_part(k0.region_name, ' ', 2) in ('강남구','서초구','송파구') then 'gn3'
         when split_part(k0.region_name, ' ', 2) in ('마포구','용산구','성동구') then 'mys'
         when split_part(k0.region_name, ' ', 2) in ('노원구','도봉구','강북구') then 'ndg'
         else 'etc' end
                     when k0.region_name like '인천 %' then 'metro'
                     when regexp_replace(split_part(k0.region_name, ' ', 1), '(시|군)$', '') in ('수원','성남','고양','용인','부천','안산','안양','남양주','화성','평택','의정부','시흥','파주','광명','김포','군포','이천','양주','오산','구리','안성','포천','의왕','하남','여주','양평','동두천','과천','가평','연천') or k0.region_name = '광주시' or k0.region_name like '광주시 %' then 'metro'
                     else 'other' end order by k0.c desc) r from _busy k0) z where z.r <= 30
            ) k using (region_name, complex_name, addr)) x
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
  , case when c.region_name like '서울 %' then 'seoul'
         when c.region_name like '인천 %' then 'metro'
         when regexp_replace(split_part(c.region_name, ' ', 1), '(시|군)$', '') in ('수원','성남','고양','용인','부천','안산','안양','남양주','화성','평택','의정부','시흥','파주','광명','김포','군포','이천','양주','오산','구리','안성','포천','의왕','하남','여주','양평','동두천','과천','가평','연천') then 'metro'
         when c.region_name = '광주시' or c.region_name like '광주시 %' then 'metro'
         else 'other' end area
  from _cand c join _busy k using (region_name, complex_name, addr);

  -- [1224] 지분 · 특수 거래로 보이는 이상치(앞 6개월 가운데 값에서 ±30% 넘게 벗어난 거래)는 카드에서 뺀다
  delete from _m where ref_med is not null and abs(p::numeric / ref_med - 1) > 0.3;

  delete from ops.home_deal_cards;

  -- 거래 많은 단지: 30일 거래 수 순 · 단지당 가장 최근 거래 1건
  insert into ops.home_deal_cards (kind, area, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'busy', area, row_number() over (partition by area order by trades_30d desc, d desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn from _m m) x
  where rn = 1 and trades_30d >= 3
  order by area, trades_30d desc, d desc;

  -- 최근 실거래: 계약일 최근 순 · 단지당 1건
  insert into ops.home_deal_cards (kind, area, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'latest', area, row_number() over (partition by area order by d desc, collected_at desc, p desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn from _m m where m.d >= d14) x
  where rn = 1
  order by area, d desc, collected_at desc, p desc;

  -- 신고가: 같은 단지 · 같은 평형 이전 거래 3건 이상 중 최고가를 넘은 거래 · 최근 순 · 단지당 1건
  insert into ops.home_deal_cards (kind, area, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d)
  select 'new_high', area, row_number() over (partition by area order by d desc, (p - prev_max)::numeric / prev_max desc), region_name, complex_name, area_m2, floor, p, contract_ym, contract_day,
    prev_price, prev_max, month_median, trades_30d
  from (select m.*, row_number() over (partition by region_name, complex_name, addr order by d desc, p desc) rn
        from _m m where m.d >= d14 and m.prev_max is not null and m.prev_n >= 3 and m.p > m.prev_max) x
  where rn = 1
  order by area, d desc, (p - prev_max)::numeric / prev_max desc;

  -- [1229 · B5] 서울은 구 묶음(강남3구 · 마용성 · 노도강 · 그 외)마다 순위를 하나 더 — 묶음 칩에도 20건
  update ops.home_deal_cards h set gu_group = case when split_part(h.region_name, ' ', 2) in ('강남구','서초구','송파구') then 'gn3'
         when split_part(h.region_name, ' ', 2) in ('마포구','용산구','성동구') then 'mys'
         when split_part(h.region_name, ' ', 2) in ('노원구','도봉구','강북구') then 'ndg'
         else 'etc' end where h.area = 'seoul';
  update ops.home_deal_cards h set group_rank = g.gr
  from (select kind, area, rank, row_number() over (partition by kind, gu_group order by rank) gr
        from ops.home_deal_cards where area = 'seoul') g
  where h.kind = g.kind and h.area = g.area and h.rank = g.rank;

  -- 지역마다 20건 · 서울은 구 묶음마다 20건까지만 남긴다
  delete from ops.home_deal_cards where rank > 20 and (group_rank is null or group_rank > 20);
  select count(*) into n from ops.home_deal_cards;
  return n;
end $$;
revoke all on function ops.refresh_home_deal_cards() from public, anon, authenticated;

drop function if exists public.home_deal_cards();
create function public.home_deal_cards()
returns table(kind text, area text, rank int, region_name text, complex_name text, area_m2 numeric, floor int, price_krw bigint,
  contract_ym text, contract_day int, prev_price_krw bigint, prev_max_krw bigint, month_median_krw bigint, trades_30d int, computed_at timestamptz,
  gu_group text, group_rank int)
language sql
stable
security definer
set search_path = public, ops
as $$
  select kind, area, rank, region_name, complex_name, area_m2, floor, price_krw, contract_ym, contract_day,
    prev_price_krw, prev_max_krw, month_median_krw, trades_30d, computed_at, gu_group, group_rank
  from ops.home_deal_cards order by kind, area, rank;
$$;
revoke all on function public.home_deal_cards() from public;
grant execute on function public.home_deal_cards() to anon, authenticated;

select ops.refresh_home_deal_cards();
