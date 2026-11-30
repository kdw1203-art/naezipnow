-- [1219 · 22] "도움됐어요" — 공개 임장노트 독자 표시(한 사람 한 노트 한 번). 적용: 2026-11-30 (apply_migration note_helpful_1219)
create table if not exists public.note_helpful (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.inspection_notes(id) on delete cascade,
  voter_email text not null check (voter_email = lower(btrim(voter_email))),
  created_at timestamptz not null default now(),
  constraint note_helpful_note_voter_key unique (note_id, voter_email)
);
create index if not exists note_helpful_note_id_idx on public.note_helpful(note_id);
alter table public.note_helpful enable row level security;
revoke all on table public.note_helpful from public, anon, authenticated;
grant select, insert, delete on table public.note_helpful to service_role;
