-- [1254 · 3] 주간 신고가 탐지(lib/market/price-highs readFreshGroups · hours=168)의 "새 매매" 조회가 statement timeout(57014) —
-- 운영 12-03 · 12-08 02:00Z /api/cron/weekly-market-post · /api/cron/social-autopost "[weekly-highs] 신고가 탐지 실패".
-- 조건은 created_at > now()-168h AND contract_ym >= 직전달. 지금 쓰는 mt_trade_apt_created_idx(created_at)는 적재 시각 범위를
-- 통째로 훑는다 — 지난 7일에 과거 계약 백필이 35.8만 행 들어와(계약월 조건에 맞는 건 2.1만 행) 색인 35.8만 칸을 읽고
-- 그중 27.6만 칸은 가시성 지도가 비어 표까지 다녀왔다: 8,634ms · 디스크 29,081블록(EXPLAIN ANALYZE, 12-08 09:2xZ).
-- 계약월을 앞 키로 두면 최근 두 달(2.7만 칸)만 훑고 적재 시각은 색인 안에서 거른다 — 백필 행은 표를 읽지 않는다.
-- 작게: INCLUDE 없이 두 키만(가시성 지도가 빈 최근 행은 INCLUDE 가 있어도 표를 읽는다 — 얻는 게 없다).
-- 적용 뒤(12-08 09:28Z): 이 색인 2.1만 칸 · 첫 실행 603ms(디스크 1,857블록) · 다시 40ms(2,630블록 전부 캐시). 색인 7.5MB · 만들기+분석 약 72초.
create index if not exists mt_trade_apt_ym_created_idx
  on public.market_transactions (contract_ym, created_at)
  where transaction_type = 'trade' and property_type = 'apartment' and is_cancelled = false;

-- 통계가 12-01 21:06 에 멈춰 있다(12-07 재시작 뒤 자동 분석 0회 · 기본 문턱 10% = 37.7만 행 변경). 계약월 12월 · 최근 적재 시각이
-- 히스토그램 밖이라 플래너가 "최근 창"을 272행으로 보고 있었다(실제 35.8만) — 새 색인을 고르게 지금 한 번 분석하고,
-- 자동 분석 문턱을 2%(약 7.5만 행 변경)로 낮춰 최근 달 통계가 며칠씩 낡지 않게 한다(표 재작성 없음 · 설정만).
alter table public.market_transactions set (autovacuum_analyze_scale_factor = 0.02);
analyze public.market_transactions;
