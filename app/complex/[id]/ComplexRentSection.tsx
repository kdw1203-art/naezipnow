/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import { loadRentHistory, withSectionBudget } from "./section-loaders";
import type { ComplexRentHistory } from "@/lib/market/complex-rent";
import { formatKrwWon } from "@/lib/format/krw";
import { hubRanges, ymLongKo, ymShortDot } from "@/lib/complex/hub-price";
import { ScrubLineLazy } from "@/app/components/viz/ScrubLineLazy";
import { ExplainLazy as Explain } from "./ExplainLazy";
import { jeonseRatioTrend, ratioTrendLine, type RatioPoint } from "@/lib/complex/jeonse-ratio-trend";
import { FooterNote } from "@/app/components/FooterNote";

/* [#94 잔여] 단지 전월세 이력 — 지역 페이지 전월세 탭(1회차)의 단지 버전.
   market_transactions(rent) 를 (region_name, complex_name) 등치로 읽어
   월별 전세 보증금 중앙값 · 월세(보증금/월세) 중앙값 · 건수를 표로 보여 준다.
   0건이면 섹션 미표시, 조회 실패도 미표시(없음을 지어내지 않고, 실패 문구로
   페이지를 채우지도 않는다 — 곁다리 섹션의 관례: UpcomingSupply 와 동일).

   [1009 · C] 표기 표준 — 파일 안의 지역 포맷터(fmtEok·fmtManwon)를 걷고 공용 포맷터(lib/format/krw)를 바로 쓴다.
   여기 숫자는 전부 **중앙값(요약)**이라 짧은 표기("11.3억"·"260만")가 표준이고, 열 이름에 "중앙값"을 적는다.
   표 위에 전세 보증금 중앙값 추이(ScrubLine — 누르고 끌면 그 달 값·건수, 1~2건 달은 속 빈 점)를 얹었다: 12줄 표를
   위아래로 읽어야 보이던 흐름을 한 번에 본다. 차트 청크는 허브 가격 추이와 같은 것을 나눠 쓴다(라우트 번들 밖). */

/** [1254 · 6] 폰에서 처음 펴 두는 달 수 — 나머지는 "이전 N개월 더 보기" */
const MOBILE_HEAD = 6;

/** 원 → "11.3억" · "9,800만" — 중앙값(요약)이라 짧은 표기 */
const eok1 = (krw: number | null) => formatKrwWon(krw, { style: "eok1" });

/** 달력으로 이은 달(과거 → 최신) — 신고 없는 달은 비운다(지어내지 않는다) */
function calendarMonths(first: string, last: string): string[] {
  const out: string[] = [];
  let y = Number(first.slice(0, 4));
  let m = Number(first.slice(4, 6));
  const endY = Number(last.slice(0, 4));
  const endM = Number(last.slice(4, 6));
  while ((y < endY || (y === endY && m <= endM)) && out.length < 60) {
    out.push(`${y}${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** [1179] 전세가율 선 — 서버가 그리는 작은 SVG(차트 청크 없음). 값 없는 달에서 선을 끊는다 */
function RatioSpark({ points, label }: { points: readonly RatioPoint[]; label: string }) {
  const vals = points.map((p) => p.pct).filter((v): v is number => v !== null);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const W = 300;
  const H = 48;
  const x = (i: number) => (points.length <= 1 ? W / 2 : (i / (points.length - 1)) * (W - 8) + 4);
  const y = (v: number) => (hi === lo ? H / 2 : H - 6 - ((v - lo) / (hi - lo)) * (H - 12));
  const segs: string[] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.pct === null) {
      if (cur.length > 1) segs.push(cur.join(" "));
      cur = [];
    } else cur.push(`${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`);
  });
  if (cur.length > 1) segs.push(cur.join(" "));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-12 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
      {segs.map((s) => (
        <polyline key={s} points={s} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      ))}
      {points.map((p, i) =>
        p.pct === null ? null : <circle key={p.ym} cx={x(i)} cy={y(p.pct)} r="2" fill="var(--primary)" />,
      )}
    </svg>
  );
}

export function RentView({
  hist,
  name,
  trades,
}: {
  hist: ComplexRentHistory;
  name: string;
  /** [1179] 매매(해제 제외) — 전세가율 추이용. 없으면 추이 칸을 그리지 않는다 */
  trades?: readonly { ym: string; man: number }[] | null;
}) {
  if (hist.months.length === 0) return null;
  /* [1179] 전세가율 추이 — 카드와 같은 규칙(최근 6개월 표본 중앙 · 각 3건 이상)을 달마다 */
  const ratio = trades
    ? jeonseRatioTrend(
        trades,
        hist.samples.filter((x) => x.monthlyKrw === 0).map((x) => ({ ym: x.ym, depositKrw: x.depositKrw })),
      )
    : [];
  const ratioLine = ratioTrendLine(ratio);
  const ratioValued = ratio.filter((r) => r.pct !== null).length;
  const shown = hist.months.slice(0, 12);
  const jeonseTotal = hist.months.reduce((s, m) => s + m.jeonseCount, 0);
  const wolseTotal = hist.months.reduce((s, m) => s + m.wolseCount, 0);

  /* 전세 보증금 중앙값 추이 — months 는 최신 먼저라 뒤집어 달력으로 잇는다 */
  const byYm = new Map(hist.months.map((m) => [m.month, m]));
  const sortedYm = [...byYm.keys()].sort();
  const yms = sortedYm.length ? calendarMonths(sortedYm[0], sortedYm[sortedYm.length - 1]) : [];
  const jeonseValues = yms.map((ym) => {
    const m = byYm.get(ym);
    return m && m.jeonseCount > 0 && m.jeonseMedianDepositKrw != null ? Math.round(m.jeonseMedianDepositKrw / 10_000) : null;
  });
  const jeonseCounts = yms.map((ym) => byYm.get(ym)?.jeonseCount ?? 0);
  const valued = jeonseValues.filter((v) => v != null).length;

  /* [1254 · 6] 폰 월별 줄 — 앞 6개월은 펼쳐 두고, 나머지는 "더 보기" 안에 같은 꼴로 */
  const mobileRow = (m: (typeof shown)[number]) => (
    <li key={m.month} className="flex flex-col gap-1 py-2.5">
      <span className="t-sub font-bold text-ink tabular-nums">{ymDot(m.month)}</span>
      <div className="flex items-baseline justify-between gap-3 t-body">
        <span className="shrink-0 text-text-3">전세</span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="font-bold text-ink tabular-nums">{eok1(m.jeonseMedianDepositKrw)}</span>
          <span className="t-sub text-text-2 tabular-nums">{m.jeonseCount > 0 ? `${m.jeonseCount}건` : "—"}</span>
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3 t-body">
        <span className="shrink-0 text-text-3">
          월세 <span className="t-caption">보증금/월세</span>
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="font-bold text-ink tabular-nums">
            {m.wolseCount > 0
              ? `${eok1(m.wolseMedianDepositKrw)} / ${formatKrwWon(m.wolseMedianMonthlyKrw)}`
              : "—"}
          </span>
          <span className="t-sub text-text-2 tabular-nums">{m.wolseCount > 0 ? `${m.wolseCount}건` : "—"}</span>
        </span>
      </div>
    </li>
  );

  return (
    /* [968 · 7] cv-auto — 뷰포트 밖이면 레이아웃·페인트를 미룬다(page.tsx 주석 참고) */
    <section className="cv-auto rise-in-5 mt-6 max-md:mt-3">
      <h2 className="mb-2 flex flex-wrap items-center gap-x-1 px-1 t-section text-ink">
        전월세 실거래
        <Explain
          title="전월세 실거래"
          how={[
            "월세가 0원인 신고는 전세, 그 밖은 월세로 나눠 그 달 보증금·월세의 중앙값(가운데 값)을 적는다. 한두 건의 특이 거래에 평균보다 덜 끌려간다.",
            "면적 미가중(평형 구성이 다른 달끼리는 차이가 날 수 있다).",
            "신고분에는 갱신·신규 계약이 섞여 있고, 최근 1~2개월은 신고 지연으로 적게 잡힐 수 있다.",
          ]}
          source={`국토교통부 전월세 실거래 신고 · ${hist.periodLabel}`}
        />
        <span className="t-sub font-medium text-text-3">
          {hist.periodLabel} · 전세 {jeonseTotal.toLocaleString("ko-KR")}건 · 월세{" "}
          {wolseTotal.toLocaleString("ko-KR")}건
          {/* [970 · B-41] 건수는 기간 전체 합인데 표는 12개월만 — 그 차이를 적는다 */}
          {hist.months.length > shown.length ? ` · 표는 최근 ${shown.length}개월` : ""}
          {hist.truncated ? " · 표본 상한 도달" : ""}
        </span>
      </h2>

      {valued >= 2 && (
        <div className="card mb-2 rounded-2xl px-4 py-3.5">
          <ScrubLineLazy
            values={jeonseValues}
            labels={yms.map(ymShortDot)}
            fullLabels={yms.map(ymLongKo)}
            counts={jeonseCounts}
            countLabel="전세"
            fewBelow={3}
            format="eok1"
            tone="primary"
            title="전세 보증금 중앙값"
            caption="면적 혼합"
            ranges={hubRanges(yms.length)}
            defaultRange="all"
            ariaLabel={`${name} 월별 전세 보증금 중앙값 추이`}
            footnote="전월세 신고 월별 중앙값 · 빈 점 = 1~2건"
          />
        </div>
      )}

      {/* [1179] 전세가율 추이 — 값이 있는 달이 둘 이상일 때만. 못 채운 달은 선을 끊는다(지어내지 않는다) */}
      {ratioLine && ratioValued >= 2 && (
        <div className="card mb-2 flex flex-col gap-1.5 rounded-2xl px-4 py-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="t-sub font-bold text-ink">전세가율 추이</span>
            <span className="t-sub font-bold tabular-nums text-ink">{ratioLine}</span>
          </div>
          <RatioSpark points={ratio} label={`${name} 전세가율 추이`} />
          <span className="t-caption text-text-3">
            6개월 전세 중앙 ÷ 매매 중앙 · 각 3건 이상
          </span>
        </div>
      )}

      {/* [968 · 6] 767px 이하 — 월별 2행 카드. md+ 는 아래 표. */}
      {/* [1230 · B5] 파란 판(lq-panel blue) → 흰 카드 안 줄(아래 PC 표 · 위 그래프 카드와 같은 면). 줄마다 되풀이되던 "중앙값 · 건수"
          (12개월이면 12번)는 카드 머리 한 번 · 이름표는 "전세" · "월세(보증금/월세)"로 짧게 */}
      <div className="card rounded-2xl px-4 pb-1 pt-2.5 md:hidden">
        <p className="m-0 flex items-baseline justify-between gap-2 t-caption text-text-3">
          <span>계약월</span>
          <span>중앙값 · 건수</span>
        </p>
        <ul className="lq-panel m-0 flex list-none flex-col divide-y p-0" data-tone="plain">
          {shown.slice(0, MOBILE_HEAD).map(mobileRow)}
        </ul>
        {/* [1254 · 6] 폰 단지 화면 6,095px 중 이 표가 약 1,400px(12개월 × 세 줄) — 최근 6개월만 펴고 나머지는 접는다(서버 마크업 · JS 0) */}
        {shown.length > MOBILE_HEAD && (
          <details className="group" data-rent-more="">
            <summary className="press flex min-h-11 cursor-pointer list-none items-center justify-center border-t border-line t-sub font-bold text-primary group-open:hidden [&::-webkit-details-marker]:hidden">
              이전 {shown.length - MOBILE_HEAD}개월 더 보기
            </summary>
            <ul className="lq-panel m-0 flex list-none flex-col divide-y border-t border-line p-0" data-tone="plain">
              {shown.slice(MOBILE_HEAD).map(mobileRow)}
            </ul>
          </details>
        )}
      </div>
      <div className="card hidden overflow-x-auto rounded-2xl px-4 py-2 md:block">
        <table className="w-full min-w-[520px] t-body">
          <thead>
            <tr className="border-b border-line text-left t-sub text-text-3">
              <th className="py-2 pr-3 font-semibold">계약월</th>
              <th className="py-2 pr-3 text-right font-semibold">전세 보증금 중앙값</th>
              <th className="py-2 pr-3 text-right font-semibold">전세 건수</th>
              <th className="py-2 pr-3 text-right font-semibold">월세 중앙값 (보증금/월세)</th>
              <th className="py-2 text-right font-semibold">월세 건수</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.month} className="border-b border-divider last:border-0">
                <td className="py-2.5 pr-3 font-bold text-ink tabular-nums">{ymDot(m.month)}</td>
                <td className="py-2.5 pr-3 text-right font-bold text-ink tabular-nums">
                  {eok1(m.jeonseMedianDepositKrw)}
                </td>
                <td className="py-2.5 pr-3 text-right text-text-2 tabular-nums">
                  {m.jeonseCount > 0 ? m.jeonseCount : "—"}
                </td>
                <td className="py-2.5 pr-3 text-right font-bold text-ink tabular-nums">
                  {m.wolseCount > 0
                    ? `${eok1(m.wolseMedianDepositKrw)} / ${formatKrwWon(m.wolseMedianMonthlyKrw)}`
                    : "—"}
                </td>
                <td className="py-2.5 text-right text-text-2 tabular-nums">{m.wolseCount > 0 ? m.wolseCount : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* [1029 · 6] 낱말 꼴 각주 · [1107] 주의 세 가지(신고 지연 · 갱신 혼합 · 면적 미가중)는 제목 옆 ⓘ 풀이가 이미 말한다 — 각주는 출처 · 가장 큰 주의 하나 */}
      <FooterNote as="p" className="t-caption mt-1.5 px-1 text-text-3">출처 국토교통부 전월세 신고 · 최근 1~2개월은 적게 잡힐 수 있음</FooterNote>
    </section>
  );
}

function ymDot(ym: string): string {
  return ym.length === 6 ? `${ym.slice(0, 4)}.${ym.slice(4)}` : ym;
}

export async function ComplexRentSection({
  region,
  name,
  trades,
}: {
  region: string;
  name: string;
  trades?: readonly { ym: string; man: number }[] | null;
}) {
  let hist: ComplexRentHistory | null = null;
  try {
    // [949] 본문이 미리 띄운 같은 인자의 조회를 그대로 받는다(section-loaders)
    // [968 · 1] 공유 예산 3초 — 넘기면 아래 catch 로 접힌다(실패와 같은 취급)
    hist = await withSectionBudget(loadRentHistory(region, name));
  } catch {
    return null; // 곁다리 섹션 — 못 읽으면 접는다 (본문 실거래와 달리 페이지 정체성이 아님)
  }
  if (!hist || hist.months.length === 0) return null;
  return <RentView hist={hist} name={name} trades={trades} />;
}
