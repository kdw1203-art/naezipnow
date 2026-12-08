-- [1254 · 2] 곁다리 요약(ops.region_side_summary)은 창(이번 달 포함 3개월 · KST)이 앱과 같을 때만 쓰인다. 달이 바뀌면(매월 1일 00시 KST)
-- 앱은 새 창을 묻는데 요약은 다음 적재 + 3시간(또는 26시간 안전망)까지 옛 창이라, 그동안 지역 화면이 실시간 조회로 물러선다.
-- 같은 크론(region-deal-cards-refresh · 매시 :27)에서 요약의 이번 달(to_ym)이 KST 이번 달과 다르면 바로 다시 계산한다(1일 00:27 KST).
-- 그 밖은 20261208114734_p1254_region_side_summary 와 같다 — 카드 갱신은 그대로 · 요약 실패는 경고만 남기고 카드 갱신은 남긴다.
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
  if ops.deal_cards_due((select max(computed_at) from ops.region_side_summary))
     or (select max(to_ym) from ops.region_side_summary) is distinct from to_char(now() at time zone 'Asia/Seoul', 'YYYYMM') then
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
