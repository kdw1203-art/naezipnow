-- [1253 · 15] "지도 지표"(map-metrics)를 은퇴 소스로 표시한다 — 데이터 한 줄만 바꾼다(구조 · 함수 · 권한 변경 없음).
-- reporting.pipeline_health 의 'map_metric_refresh' 줄은 map_metric_refresh_runs 를 센다. 2026-11-10 새 프로젝트로 다시 지은 뒤
-- 이 표에 실행 기록이 한 건도 없고(실행 0 · 성공 없음), 앱 코드는 map_metric_snapshots 를 읽지 않는다.
-- 그래서 "한 번도 성공 못 한 수집" 목록에 고칠 것 없는 줄로 늘 남았다(2026-12-07 점검 6종 중 하나).
-- 행을 숨기지 않고 retired 플래그만 붙인다(20260813010523 관례) — 다시 돌기 시작하면 last_started 가 그대로 보인다.
-- 수집 점검(ops.ingest_no_success_check)은 market_ingest_log 만 보므로 이 줄과 무관하다.
insert into reporting.retired_sources (source, note) values
  ('map-metrics', '[1253 · 15] 새 프로젝트(2026-11-10) 이후 map_metric_refresh_runs 실행 0 · 앱은 map_metric_snapshots 를 읽지 않음. 되살리려면 갱신 예약부터')
on conflict (source) do update set note = excluded.note;
