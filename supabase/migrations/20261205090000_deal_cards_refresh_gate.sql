-- [1248 · A1] 오늘의 실거래 · 지역 실거래 카드 갱신을 "6시간마다 무조건" → "새 실거래가 들어왔을 때만".
-- 운영 실측(12-04~05): refresh_home_deal_cards 42초 · refresh_region_deal_cards 50초가 6시간마다(하루 8번 · 약 12분) 돌았고,
-- 그 시각(:17 · :27)과 단지 화면 "단지 정보 조회 시간 초과" 묶음이 겹쳤다. 실거래 원본은 하루 1~2번 적재된다.
-- 매시 가벼운 확인만 하고, 카드가 마지막으로 계산된 뒤 아파트 실거래가 실제로 적재(rows > 0)됐을 때만 다시 계산한다.
-- 같은 날 적재가 여러 번이어도 3시간 안에는 다시 돌지 않는다.
create or replace function ops.deal_cards_due(p_last timestamptz)
returns boolean
language sql
stable
security definer
set search_path = public, ops
as $$
  select p_last is null
    or (
      p_last < now() - interval '3 hours'
      and exists (
        select 1 from public.market_ingest_log l
        where l.created_at > p_last
          and l.status = 'ok' and coalesce(l.rows, 0) > 0
          and (l.dataset like '아파트 매매·전월세 실거래%' or l.dataset like '아파트 실거래 이력 백필%')
      )
    )
    -- 안전망: 적재 기록이 끊겨도 하루 한 번은 다시 계산한다
    or p_last < now() - interval '26 hours';
$$;
revoke all on function ops.deal_cards_due(timestamptz) from public, anon, authenticated;

create or replace function ops.refresh_home_deal_cards_if_due()
returns text
language plpgsql
security definer
set search_path = public, ops
as $$
begin
  if ops.deal_cards_due((select max(computed_at) from ops.home_deal_cards)) then
    perform ops.refresh_home_deal_cards();
    return 'refreshed';
  end if;
  return 'skipped';
end $$;
revoke all on function ops.refresh_home_deal_cards_if_due() from public, anon, authenticated;

create or replace function ops.refresh_region_deal_cards_if_due()
returns text
language plpgsql
security definer
set search_path = public, ops
as $$
begin
  if ops.deal_cards_due((select max(computed_at) from ops.region_deal_cards)) then
    perform ops.refresh_region_deal_cards();
    return 'refreshed';
  end if;
  return 'skipped';
end $$;
revoke all on function ops.refresh_region_deal_cards_if_due() from public, anon, authenticated;

select cron.unschedule('home-deal-cards-refresh') where exists (select 1 from cron.job where jobname = 'home-deal-cards-refresh');
select cron.unschedule('region-deal-cards-refresh') where exists (select 1 from cron.job where jobname = 'region-deal-cards-refresh');
select cron.schedule('home-deal-cards-refresh', '17 * * * *', $c$select ops.refresh_home_deal_cards_if_due()$c$);
select cron.schedule('region-deal-cards-refresh', '27 * * * *', $c$select ops.refresh_region_deal_cards_if_due()$c$);
