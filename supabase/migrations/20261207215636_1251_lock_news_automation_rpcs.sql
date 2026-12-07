-- [1251 · 1·2] 뉴스 수집 자동화 함수 3개 — 아무나 실행하는 권한을 걷고 service_role 만 남긴다.
--
-- 운영 실측(2026-12-07 · pg_proc.proacl, 읽기 전용):
--   get_news_collector_script()        {postgres, anon, authenticated, service_role} — 비밀값 확인 없이 수집 코드 본문(약 25만 자)을 돌려준다
--   get_automation_script(text,text)   {postgres, service_role, anon}               — 비밀값(p_secret) 대조는 함
--   ingest_daily_news(text,jsonb)      {postgres, service_role, anon}               — 비밀값(p_secret) 대조는 함
--
-- 수집기가 어떤 롤로 부르는가(확인한 것):
--   · 20260822130500_sec_lock_automation_rpcs_v2 — 매일 수집 세션은 08-22 에 "MCP execute_sql 경로"로 옮겼다(프롬프트의 grant 단계 제거).
--     그 경로는 postgres 롤로 돈다 — 아래 revoke 의 영향을 받지 않는다(소유자 · 슈퍼유저 쪽).
--   · 저장소 코드(app · lib · scripts)에는 세 함수를 부르는 곳이 한 군데도 없다(rpc 호출 0 · 주석만).
--   · pg_stat_statements(오늘 02:39 UTC 초기화 뒤): 세 함수 호출 0건 — anon · authenticated 호출 흔적도 없다.
--   · docs/release-1201 #37·#38 이 "수집기 확인 후 회수"로 남겨 둔 항목이다.
-- 위험: 혹시 외부 수집기가 아직 anon(공개) 키로 REST 를 부르고 있었다면 다음 아침 수집이 permission denied 로 멈춘다.
--   그때는 운영 경보 ops.ingest:news(수집 뒤 성공 없음)가 울린다 — 수집 프롬프트를 MCP execute_sql 또는 service_role 키로 바꾼다.
--   (권한을 anon 에 다시 주는 쪽으로 되돌리지 않는다 — 비밀값 없이 코드 본문이 나가던 구멍이 다시 열린다.)
--
-- PUBLIC 까지 적는다 — 함수 EXECUTE 는 기본으로 PUBLIC 에 주어지고 anon·authenticated 는 그 구성원으로 갖는다
-- (scripts/check-migration-grants.mjs 규칙 B). 멱등: revoke/grant 는 여러 번 돌려도 같다. 잠금: 함수 ACL 만 바뀐다(표 잠금 없음).

revoke all on function public.get_news_collector_script() from public, anon, authenticated;
grant execute on function public.get_news_collector_script() to service_role;

revoke all on function public.get_automation_script(text, text) from public, anon, authenticated;
grant execute on function public.get_automation_script(text, text) to service_role;

revoke all on function public.ingest_daily_news(text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_daily_news(text, jsonb) to service_role;
