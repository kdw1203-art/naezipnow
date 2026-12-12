import { isLegacyProbeSample } from "@/lib/client/probe";
import { getServiceSupabase } from "@/lib/supabase/service";
import { readPaged } from "@/lib/supabase/read-paged";
import { vitalRowUsable } from "@/lib/metrics/vitals-scope";

/* [OPT-41] 성능 매트릭스 — 경로×지표 p75(7일) + LCP 범인 목록.
   총계만 보이던 웹바이탈을 "어느 화면의 어떤 요소" 단위로 내린다.
   attribution 수집(OPT-01)이 쌓이기 전에는 element 칸이 비어 있는 게 정상.

   [979] **2026-09-09 이전 표본(scope IS NULL)은 이 표에서 뺀다.**
   그전 리포터는 보낼 때의 location.pathname 을 실었는데, CLS·INP 는 문서 수명
   전체를 누적하고 페이지가 숨는 순간 확정되므로 한 방문에서 쌓인 값이 **마지막으로
   머문 화면**의 것으로 기록됐다(헤드리스 크롬 재현: 홈에서 쌓인 CLS 0.0199 가
   path=/map 으로 전송). 그 값으로 화면을 줄 세우면 엉뚱한 화면을 고치게 된다.
   지금은 화면 단위 줄(scope='route')과 문서 단위 줄(scope='doc')이 따로 오고,
   지표마다 맞는 단위만 읽는다 — CLS·INP 는 화면, LCP·FCP·TTFB 는 문서(첫 화면). */
export const dynamic = "force-dynamic";

const METRICS = ["LCP", "FCP", "INP", "CLS", "TTFB"] as const;
const THRESHOLD: Record<string, number> = { LCP: 2500, FCP: 1800, INP: 200, CLS: 0.1, TTFB: 800 };

type Row = {
  metric: string;
  path: string | null;
  value: number;
  element: string | null;
  attr_url: string | null;
  scope: string | null;
  user_agent: string | null;
  created_at: string | null;
};

/* [979] 지표별로 어느 단위 줄을 읽는가.
   CLS·INP 는 문서 전체를 누적하므로 화면 단위로 쪼갠 줄이 그 화면의 값이고,
   LCP·FCP·TTFB 는 문서를 연 순간의 값이라 문서 단위 줄이 곧 첫 화면의 값이다. */
/* [1106] 표는 lib/metrics/vitals-scope.ts 로 옮겼다(관리 › 트래픽 카드와 같은 자)
   [1256 · D2] 판정도 그 파일의 vitalRowUsable 하나로 — 합친 줄(scope "both")을 두 화면이 같게 센다 */

function p75(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.75))];
}

async function load() {
  const sb = getServiceSupabase();
  if (!sb) return null;
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  /* [1106] `.limit(20000)` 한 번은 PostgREST 상한 1,000행만 돌려준다 — 쪽으로 끝까지(2만 행 상한) */
  try {
    const paged = await readPaged<Row>(
      (from, to) =>
        sb
          .from("web_vitals")
          .select("metric,path,value,element,attr_url,scope,user_agent,created_at")
          .gte("created_at", since)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      20_000,
    );
    return paged.rows;
  } catch {
    return null;
  }
}

export default async function AdminPerfPage() {
  const rows = await load();
  if (!rows) {
    return <div className="rounded-2xl bg-bg p-6 text-[13px] text-text-2">web_vitals 조회 실패 — DB 상태를 확인하세요.</div>;
  }

  /* [979] 화면 귀속이 어긋난 옛 표본과, 지표에 맞지 않는 단위의 줄을 걸러낸다.
     "몇 건을 왜 뺐는지"는 화면에 적는다 — 조용히 빼면 표본 수가 줄어든 이유를
     아무도 모른다. */
  /* [1043] 점검 로봇 표본을 먼저 뺀다 — 2026-10-06 실측: 7일 450행 중 126행이 운영 화면을 캡처하던 자동 브라우저였다
     (캐시가 빈 채 매번 처음 여는 세션 — /my CLS 0.246 · /search CLS 0.816 · /town LCP 5.9초가 전부 그 표본). lib/client/probe.ts.
     몇 건을 뺐는지는 아래 머리줄에 적는다. */
  const probeRows = rows.filter((r) => isLegacyProbeSample(r.user_agent, r.created_at)).length;
  const humanRows = rows.filter((r) => !isLegacyProbeSample(r.user_agent, r.created_at));
  const legacy = humanRows.filter((r) => r.scope === null).length;
  const usable = humanRows.filter((r) => vitalRowUsable(r.metric, r.scope));

  /* 경로×지표 매트릭스 (표본 3건 미만 경로는 접기) */
  const byPath = new Map<string, Map<string, number[]>>();
  for (const r of usable) {
    const p = (r.path ?? "(unknown)").split("?")[0];
    if (!byPath.has(p)) byPath.set(p, new Map());
    const m = byPath.get(p)!;
    if (!m.has(r.metric)) m.set(r.metric, []);
    m.get(r.metric)!.push(Number(r.value));
  }
  const paths = [...byPath.entries()]
    .map(([p, m]) => ({ path: p, samples: [...m.values()].reduce((a, v) => a + v.length, 0), m }))
    .filter((x) => x.samples >= 3)
    .sort((a, b) => b.samples - a.samples)
    .slice(0, 25);

  /* LCP 범인 — element별 p75·건수 */
  const lcpByElement = new Map<string, number[]>();
  for (const r of usable) {
    if (r.metric !== "LCP" || !r.element) continue;
    const key = `${r.element}${r.attr_url ? ` ← ${r.attr_url.slice(0, 60)}` : ""}`;
    if (!lcpByElement.has(key)) lcpByElement.set(key, []);
    lcpByElement.get(key)!.push(Number(r.value));
  }
  const culprits = [...lcpByElement.entries()]
    .map(([el, vs]) => ({ el, n: vs.length, p: p75(vs) ?? 0 }))
    .sort((a, b) => b.p - a.p)
    .slice(0, 10);

  const fmt = (metric: string, v: number | null) =>
    v == null ? "—" : metric === "CLS" ? v.toFixed(3) : `${Math.round(v)}ms`;

  return (
    /* [1040 · 관리 화면] 이 화면은 밝은 테마 토큰(text-ink · .card)으로 짜였는데 관리 틀은 어두운 바탕이라 제목·설명이 바탕에 묻혀 안 보였다(실측 캡처). 화면 전체를 밝은 종이(bg-bg) 한 장 위에 올린다 — 글자색을 하나하나 바꾸지 않고 설계된 테마 그대로 읽힌다. */
    /* 바깥 틀(layout)이 이미 <main> 이라 여기는 div — main 안의 main 이었다 */
    <div className="space-y-6 rounded-2xl bg-bg p-4 md:p-5">
      <header>
        <h1 className="text-[19px] font-bold text-ink">성능 매트릭스 — 최근 7일 p75</h1>
        {/* [1010] 2026-09-25 이후 수집분은 **세션 단위 표본 추출**이다(리포터가 세션마다 한 번
            주사위를 굴린다 — lib/metrics/vitals-sample.ts, 비율 VITALS_SAMPLE_RATE).
            · 아래 "표본 N건"과 각 행의 표본 수는 **추출된 표본의 개수**다. 실제 방문 수를 알려면
              N / VITALS_SAMPLE_RATE 로 되돌려야 한다(현재 비율이면 ×5).
            · p75 는 보정하지 않는다 — 세션 단위 무작위 추출이라 분포는 그대로다. 지표마다 버렸다면
              한 방문의 LCP 만 남고 CLS·INP 가 빠져 분포가 깨졌겠지만, 그렇게 하지 않는다.
            · 그래서 "표본 3건 미만 경로는 접는다"는 문턱은 이제 실제로는 방문 ~15회에 해당한다.
              문턱을 손대려면 비율과 함께 손댈 것. */}
        <p className="mt-1 text-xs text-text-3">
          표본 {usable.length.toLocaleString()}건 · 기준 초과 셀은 강조 · LCP 범인은 attribution 수집분부터 채워집니다
        </p>
        {probeRows > 0 && (
          <p className="mt-1.5 rounded-lg bg-warning-soft px-3 py-2 t-sub leading-[1.6] text-warning">
            <b>점검 로봇 표본 {probeRows.toLocaleString()}건 제외(1043).</b> 운영 화면을 캡처·점검하던 자동 브라우저의 표본 — 사람 방문 아님
          </p>
        )}
        {legacy > 0 && (
          <p className="mt-1.5 rounded-lg bg-warning-soft px-3 py-2 text-xs leading-[1.6] text-warning">
            <b>옛 표본 {legacy.toLocaleString()}건을 뺐습니다(979).</b> 2026-09-09 이전 수집분은 한 방문에서 쌓인
            CLS·INP 가 <b>마지막으로 머문 화면</b>의 것으로 기록돼, 화면별로 줄 세울 수 없습니다. 새 수집분이
            쌓이는 동안 이 표의 표본 수는 적습니다 — 적은 표본으로 화면을 고치지 마세요.
          </p>
        )}
      </header>

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-line text-left text-text-3">
              <th className="px-3 py-2">경로</th>
              <th className="px-2 py-2 text-right">표본</th>
              {METRICS.map((m) => (
                <th key={m} className="px-2 py-2 text-right">{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paths.map((x) => (
              <tr key={x.path} className="border-b border-line/60">
                <td className="max-w-[220px] truncate px-3 py-1.5 font-mono text-[12px] text-ink">{x.path}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-text-3">{x.samples}</td>
                {METRICS.map((m) => {
                  const v = p75(x.m.get(m) ?? []);
                  const over = v != null && v > THRESHOLD[m];
                  return (
                    <td key={m} className={`px-2 py-1.5 text-right tabular-nums ${over ? "font-bold text-danger" : "text-text-2"}`}>
                      {fmt(m, v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-[13px] font-bold text-ink">LCP 범인 Top 10 (요소 선택자 기준)</h2>
        {culprits.length === 0 ? (
          <p className="mt-2 text-xs text-text-3">
            아직 attribution 표본이 없습니다 — 배포 후 실사용 트래픽이 쌓이면 여기로 들어옵니다.
            (979 이전 표본은 화면 귀속이 어긋나 제외합니다.)
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {culprits.map((c) => (
              <li key={c.el} className="flex items-baseline justify-between gap-3 text-xs">
                <code className="min-w-0 flex-1 truncate text-[12px] text-text-2">{c.el}</code>
                <span className="shrink-0 tabular-nums font-bold text-ink">{Math.round(c.p)}ms</span>
                <span className="shrink-0 tabular-nums text-text-3">×{c.n}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
