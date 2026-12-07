-- [1253 · A24] 단지 화면이 렌더마다 표 전체를 훑던 조회 2개에 작은 색인.
-- 운영(pg_stat_statements 12-06~07):
--   · 임장 노트 "이 단지 공개 노트"(app/complex/[id]/section-loaders readInspectionNotes —
--     metadata->>complexId = ? and is_public order by created_at desc limit 6) 5,910회 × 평균 541 블록(순차 스캔)
--   · 정비사업장 시/도·시군구 조회(lib/redevelopment/store fetchFromDb — sido = ? and sigungu = ?) 5,969회 × 175 블록
-- 표는 작다(노트 148행 · 정비 1,956행) — 색인은 ms 단위로 만들어진다. 추가 전용 · 재실행 안전(if not exists).
create index if not exists inspection_notes_public_complex_idx
  on public.inspection_notes ((metadata->>'complexId'), created_at desc)
  where is_public = true;

create index if not exists redevelopment_projects_sido_sigungu_idx
  on public.redevelopment_projects (sido, sigungu);
