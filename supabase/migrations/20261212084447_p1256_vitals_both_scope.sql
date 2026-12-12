-- [1256 · D2] Web Vitals 쌍둥이 줄 — 리포터가 "첫 화면 줄 = 문서 줄"인 쌍을 scope 'both' 한 줄로 보낸다. 읽는 쪽을 맞춘다.
--
-- ── 왜 ────────────────────────────────────────────────────────────────
--   운영 public.web_vitals 3일(2026-12-09 ~ 12-12 · 258행): (metric · value · path · created_at)이 같은 묶음 54개 · 남는 줄 56개(21.7%).
--   그중 51개는 scope 만 doc / route 로 다른 한 쌍이다(값 · 요소 · 등급 · nav_type 까지 같고 같은 insert — 같은 비콘).
--   979(20260909000000_web_vitals_scope_route_attribution)가 화면 단위 줄(route)과 문서 단위 줄(doc)을 따로 남기게 했는데,
--   화면을 옮기지 않은 방문은 두 단위가 같은 값을 잰다. 두 번 등록 · 두 번 전송 · 재시도가 아니다(문서당 한 번 걸쇠 ·
--   리포터는 app/layout 한 곳 · 숨김과 pagehide 가 겹쳐도 문서 줄은 한 번). 나머지 3개는 한 방문에서 같은 화면을 다시 연
--   soft-nav 줄(CLS 0)이라 실제로 화면 방문이 여럿이다 — 그대로 둔다.
--   단위를 가리지 않는 public.web_vitals_weekly(관리 › 트래픽 주간 p75)는 그 쌍을 두 표본으로 세고 화면 줄까지 섞었다.
--
-- ── 무엇을 ─────────────────────────────────────────────────────────────
--   앱(1256 · D2 커밋 · lib/metrics/vitals-route mergeScopeTwins)은 보내기 직전 한 묶음 안에서 글자 그대로 같은 쌍만
--   scope 'both' 한 줄로 바꾼다(값이 하나라도 다르면 그대로). 읽는 쪽:
--   1) ops.cwv_page_check — 화면 단위 CLS · INP 와 문서 단위 LCP 에 'both' 를 센다. 정의의 나머지는 한 글자도 바꾸지 않는다
--      (기준 줄 두 개가 각각 정확히 한 번 있을 때만 바꾸고, 이미 바뀌었으면 아무것도 하지 않는다 — 1040 과 같은 방식).
--   2) public.capture_seo_field_perf_rum 은 이미 `scope is distinct from 'route'` 라 'both' 를 문서 단위로 센다 — 손대지 않는다.
--      앱의 관리 화면(lib/metrics/vitals-scope vitalRowUsable)은 같은 커밋에서 'both' 를 센다.
--   3) public.web_vitals_weekly — 주간 시계열과 같은 단위(문서 · both · 옛 표본 NULL)만: scope is distinct from 'route'.
--      열 이름 · 형 · 순서와 권한은 그대로(service_role 만 읽기). 지난 주들의 쌍둥이도 문서 줄 하나로만 세게 된다.
--   4) web_vitals.scope 설명에 'both' 를 적는다.
--   적용 전 확인(12-12 · 읽기만): 두 기준 줄 각 1회 · 바꾼 정의에 새 줄 각 1회 · 옛 줄 0회 · 바뀐 조회 본문(28일 창 · 화면별)과
--   뷰 본문이 오류 없이 돈다. 뷰 이번 주(12-07~): CLS 표본 190 → 67 · INP 53 → 24 · LCP 91 그대로(화면 줄 · 쌍둥이 빠짐).
--   참고: ops.cwv_page_check 는 지금 부르는 곳이 없다(pg_cron 작업 · 다른 함수 · 앱 0) — 또 운영에 없는 ops.cwv_normalize_path 를
--   불러 돌리면 실패한다(42883). 그대로 두고(이 파일의 일이 아니다) 단위 조건만 맞춰 둔다 — 다시 켤 때 'both' 를 놓치지 않게.
--
-- ── 순서 ───────────────────────────────────────────────────────────────
--   앱 배포 전에 적용해도 · 뒤에 적용해도 된다. 먼저 적용해도 지금 줄(route · doc)의 집계는 그대로다(조건을 넓히기만 한다).
--   앱이 먼저 나가면 적용 전까지 주간 뷰가 'both' 줄을 예전처럼 한 번 센다(쌍둥이 두 번보다 낫다) · cwv_page_check 는 위처럼 쉬고 있다.
--
-- ── 되돌리기 ───────────────────────────────────────────────────────────
--   cwv_page_check 의 두 줄을 (scope = 'route' and metric in ('CLS','INP')) / or (scope = 'doc'   and metric = 'LCP') 로,
--   뷰는 where 의 scope 조건을 뺀다(20260804012512_web_vitals_weekly_view).

do $mig$
declare
  d text;
  a_route constant text := $q$(scope = 'route' and metric in ('CLS','INP'))$q$;
  a_doc   constant text := $q$or (scope = 'doc'   and metric = 'LCP')$q$;
  n_route constant text := $q$(scope in ('route','both') and metric in ('CLS','INP')) /* [1256 · D2] both = 첫 화면 줄 = 문서 줄 */$q$;
  n_doc   constant text := $q$or (scope in ('doc','both') and metric = 'LCP')$q$;
begin
  d := pg_get_functiondef('ops.cwv_page_check(integer,integer,integer)'::regprocedure);
  if position('[1256 · D2]' in d) > 0 then
    raise notice '1256 · D2: 이미 적용됨';
    return;
  end if;
  if (length(d) - length(replace(d, a_route, ''))) / length(a_route) <> 1
     or (length(d) - length(replace(d, a_doc, ''))) / length(a_doc) <> 1 then
    raise exception '1256 · D2: 기준 줄이 정확히 한 번씩 있지 않다 — 정의가 바뀌었다. 적용하지 않는다';
  end if;
  execute replace(replace(d, a_route, n_route), a_doc, n_doc);
end
$mig$;

create or replace view public.web_vitals_weekly as
select
  (date_trunc('week', created_at at time zone 'Asia/Seoul'))::date as week_start,
  metric,
  count(*)::bigint as samples,
  percentile_cont(0.75::double precision) within group (order by (value::double precision)) as p75
from public.web_vitals
where created_at >= now() - interval '84 days'
  -- [1256 · D2] 주간 시계열의 단위 = 문서 하나(doc · both · 옛 표본 NULL) — 화면 줄을 섞으면 한 방문이 여러 표본이 된다
  and scope is distinct from 'route'
group by 1, 2;

revoke all on public.web_vitals_weekly from anon, authenticated;
grant select on public.web_vitals_weekly to service_role;

comment on column public.web_vitals.scope is
  '이 줄이 재는 단위 — route=화면 하나 / doc=문서(방문) 하나 / both=둘 다(첫 화면 줄 = 문서 줄이라 리포터가 한 줄로 합침, 1256) / NULL=2026-09-09 이전 옛 표본(화면 귀속 어긋남, 979)';
