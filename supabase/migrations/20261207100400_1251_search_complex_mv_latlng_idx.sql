-- [적용 2026-12-08 07:0x KST] CREATE INDEX CONCURRENTLY 는 트랜잭션 안에서 못 돌아 MCP execute_sql 로 넣었다 — supabase_migrations 원장 행 없음(인덱스는 valid 확인).
/* [1251 · 5] market_agg.search_complex_mv 좌표 범위 인덱스 — 지도 인기 단지(popular_complexes, 20261207220422)의 화면 범위 거르기용.

   ── 왜 ────────────────────────────────────────────────────────────────
   popular_complexes 가 이제 이 MV(42,338행 · 25MB)만 읽는다. 지도는 늘 화면 범위(위도·경도 사각형)를 넘기므로
   (lat, lng) 범위 인덱스가 있으면 그 사각형 안 단지만 읽는다(서울 한 구 화면 = 수백 행). 좌표 없는 단지는 인기 목록에
   안 나오므로 부분 인덱스(lat is not null)로 작게 둔다. MV 는 매일 19:50 UTC 에 CONCURRENTLY 로 갱신되고, 인덱스는 갱신을 따라간다.

   ── 적용(문장 하나 · 트랜잭션 밖 — CREATE INDEX CONCURRENTLY 는 트랜잭션 블록 안에서 못 돈다) ──
   1) 아래 문장. 4만 2천 행이라 수 초. 새벽 갱신(04:50 KST) 시각은 피한다. 실패하면 INVALID 인덱스가 남으니
      `drop index concurrently if exists market_agg.search_complex_mv_latlng;` 뒤 다시.
   2) 확인(ANALYZE 없이): explain select * from public.popular_complexes(37.48, 37.53, 127.0, 127.07, 10);
      → Bitmap/Index Scan using search_complex_mv_latlng
   잠금: CONCURRENTLY — MV 읽기를 막지 않는다. */
create index concurrently if not exists search_complex_mv_latlng
  on market_agg.search_complex_mv (lat, lng)
  where lat is not null and lng is not null;
