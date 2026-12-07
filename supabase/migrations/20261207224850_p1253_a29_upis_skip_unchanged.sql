-- [1253 · A29] 서울 UPIS 적재 — 내용이 같은 행은 다시 쓰지 않는다(바뀐 행만 쓰고 그 시각을 fetched_at 에 남긴다).
--
-- ── 왜 ────────────────────────────────────────────────────────────────
--   적재(lib/seoul/upis-ingest · 매일 02:58 KST · 네 서비스 모두 끝까지 읽음)는 1,000행씩 받아 기본키로 upsert 한다.
--   행마다 fetched_at = 지금 을 실어 보내 내용이 같아도 모든 행이 새 판으로 다시 쓰였다 —
--   결정고시 43,868행 중 43,689 · 조서 11,614행 중 11,608 이 하루에 다시 쓰임(pg_stat_user_tables 12-07).
--   결정고시 표는 실데이터의 두 배(132MB) — 죽은 판이 날마다 표 하나만큼 생기고 WAL · 자동 VACUUM 이 그만큼 돈다.
--   새 결정은 한 주에 몇 건이다(결정일 기준 최근 3주: 고시 9 · 조서 13).
--
-- ── 어떻게 ────────────────────────────────────────────────────────────
--   BEFORE UPDATE 행 트리거 — fetched_at 을 뺀 행 전체가 같으면 NULL 을 돌려 그 행의 UPDATE 를 건너뛴다
--   (INSERT … ON CONFLICT DO UPDATE 의 갱신 쪽에도 같다 · 새 판 · 색인 갱신 · WAL 없음). 바뀐 행만 쓰고 fetched_at = now().
--   그래서 fetched_at 은 이제 "그 행이 마지막으로 바뀐(또는 처음 들어온) 시각"이다. 적재가 살아 있는지는
--   seoul_upis_sync.last_full_at(끝까지 읽은 시각)으로 본다 — lib/admin/source-freshness 가 그쪽을 읽는다.
--   코드 배포 없이도 바로 듣는다(옛 코드가 보내는 fetched_at 은 비교에서 뺀다).
--
-- 재실행 안전(create or replace · drop trigger if exists).
create or replace function public.upis_skip_unchanged()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'fetched_at') = (to_jsonb(old) - 'fetched_at') then
    return null;
  end if;
  new.fetched_at := now();
  return new;
end;
$$;

comment on function public.upis_skip_unchanged() is
  '[1253 · A29] 서울 UPIS upsert — 내용이 같은 행은 갱신을 건너뛰고(죽은 판 · WAL 0), 바뀐 행만 fetched_at = now() 로 쓴다';

drop trigger if exists upis_records_skip_unchanged on public.seoul_upis_records;
create trigger upis_records_skip_unchanged
  before update on public.seoul_upis_records
  for each row execute function public.upis_skip_unchanged();

drop trigger if exists upis_announcements_skip_unchanged on public.seoul_upis_announcements;
create trigger upis_announcements_skip_unchanged
  before update on public.seoul_upis_announcements
  for each row execute function public.upis_skip_unchanged();

revoke all on function public.upis_skip_unchanged() from public, anon, authenticated;
