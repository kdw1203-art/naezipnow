/* [1028] 비고에 직거래·등기 배지(국토교통부 거래유형·등기일자 — 2026년 계약분부터 원문에 있다). 직거래는 당사자끼리 맺은
   계약이라 값이 주변 거래와 크게 다를 수 있다 — 표가 그 사실을 적는다(가격은 그대로 둔다).
   폰(390px): 배지 둘이 한 줄에 서면 오른쪽 끝이 표 밖으로 잘렸다(표 최소 폭 360 > 보이는 폭 349). 최소 폭을 낮추고
   배지 안쪽 여백을 폰에서 줄였다. 그래도 모자라면(360px 폰 · 배지 셋) 비고 칸 안에서 줄을 바꾼다 — 잘리지 않는다.
   [1024 · 단지 상세] 최근 실거래 표 — 계약일·타입·층·가격·비고(신고가 배지 · 해제 취소선). 시안 mock1024/complex-d.
   서버 조각. 행 재료는 complex-v2-model.recentDealRows(타입별 신고가 = tx-extremes, 한 건뿐인 타입은 배지 없음).
   해제 신고 행은 취소선 + "해제" 배지 규칙만 둔다 — getComplexDeals 는 해제분(is_cancelled)을 읽지 않아 지금은 오지 않는다.
   면적은 ㎡ 로 그리고 붙은 뒤 설정(평)이면 바뀐다(AreaTextLazy). */
import { Fineprint } from "@/app/components/Fineprint";
import Link from "@/app/components/IntentLink";
import { formatEokMan } from "@/lib/format/eok-man";
import { dealDateLabel, floorLabel } from "@/lib/complex/deal-format";
import { AreaTextLazy as AreaText } from "./AreaTextLazy";
import type { RecentDealRow } from "./complex-v2-model";

export function RecentDealsTable({
  rows,
  total,
  allHref,
  failed = false,
  historyHref = null,
  collapsed = false,
  band = null,
}: {
  rows: readonly RecentDealRow[];
  /** 기간 안 매매 건수(해제 제외) — 모르면 null */
  total: number | null;
  /** "전체 N건 ›" 목적지(실거래 탭) */
  allHref: string;
  /** 실거래 조회 실패 — "없음"과 다른 문장 */
  failed?: boolean;
  /** [1108] 국토부 실거래 이력(/complex/tx/…) — 같은 단지명 매칭이 있을 때만. 예전엔 표 아래 따로 선 카드 한 장이었다 */
  historyHref?: string | null;
  /** [1213 간결 · 33] 그래프가 위에 있으면 표는 접어 둔다(머리 한 줄 = 펼치기 하나 · 한 단). 그래프가 없으면 펼친 채 */
  collapsed?: boolean;
  /** [1219 · 31] "내 평형만" 거름 — 거래 가장 많은 타입(그래프 기본 타입과 같은 키)과 그 타입의 최근 6건(같은 재료 · 같은 순서) */
  band?: { key: number; rows: readonly RecentDealRow[] } | null;
}) {
  /* [1219 · 31] "내 평형만" — JS 없이 체크 상자 하나(group-has-[:checked]/deals)로 거른다(첫 로드 JS 0 · 라우트 상한 435KB).
     그래프의 타입 고르기는 따로 받는 청크 안의 상태라 이 서버 표가 읽을 수 없다 — 그래서 거래 가장 많은 타입(= 그래프가 처음 여는 타입)으로
     거르고 그 이름을 단추에 적는다(내 평형만 · 84㎡). 켜면 그 타입의 최근 6건(폰 · PC 같은 수): 표의 10건 가운데 그 타입 줄 앞 6개 +
     모자라면 더 이른 그 타입 거래(band.rows 뒤쪽 — 표 10건보다 모두 이르다)를 이어 붙인다. 전부 같은 타입이면 단추를 두지 않는다. */
  const bandMatch = band ? rows.filter((r) => r.typeM2 === band.key).length : 0;
  const showBand = band != null && band.rows.length > 0 && rows.some((r) => r.typeM2 !== band.key);
  const bandExtras = showBand && band ? band.rows.slice(Math.min(bandMatch, band.rows.length)) : [];
  let matchSeen = 0;
  const head = (
    <>
      <h2 id="recent-deals-title" className="t-section text-ink">
        최근 실거래
      </h2>
      {/* [1054] 표에는 해제 신고 행(취소선)이 함께 실리는데 머리는 "해제 제외"라고만 적혀 어긋났다 — 건수에만 (해제 제외)를 붙이고
          해제 행이 있으면 그 사실을 적는다 */}
      <span className="t-caption text-text-3 tabular-nums">
        매매 ·{" "}
        {showBand && band ? (
          <>
            <span className="group-has-[:checked]/deals:hidden">전체 타입</span>
            <span className="hidden group-has-[:checked]/deals:inline">
              <AreaText unitM2={band.key} /> 최근 {band.rows.length}건
            </span>
          </>
        ) : (
          "전체 타입"
        )}
        {total != null ? ` · ${total.toLocaleString("ko-KR")}건(해제 제외)` : ""}
        {rows.some((r) => r.cancelled) ? " · 해제 신고는 취소선" : ""}
      </span>
    </>
  );
  const body = (
    <>
      {rows.length === 0 ? (
        <p className="mt-2 rounded-lg bg-bg px-3 py-4 text-center t-body text-text-3">
          {failed ? "실거래 불러오기 실패 · 잠시 후 다시" : "아직 신고된 매매 실거래 없음"}
        </p>
      ) : (
        <>
        {showBand && band && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            {/* [1219 · 31] 토글 하나 — 켜짐은 한지 면(그래프 타입 탭과 같은 꼴 · 채움 파랑 아님) */}
            <label className="press inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-line bg-surface px-3 t-sub font-bold text-text-2 has-[:checked]:border-brand-hanji-ink has-[:checked]:bg-brand-hanji has-[:checked]:text-brand-hanji-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary">
              <input type="checkbox" className="sr-only" />
              내 평형만 · <AreaText unitM2={band.key} />
            </label>
            <span className="t-caption text-text-3">거래 가장 많은 타입</span>
          </div>
        )}
        <div className="-mx-1 mt-2 overflow-x-auto px-1">
          <table className="w-full min-w-[300px] border-collapse t-body">
            <thead>
              <tr className="text-left t-caption text-text-3">
                <th scope="col" className="border-b border-line py-1.5 pr-2 font-semibold">계약일</th>
                <th scope="col" className="border-b border-line py-1.5 pr-2 font-semibold">타입</th>
                <th scope="col" className="border-b border-line py-1.5 pr-2 font-semibold">층</th>
                <th scope="col" className="border-b border-line py-1.5 pr-2 text-right font-semibold">가격</th>
                <th scope="col" className="border-b border-line py-1.5 font-semibold">비고</th>
              </tr>
            </thead>
            <tbody>
              {[...rows, ...bandExtras].map((r, i) => {
                const muted = r.cancelled ? "text-text-3" : "text-text-1";
                /* [1219 · 31] 켜면: 그 타입 앞 6줄만(폰에서 접혀 있던 줄도 편다) · 나머지 줄은 숨김 · 이어 붙인 줄은 켤 때만.
                   group-has 쪽 규칙이 max-md:hidden · hidden 보다 선택자 무게가 커서(0,2,0 > 0,1,0) 켜면 그쪽이 이긴다 */
                const extra = i >= rows.length;
                const m = showBand && !extra && band && r.typeM2 === band.key ? matchSeen++ : -1;
                const bandCls = !showBand
                  ? ""
                  : extra
                    ? " hidden group-has-[:checked]/deals:table-row"
                    : m < 0 || m >= 6
                      ? " group-has-[:checked]/deals:hidden"
                      : i >= 6
                        ? " group-has-[:checked]/deals:max-md:table-row"
                        : "";
                return (
                  <tr
                    key={`${r.ym}-${r.day ?? 0}-${r.man}-${r.typeM2 ?? 0}-${r.floor ?? 0}-${i}`}
                    /* [1036 · 밀도] 폰은 6줄까지 — 나머지는 "전체 N건"으로(데스크톱 10줄 그대로) */
                    className={`border-b border-divider last:border-0${i >= 6 ? " max-md:hidden" : ""}${bandCls}`}
                  >
                    <td className={`whitespace-nowrap py-2 pr-2 tabular-nums ${muted}`}>{dealDateLabel(r.ym, r.day)}</td>
                    <td className={`whitespace-nowrap py-2 pr-2 tabular-nums ${muted}`}>
                      {r.typeM2 != null ? <AreaText unitM2={r.typeM2} /> : "—"}
                    </td>
                    <td className={`whitespace-nowrap py-2 pr-2 tabular-nums ${muted}`}>{floorLabel(r.floor)}</td>
                    <td
                      className={`whitespace-nowrap py-2 pr-2 text-right tabular-nums ${
                        r.cancelled ? "text-text-3 line-through" : "t-num text-ink"
                      }`}
                    >
                      {formatEokMan(r.man)}
                    </td>
                    <td className="py-2">
                      {/* [1028] 비고 — 해제 · 신고가 · 직거래 · 등기(국토교통부 실거래 공개 항목). 배지는 사실 명사만(규칙 9) */}
                      <span className="inline-flex flex-wrap items-center gap-1">
                        {r.cancelled ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded-sm bg-bg px-1.5 py-px t-caption font-bold text-text-3 max-md:px-1">해제</span>
                        ) : r.high ? (
                          <span className="inline-flex items-center whitespace-nowrap rounded-sm bg-up-soft px-1.5 py-px t-caption font-bold text-up max-md:px-1">신고가</span>
                        ) : null}
                        {r.direct && (
                          <span className="inline-flex items-center whitespace-nowrap rounded-sm bg-bg px-1.5 py-px t-caption font-bold text-text-2 max-md:px-1">직거래</span>
                        )}
                        {r.rgst && (
                          <span
                            title={`등기 ${r.rgst}`}
                            className="inline-flex items-center whitespace-nowrap rounded-sm border border-line px-1.5 py-px t-caption font-bold text-text-2 max-md:px-1"
                          >
                            등기
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
      {rows.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-x-3">
            <Link href={allHref} className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary">
              전체{total != null ? ` ${total.toLocaleString("ko-KR")}건` : ""} ›
            </Link>
            {historyHref && (
              <Link href={historyHref} className="inline-flex min-h-[24px] items-center t-sub font-bold text-primary">
                국토부 이력 ›
              </Link>
            )}
          </span>
          {/* [1036 · 밀도] 기준 한 줄은 접는다(글은 그대로) */}
          <Fineprint>국토교통부 실거래가 · 신고가 = 타입별 최고가 · 등기 2026년~</Fineprint>
        </div>
      )}
    </>
  );
  /* [1213 간결 · 33] 그래프가 먼저 · 표는 머리 한 줄(펼치기) 뒤로 — 접힘 안에 다른 접힘은 없다(기준 줄은 푸터로 간다 · Fineprint) */
  if (collapsed && rows.length > 0) {
    return (
      <details className="group card rise-in-1 mt-3 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3 group/deals" data-recent-deals="">
        {/* [1230 · 마무리] 운영 캡처: 캡션이 길면(해제 표시까지) › 가 홀로 다음 줄로 떨어졌다 — 머리는 줄 안에서 접히고 › 는 늘 오른쪽 끝 */}
        <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">{head}</span>
          <span aria-hidden="true" className="shrink-0 t-body text-text-3 transition-transform group-open:rotate-90">
            ›
          </span>
        </summary>
        {body}
      </details>
    );
  }
  return (
    <section aria-labelledby="recent-deals-title" className="card rise-in-1 mt-3 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3 group/deals">
      <div className="flex flex-wrap items-center justify-between gap-2">{head}</div>
      {body}
    </section>
  );
}
