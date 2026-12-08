-- [1253 후속 2] 뉴스 수집 다운로드 창 보강 — 예약 작업 프롬프트를 고치지 않고도 매일 수집이 끝까지 돌게.
--
-- 왜(운영 실측 2026-12-08):
--   · 11:20 KST 복구 실행에 "MCP 로 open_news_collector_download() 를 먼저 부르라"는 1회 안내를 붙였지만,
--     예약 작업은 저장된 프롬프트에 없는 접근 통제 해제라며 따르지 않았다(옳은 동작). 프롬프트(약 50KB)는 소유자 자동화라
--     손대지 않고, DB 쪽만으로 정기 실행 흐름 전체를 덮는다.
--   · 정기 실행 흐름: 08:02 무렵 1단계 REST 다운로드 → 08:11~16 적재 → 6단계에서 스크립트를 고치면
--     set_automation_script(MCP) 저장 직후 5번 'REST 로 다시 받아 바이트 비교'. 이 5번이 08:35 안전판 뒤에 오면 42501.
--
-- 어떻게:
--   ① 저장 직후 창 — automation_scripts 의 news_collector_py 행이 저장(insert · body update)되면 15분 · 3회 창을 연다.
--      set_automation_script 는 MCP(postgres) · 비밀값 확인을 거친 경로뿐이라, 창을 여는 것도 그 경로뿐이다.
--   ② 안전판 07:55~08:35 → 07:55~09:00 KST — 예약 실행이 늦게 뜨는 날도 1단계가 받게(하루 65분).
--   수동 재실행(그 밖의 시각)은 전처럼 MCP 로 select public.open_news_collector_download(); 를 먼저.
--
-- 멱등: create or replace · drop trigger if exists. 잠금: 함수 정의 · 트리거만 바뀐다.

create or replace function public.news_collector_open_window_on_save()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.open_news_collector_download(15);
  return null;
end;
$$;
revoke all on function public.news_collector_open_window_on_save() from public, anon, authenticated;

drop trigger if exists trg_news_collector_open_window_on_save on public.automation_scripts;
create trigger trg_news_collector_open_window_on_save
  after insert or update of body on public.automation_scripts
  for each row
  when (new.key = 'news_collector_py')
  execute function public.news_collector_open_window_on_save();

create or replace function public.get_news_collector_script()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_open boolean := false;
  v_kst timestamp := now() at time zone 'Asia/Seoul';
  v_min integer := (extract(hour from v_kst) * 60 + extract(minute from v_kst))::integer;
begin
  -- ① MCP 로 연 창 · 저장 직후 창 — 15분 · 3회(재시도 포함)
  update public.automation_download_windows
     set fetches = fetches + 1
   where key = 'news_collector_py'
     and open_until > now()
     and fetches < 3
  returning true into v_open;
  -- ② 안전판 — 정기 실행 시각 KST 07:55~09:00(475~540분)
  if not coalesce(v_open, false) and v_min between 475 and 540 then
    v_open := true;
  end if;
  if not coalesce(v_open, false) then
    raise exception 'news collector download window is closed'
      using errcode = '42501',
            hint = 'Open it first over MCP execute_sql: select public.open_news_collector_download();';
  end if;
  return (select body from public.automation_scripts where key = 'news_collector_py');
end;
$$;
revoke all on function public.get_news_collector_script() from public, anon, authenticated;
grant execute on function public.get_news_collector_script() to anon, service_role;
