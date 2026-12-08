-- [1253 후속] 뉴스 수집 다운로드 창 — 1251 잠금 뒤 매일 뉴스 수집이 멈춘 것을 되살린다.
--
-- 무슨 일이 있었나(운영 실측 2026-12-08):
--   · 06:56 KST 20261207215636_1251_lock_news_automation_rpcs 가 get_news_collector_script() 를 service_role 전용으로 잠갔다.
--   · 08:03 KST 매일 수집 예약 작업이 공개(anon) 키로 REST 다운로드 → 401 "permission denied for function get_news_collector_script".
--     수집 스크립트(약 25만 자)를 받지 못해 12-08 뉴스 0건(12-06 · 12-07 은 10건씩).
--   · 그 작업은 적재 · SEO · 저장은 전부 MCP execute_sql(postgres 롤)로 하고, 스크립트 다운로드 하나만 REST 로 한다 —
--     25만 자를 MCP 결과로 받으면 모델 문맥이 터지니 파일로 바로 받는 길이 필요하다.
--   · 스크립트 본문에 비밀값은 없다(sb_secret · service_role · JWT · password · token= 검사 0건). 그래도 1251 의 결정
--     ("비밀값 없이 누구나 코드 본문을 받아 간다"를 닫는다)은 지킨다 — anon 에 그냥 되돌려 주지 않는다.
--
-- 어떻게:
--   ① open_news_collector_download(분) — MCP(postgres) · service_role 만 부른다. 15분(1~30) 창을 열고 받은 횟수를 0으로.
--   ② get_news_collector_script() — anon 이 부를 수 있지만, 열린 창 안에서 3회까지만 본문을 준다. 닫혀 있으면 42501 + 여는 방법 힌트.
--   ③ 안전판: 정기 실행 시각(KST 07:55~08:35)에는 창 없이도 준다 — 예약 작업 프롬프트가 ①을 아직 모르는 날에도 아침 수집이 멈추지 않게.
--      (하루 24시간 열려 있던 것이 40분으로 준다. 프롬프트가 ①을 쓰게 되면 이 안전판은 지워도 된다.)
--   표는 RLS 켜고 정책 없음 — 두 함수(SECURITY DEFINER · 소유자)만 읽고 쓴다.
--
-- 멱등: create if not exists · create or replace · revoke/grant. 잠금: 새 표 하나 · 함수 정의만 바뀐다.

create table if not exists public.automation_download_windows (
  key text primary key,
  open_until timestamptz not null,
  opened_at timestamptz not null default now(),
  fetches integer not null default 0
);
alter table public.automation_download_windows enable row level security;
revoke all on table public.automation_download_windows from public, anon, authenticated;
comment on table public.automation_download_windows is
  '[1253 후속] 자동화 스크립트 REST 다운로드 창 — open_news_collector_download() 가 열고 get_news_collector_script() 가 센다. RLS 정책 없음(함수 전용).';

create or replace function public.open_news_collector_download(p_minutes integer default 15)
returns timestamptz
language sql
volatile
security definer
set search_path = public
as $$
  insert into public.automation_download_windows as w (key, open_until, opened_at, fetches)
  values ('news_collector_py', now() + make_interval(mins => least(greatest(coalesce(p_minutes, 15), 1), 30)), now(), 0)
  on conflict (key) do update
    set open_until = excluded.open_until,
        opened_at = excluded.opened_at,
        fetches = 0
  returning w.open_until;
$$;
revoke all on function public.open_news_collector_download(integer) from public, anon, authenticated;
grant execute on function public.open_news_collector_download(integer) to service_role;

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
  -- ① MCP 로 연 창 — 15분 · 3회(재시도 포함)
  update public.automation_download_windows
     set fetches = fetches + 1
   where key = 'news_collector_py'
     and open_until > now()
     and fetches < 3
  returning true into v_open;
  -- ③ 안전판 — 정기 실행 시각 KST 07:55~08:35(475~515분)
  if not coalesce(v_open, false) and v_min between 475 and 515 then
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
