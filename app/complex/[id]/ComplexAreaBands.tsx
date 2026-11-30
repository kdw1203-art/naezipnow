/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import { Fineprint } from "@/app/components/Fineprint";
import { ExplainLazy as Explain } from "./ExplainLazy";
import { formatKrwManwon } from "@/lib/format/krw";
import { formatEokMan } from "@/lib/format/eok-man";
import { shortYm } from "@/lib/format/short";
import type { AreaBandRow } from "@/lib/complex/complex-store";
import { loadAreaBands, logSectionFailure, withSectionBudget } from "./section-loaders";
import { AreaTextLazy as AreaText } from "./AreaTextLazy";

/* D5 — 면적대별 시세표 허브 승격. market_transactions 실거래 면적 구간별 최근가·평균가.
   실거래 없으면 렌더 생략(사실 우선).

   단, "실거래가 없다"와 "지금 못 불러왔다"는 다른 사실이다. 예전엔 조회가 실패해도
   .catch(() => []) 로 빈 배열이 되어 섹션이 통째로 사라졌고, 사용자에게는 이 단지에
   신고된 거래가 없는 것처럼 보였다. 실패는 실패라고 적는다.

   [1009 · C] 표기 표준 — "최근"·"최저~최고"는 **한 건의 실거래**라 반올림 없이("29억 6,750만", formatEokMan),
   "평균"만 짧은 표기("28.4억", eok1)로 "평균"이라고 적는다(예전엔 셋 다 "8.4억"이라 12억 4,500만과 12억 5,000만이
   같아 보였다). 390px 에서 4열 표가 가로로 밀리던 것(min-w 420 + 스크롤)을 면적대 한 줄 = 한 칸 목록으로 바꿨다.
   면적은 사용자 단위(㎡/평 — 붙은 뒤 쿠키로), "시세" 낱말은 실거래만 있는 곳이라 "실거래가"로. 용어 링크는
   화면을 떠나지 않는 ⓘ 설명으로. 보기(AreaBandsView)는 데이터만 받는다(하네스·테스트). */

/** 평균 — 짧은 표기(eok1) */
function avg(m: number): string {
  return formatKrwManwon(m, { style: "eok1" });
}

function ymLabel(s: string): string {
  return s.length === 6 ? `${s.slice(0, 4)}.${s.slice(4)}` : s;
}

/** [1215 · 32] 막대 안 범위 칸의 짧은 표기("17.7억") */
function short(m: number): string {
  return formatKrwManwon(m, { style: "short" });
}

/** [1215 · 32] 0~100 사이 백분율(소수 1자리) — 막대 자리 */
function pct(v: number, lo: number, hi: number): number {
  if (!(hi > lo)) return 50;
  return Math.round(Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100)) * 10) / 10;
}

export function AreaBandsView({ bands, compact = false }: { bands: readonly AreaBandRow[]; compact?: boolean }) {
  const wrap = compact ? "rise-in-1" : "rise-in-5 mt-6";
  if (bands.length === 0) return null;
  /* 항목 17 — 평균은 표본 기간 전체 거래의 평균이다. 기준 기간을 명기한다. */
  const firstYm = bands.reduce((min, b) => (b.firstYm < min ? b.firstYm : min), bands[0].firstYm);
  const latestYm = bands.reduce((max, b) => (b.latestYm > max ? b.latestYm : max), bands[0].latestYm);
  const totalCount = bands.reduce((s, b) => s + b.count, 0);
  const period = firstYm === latestYm ? ymLabel(latestYm) : `${ymLabel(firstYm)}~${ymLabel(latestYm)}`;
  /* [1215 · 32] 평형별 가격 = 가로 막대 하나 — 모든 면적대가 같은 눈금(가장 싼 최저 ~ 가장 비싼 최고) 위에
     최저~최고 막대 + 최근 거래 점. 예전엔 면적대마다 세 줄 글(건수 · 평균 / 최근 · 달 / 최저~최고)이 숫자 표처럼 쌓였다.
     [1215 · 9] 파란 테두리 판(lq-panel blue — "골라진 칸"처럼 보였다) → 흰 카드 안 평범한 줄 */
  const lo = Math.min(...bands.map((b) => b.minManwon));
  const hi = Math.max(...bands.map((b) => b.maxManwon));

  return (
    <section className={wrap}>
      <h2 className="mb-1.5 px-0.5 t-section text-ink">
        면적대별 실거래가{" "}
        <span className="t-sub font-medium text-text-3">{bands.length}구간</span>
      </h2>
      <ul className="card m-0 flex list-none flex-col gap-3 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3">
        {bands.map((b) => {
          const left = pct(b.minManwon, lo, hi);
          const right = pct(b.maxManwon, lo, hi);
          const dot = pct(b.latestManwon, lo, hi);
          return (
            <li key={b.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="t-body font-bold text-ink">
                  <AreaText band={b.label} />
                </span>
                <span className="t-body font-bold text-ink tabular-nums">
                  <span className="t-caption font-medium text-text-3">최근 </span>
                  {formatEokMan(b.latestManwon)}
                </span>
              </div>
              <div
                role="img"
                aria-label={`최저 ${formatEokMan(b.minManwon)} · 최고 ${formatEokMan(b.maxManwon)} · 최근 ${formatEokMan(b.latestManwon)}`}
                className="relative h-2 rounded-full bg-bg"
              >
                <span
                  aria-hidden="true"
                  /* [1229 · E13] 최저~최고 띠 — 파랑 대신 잉크(최근 점은 진한 잉크 그대로) */
                  className="absolute inset-y-0 rounded-full bg-ink/20"
                  style={{ left: `${left}%`, width: `${Math.max(2, right - left)}%` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink"
                  style={{ left: `${dot}%` }}
                />
              </div>
              <div className="t-caption text-text-3 tabular-nums">
                {b.count.toLocaleString("ko-KR")}건 · 평균 {avg(b.avgManwon)}
                {b.minManwon !== b.maxManwon ? ` · ${short(b.minManwon)}~${short(b.maxManwon)}` : ""} · {shortYm(b.latestYm)}
              </div>
            </li>
          );
        })}
      </ul>
      {/* [1036 · 밀도] 두 줄 기준 설명 → 접힘(ⓘ 두 개는 접힘 안에 그대로) */}
      <Fineprint className="mt-1 px-1">
        <span className="flex flex-wrap items-center gap-x-1">
          <span className="inline-flex items-center">
            전용면적
            <Explain term="jeonyongmyeonjeok" />
          </span>
          구간 · {period} 계약분 {totalCount.toLocaleString("ko-KR")}건 기준 ·
          <span className="inline-flex items-center">
            해제 신고
            <Explain term="haejegeorae" how="해제된 거래는 건수·평균·최저·최고에서 모두 제외" />
          </span>
          제외 · 평균은 표본 기간 전체 거래의 산술평균
        </span>
      </Fineprint>
    </section>
  );
}

export async function ComplexAreaBands({
  complexId,
  compact = false,
}: {
  complexId: string;
  /** 상단 배치 시 여백·패딩을 줄여 밀도 확보 */
  compact?: boolean;
}) {
  /* [968 · 1] 공유 예산 3초 — 넘기면 아래 실패 갈래("불러오지 못했어요")로 간다 */
  const bands = await withSectionBudget(loadAreaBands(complexId)).then(
    (data) => ({ ok: true as const, data }),
    (e: unknown) => {
      logSectionFailure("면적대별 시세", e);
      return { ok: false as const };
    },
  );
  const wrap = compact ? "rise-in-1" : "rise-in-5 mt-6";
  if (!bands.ok) {
    return (
      <section className={wrap}>
        <h2 className="mb-1.5 px-0.5 t-section text-ink">면적대별 실거래가</h2>
        <p className="card rounded-2xl px-4 py-3.5 t-body text-text-3">면적대별 실거래가 불러오기 실패 · 잠시 후 다시</p>
      </section>
    );
  }
  return <AreaBandsView bands={bands.data} compact={compact} />;
}
