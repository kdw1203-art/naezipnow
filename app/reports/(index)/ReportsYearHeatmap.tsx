import Link from "@/app/components/IntentLink";
import type { HeatCell, HeatYear } from "@/lib/reports/year-heat";
import { FooterNote } from "@/app/components/FooterNote";

/* [1118 · 월간 리포트 달력] 연도별 30줄 목록 → 해마다 1~12월 칸(GitHub 기여 달력 · 아실 월별 거래량 · 증권 앱 히트맵 꼴).
   칸 = 그 달 리포트 링크 · 큰 글자 = 거래 건수(만 단위) · 작은 글자 = 집계 지역 수. 색 진하기 = 그 해 안 상대 크기(lib/reports/year-heat).
   신고 기한 전 달은 점선 칸 + "신고 중"(색을 매기지 않는다) · 리포트가 없는 달은 빈 칸. 서버 조각(JS 0). */

/* 단계별 파랑 섞음(%) — 3·4단만 흰 글자(대비 4.5:1 이상이 되는 진하기), 0~2단은 짙은 글자 */
const LEVEL_MIX = { 0: 6, 1: 15, 2: 28, 3: 75, 4: 92 } as const;
/* [1253 · 38] 3·4단 칸 — 파랑을 흰 면(surface)에 섞으면 92% 칸도 #1472d0 이라 한지 글자(on-dark) 대비 4.29:1(기준 4.5 · 48곳)이었다.
   파랑을 남색(--brand-navy)에 섞어 칸을 더 깊게 — 3단 65% · 4단 50%: 라이트 7.6 · 9.1:1, 다크 4.9 · 6.4:1(다크는 예전 3.0~4.1) */
const DEEP_MIX = { 3: 65, 4: 50 } as const;

function countLabel(n: number): string {
  return n >= 10_000 ? `${(n / 10_000).toFixed(1)}만` : n.toLocaleString("ko-KR");
}

function Cell({ c, month }: { c: HeatCell | null; month: number }) {
  if (!c) {
    return (
      <span className="flex min-h-[68px] flex-col justify-between rounded-xl border border-dashed border-line p-2 t-caption text-text-3" aria-hidden="true">
        {month}월
      </span>
    );
  }
  const open = c.level === -1;
  /* [1253 · 11] 색 없는 칸의 꼬리표 — 집계 지역이 적은 달은 "일부 지역"(lib/reports/coverage), 신고 기한 전은 "신고 중" */
  const tag = c.partial ? "일부 지역" : open ? "신고 중" : null;
  const mix = open ? 0 : LEVEL_MIX[c.level as 0 | 1 | 2 | 3 | 4];
  const dark = mix >= 70;
  return (
    /* [1253 · G2] aria-label 이 보이는 글("3월 · 1.2만 · 17곳")을 덮어 낭독 이름과 어긋났다(label-content-name-mismatch 54칸) —
       보이는 글이 그대로 이름이 되고, 화면에 없는 해 · 리포트 · 정확한 건수만 뒤에 sr-only 로. relative = sr-only(absolute)의 기준 상자를 칸으로 */
    <Link
      href={`/reports/${c.ym}`}
      prefetch={false}
      className={`press relative flex min-h-[68px] flex-col justify-between rounded-xl p-2 no-underline transition-transform hover:-translate-y-px ${
        open ? "border border-dashed border-primary/40 bg-surface" : ""
      }`}
      style={
        open
          ? undefined
          : {
              background: dark
                ? `color-mix(in srgb, var(--primary) ${DEEP_MIX[c.level as 3 | 4]}%, var(--brand-navy))`
                : `color-mix(in srgb, var(--primary) ${mix}%, var(--surface))`,
            }
      }
    >
      <span className={`flex flex-wrap items-center justify-between gap-x-1 t-caption font-bold ${dark ? "text-on-dark" : "text-text-2"}`}>
        {c.month}월
        {tag && <span className="whitespace-nowrap rounded bg-primary-soft px-1 text-primary">{tag}</span>}
      </span>
      <span className={`t-section t-num ${dark ? "text-on-dark" : "text-ink"}`}>{countLabel(c.txCount)}</span>
      <span className={`t-caption t-num ${dark ? "text-on-dark" : "text-text-3"}`}>{c.regionCount}곳</span>
      <span className="sr-only">
        {" "}· {c.ym.slice(0, 4)}년 실거래 리포트 · {c.txCount.toLocaleString("ko-KR")}건
      </span>
    </Link>
  );
}

function heatHasPartial(years: HeatYear[]): boolean {
  return years.some((y) => y.partialMonths > 0);
}

export function ReportsYearHeatmap({ years }: { years: HeatYear[] }) {
  return (
    <div className="flex flex-col gap-4">
      {years.map((y, yi) => {
        /* 가장 오래된 해는 집계가 시작된 달부터(앞의 빈 칸 줄을 그리지 않는다) */
        const start = yi === years.length - 1 ? Math.max(0, y.cells.findIndex((c) => c !== null)) : 0;
        return (
        <section key={y.year} id={`y${y.year}`} aria-labelledby={`y${y.year}-h`} className="card scroll-mt-24 rounded-2xl p-[var(--pad-card)]">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h2 id={`y${y.year}-h`} className="t-section text-ink">
              {y.year}년 <span className="t-sub font-medium text-text-3">{y.months}개월</span>
            </h2>
            <span className="t-sub t-num text-text-3">
              합계 {y.total.toLocaleString("ko-KR")}건
              {/* [1253 · 11] 집계 범위가 다른 달이 섞인 해 — 합계를 다른 해와 견주지 않게 */}
              {y.partialMonths > 0 ? ` · 일부 지역 ${y.partialMonths}개월 포함` : ""}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
            {y.cells.slice(start).map((c, i) => (
              <Cell key={i + start} c={c} month={i + start + 1} />
            ))}
          </div>
        </section>
        );
      })}
      <FooterNote as="p" className="m-0 px-1 t-caption text-text-3">
        {/* [1213 간결] 범례 한 줄 */}
        큰 글자 = 매매 신고 · 작은 글자 = 집계 지역
      </FooterNote>
      <FooterNote as="p" className="m-0 px-1 t-caption text-text-3">
        색 = 그 해 안 크기 · 점선 = 신고 기한(30일) 전
        {/* [1253 · 11] */}
        {heatHasPartial(years) ? " · 일부 지역 = 집계 지역이 적은 달(색 · 비교 제외)" : ""}
      </FooterNote>
    </div>
  );
}
