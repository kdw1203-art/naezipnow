/* [1012 · 규칙 8] font-bold(800) → font-bold(700) — 굵기 3단(400·500·700). 이 파일의 모든 자리에 적용. */
import Link from "@/app/components/IntentLink";
import { buildComplexTxSlug, regionDistrictKey, type ComplexSummary } from "@/lib/market/complex-transactions";
import { complexHrefFromNames } from "@/lib/seo/complex-slug";
import { formatEokMan } from "@/lib/format/eok-man";

/* [1009 · H] 지역 화면 단지 목록 — 네이버 부동산 단지 목록처럼 한 행 = 한 단지(누르면 단지 화면).
 *
 * 왜: 예전엔 /complex/browse 와 같이 쓰는 표(ComplexSummaryTable, min-width 560px)라 390px 휴대폰에서 카드 안
 * 가로 스크롤이 생겼고, 단지 이름만 링크라 행을 눌러도 반응이 없었다. 최근 실거래가는 "12.3억" 식으로 줄여
 * 12억 4,500만과 12억 2,000만이 같은 얼굴이었다. 여기서는
 *   · 행 전체가 링크 + 눌림(.press) + 마우스 기기에서만 배경 반응,
 *   · 한 건의 가격 = 정밀 표기(formatEokMan "12억 4,500만") · 평균 평당가 = 짧은 표기 + "평균",
 *   · 숫자는 세로로 줄 서게 tabular-nums(.t-num).
 * 표는 /complex/browse 가 계속 쓴다(그쪽 파일은 건드리지 않는다). 서버 컴포넌트 · JS 없음. */

function shortYm(ym: string): string {
  return ym.length === 6 ? `${ym.slice(2, 4)}.${ym.slice(4)}` : ym;
}

export function RegionComplexList({
  summaries,
  regionId,
  failed = false,
  showDistrict = false,
}: {
  summaries: ComplexSummary[];
  regionId: string;
  failed?: boolean;
  /** [1256 · D1] 목록이 여러 구에 걸치면(부천: 원미 · 소사 · 오정) 줄마다 구 이름 — 같은 이름의 다른 단지("두산")를 가른다.
      접힌 5줄 · 펼친 30줄이 같게 보이도록 판정은 화면(page.tsx)이 전체 목록으로 한 번 한다. */
  showDistrict?: boolean;
}) {
  if (failed) {
    return (
      <p className="py-6 text-center t-body text-text-3">단지별 실거래 불러오기 실패 · 잠시 후 다시</p>
    );
  }
  if (summaries.length === 0) {
    return <p className="py-6 text-center t-body text-text-3">이 지역에서 수집된 단지별 매매 실거래 없음</p>;
  }
  return (
    /* [1015 · 규칙 I] 단지별 실거래 목록 = 리퀴드 판
       [1230 · B12] 흰 카드 안 파란 판(이중 테두리 · 파란 바탕 · 파란 가격) → 판 없이 줄만(data-tone="plain" · 가격은 잉크).
       동 · 지역 실거래 화면의 표와 같은 면 */
    <ul className="lq-panel mt-2 flex flex-col divide-y" data-tone="plain">
      {summaries.map((s) => {
        const href = s.regionName
          ? complexHrefFromNames(s.regionName, s.complexName)
          : `/complex/tx/${buildComplexTxSlug(s.complexName, regionId)}`;
        /* [1215 · 1줄로] 소유자 "1줄 이상은 1줄로" — 대표 면적 · 평균 평당가를 걷고 연식 · 12개월 건수만(한 줄 · 넘치면 말줄임).
           면적은 오른쪽 최근 거래 줄(㎡)이, 평당가는 단지 화면이 말한다. */
        const meta = [
          showDistrict && s.regionName ? regionDistrictKey(s.regionName) : null,
          s.buildYear ? `${s.buildYear}년` : null,
          `12개월 ${s.txCount12m.toLocaleString("ko-KR")}건`,
        ].filter(Boolean);
        return (
          /* [1256 · D1] 열쇠 = 표기 + 이름 — 여러 구를 함께 읽으면 같은 이름이 두 줄일 수 있다 */
          <li key={`${s.regionName}|${s.complexName}`}>
            <Link
              href={href}
              className="press flex items-start justify-between gap-3 py-2.5 no-underline"
            >
              <span className="flex min-w-0 flex-col">
                <span className="t-body font-bold text-ink break-words">{s.complexName}</span>
                {/* 조각 단위로만 줄바꿈 — "평균 평당 / 1.5억"처럼 한 값이 두 줄로 갈라지지 않게.
                    [1054] 구분점·빈칸은 nowrap 밖에 둔다 — 안에 있으면 조각 사이에도 줄바꿈 자리가 없어
                    한 줄이 통째로 오른쪽 값 열 위로 넘쳤다(폰 390 실측 · 긴 단지 이름). */}
                <span className="truncate t-caption text-text-3">
                  {meta.map((m, i) => (
                    <span key={i}>
                      {i > 0 ? " · " : ""}
                      <span className="whitespace-nowrap">{m}</span>
                    </span>
                  ))}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end text-right">
                <span className="t-body font-bold t-num text-ink">
                  {formatEokMan(s.latestAmountKrw / 10_000)}
                </span>
                <span className="t-caption tabular-nums text-text-3">
                  {shortYm(s.latestYm)}
                  {s.latestAreaM2 !== null ? ` · ${s.latestAreaM2.toFixed(0)}㎡` : ""}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default RegionComplexList;
