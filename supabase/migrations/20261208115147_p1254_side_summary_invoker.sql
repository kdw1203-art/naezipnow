-- [1254 · 2] ops.refresh_region_side_summary — 정의자 권한이 필요 없다(바로 앞 20261208114734_p1254_region_side_summary 에서 만든 새 함수).
-- 부르는 곳은 크론 하나(region-deal-cards-refresh · postgres)가 부르는 ops.refresh_region_deal_cards_if_due(정의자 · 소유자 postgres)뿐이고,
-- 표(ops.region_side_summary)도 같은 소유자다. 본문은 모두 스키마를 붙여 적었다(ops. · public.) — search_path 는 public 만.
-- 실행 권한은 그대로 소유자만(public · anon · authenticated 회수).
alter function ops.refresh_region_side_summary() security invoker;
alter function ops.refresh_region_side_summary() set search_path = public;
revoke all on function ops.refresh_region_side_summary() from public, anon, authenticated;
