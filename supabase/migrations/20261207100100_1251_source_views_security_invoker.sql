-- [1251 · 3] 관리자(소유자) 권한으로 돌던 래퍼 뷰 2개를 "부른 사람 권한"(security_invoker)으로 바꾼다.
-- Supabase 보안 점검 '오류' 등급(security_definer_view) 두 건.
--
-- 운영 실측(2026-12-07 · 읽기 전용):
--   public.map_price_point_source  = select … from market_agg.map_price_point_mv   (reloptions 없음 → 소유자 postgres 권한으로 실행)
--   public.complex_sitemap_source  = select … from market_agg.complex_sitemap_mv   (같음)
--   뷰 ACL: anon=r · authenticated=arwd · service_role 전권 — 밑단 MV 는 postgres · service_role(SELECT) 뿐이다.
--   즉 anon 키로 REST 를 부르면 뷰가 소유자 권한으로 MV 를 대신 읽어 줘서, MV 를 service 전용으로 잠근 설계를 우회하고 있었다.
--
-- 바꾸면 anon/authenticated 는 끊긴다(밑단 MV 에 SELECT 가 없으므로 42501). 공개 화면이 깨지는가 — 아니다:
--   · pg_stat_statements(오늘 02:39 UTC 이후): complex_sitemap_source 608회 · map_price_point_source 341회 — **전부 service_role**.
--   · 코드 경로: 사이트맵(lib/seo/sitemap-entries · getServiceSupabase) · 통계(lib/stats/coverage · service) · 홍보 키트(service) ·
--     지도 클러스터(app/api/map/clusters · getReadOnlySupabase = 운영은 service 키) · 정비사업 주변 단지(같음 — 그 화면은
--     generateStaticParams [] 라 빌드 때 anon 으로 미리 그리지 않는다).
--   · scripts/check-source-views.mjs 도 두 뷰를 roles: ["service"] 로 적어 두었다 — 설계가 원래 service 전용이다.
-- 그래서 anon·authenticated 의 직접 권한은 걷고(우회 통로를 닫는다) service_role 만 남긴다. 다른 *_source 뷰들과 같은 꼴
-- (security_invoker = on + 밑단 MV GRANT 가 실제 권한).
--
-- 멱등: alter view … set 은 다시 돌려도 같다. 잠금: 뷰 정의 변경이라 AccessExclusive 가 순간 잡힌다(행 없음 · 즉시).

alter view public.map_price_point_source set (security_invoker = on);
alter view public.complex_sitemap_source set (security_invoker = on);

revoke all on public.map_price_point_source from anon, authenticated;
revoke all on public.complex_sitemap_source from anon, authenticated;
grant select on public.map_price_point_source to service_role;
grant select on public.complex_sitemap_source to service_role;

-- 밑단 MV 의 service_role SELECT 는 이미 있다(실측). 다시 적어 두어 이 파일만으로 최종 상태가 맞게 한다.
grant usage on schema market_agg to service_role;
grant select on market_agg.map_price_point_mv to service_role;
grant select on market_agg.complex_sitemap_mv to service_role;
