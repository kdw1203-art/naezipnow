-- [적용 2026-12-08 07:0x KST] CREATE INDEX CONCURRENTLY 는 트랜잭션 안에서 못 돌아 MCP execute_sql 로 넣었다 — supabase_migrations 원장 행 없음(인덱스는 valid 확인).
/* [1251 · 4] 동네 글 · 뉴스 목록 질의의 정렬 인덱스 — board_posts (created_at desc) WHERE board_type='community' AND is_published.

   ── 왜 ────────────────────────────────────────────────────────────────
   목록 질의(lib/newui/board-posts.ts fetchBoardPosts — readTownPosts · readBoardPosts · 뉴스 허브):
     WHERE board_type = 'community' AND is_published = true ORDER BY created_at DESC LIMIT 300
   운영 실측(2026-12-07 · 읽기 전용 카탈로그): board_posts 의 인덱스는 pkey · external_key · title/ai_summary 트라이그램(GIN) 넷뿐이다
   — 예전 board_posts_board_type_idx 는 새 DB(11-10)에 없다. 그래서 매번 표 전체(417행 · 표+TOAST+인덱스 8.4MB)를 읽고 정렬했다.
   제안 1251-4 의 실측: 평균 0.28초 · 최대 7.1초 · 14시간 1,517회(오늘 02:39 UTC 이후에도 평균 176ms · 최대 1.1초).
   같은 PR 에서 "full" 조회가 `*` 대신 화면이 쓰는 열만 읽게 바꿨다(ai_summary 666B · ai_keywords · image_url 등 미사용 열 제외).

   ── 적용(문장 하나 · 트랜잭션 밖 — CREATE INDEX CONCURRENTLY 는 트랜잭션 블록 안에서 못 돈다) ──
   1) 아래 문장. 417행이라 1초 안. 실패하면 INVALID 인덱스가 남으니 `drop index concurrently if exists public.board_posts_community_pub_created_idx;` 뒤 다시.
   2) 확인(ANALYZE 없이 EXPLAIN 만): explain select id from public.board_posts where board_type='community' and is_published order by created_at desc limit 300;
      → Index Scan using board_posts_community_pub_created_idx (Sort 없음)
   잠금: CONCURRENTLY — 읽기·쓰기를 막지 않는다. 쓰기(뉴스 적재 · 글 작성)는 인덱스 유지 비용만 조금 는다(하루 수십 행). */
create index concurrently if not exists board_posts_community_pub_created_idx
  on public.board_posts (created_at desc)
  where board_type = 'community' and is_published = true;
