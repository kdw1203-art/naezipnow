-- [1254 · 2] market_region_monthly 를 지역 표기(region_name)로 읽는 조회가 매번 표 전체(8,274행 · 641블록)를 훑는다 — 색인은 PK
-- (region_code, deal_type, property_type, month) 하나뿐이다. 지역 화면 한 번에 이런 조회가 여럿이다(lib/market/store.ts 월별 매매 ·
-- lib/signals/load.ts · lib/region/monthly-report.ts · 전월세 12개월 건수 — 이제 public.region_side_summary RPC 안).
-- 운영 "[rent] 월별 집계 조회 실패(busan-gijang)" 가 바로 이 조회였다. pg_stat_statements(12-08): 지역 표기로 읽는 PostgREST 조회
-- 상위 7개가 호출마다 470~660블록 · 평균 4~21ms · 최대 409ms(몰릴 때).
-- 앞 키를 호출부의 같음 조건 순서대로(region_name = any · deal_type · property_type) 두고 month 범위는 뒤 키로.
-- 표가 작아(5MB) 만들기는 1초 안 · 쓰기는 하루 한 번(20:40 refresh_market_region_monthly) — CONCURRENTLY 없이도 잠금이 짧다.
create index if not exists mrm_region_name_deal_month_idx
  on public.market_region_monthly (region_name, deal_type, property_type, month);
