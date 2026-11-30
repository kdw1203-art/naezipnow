import { eokManParts } from "@/lib/format/eok-man";

/* [1219 · 3] 큰 가격 — "10억"은 크게, 뒤의 "8,250만"은 한 단계 작게(네이버 부동산·토스 관례).
 * 값은 만원 정수(국토부 신고 단위) · 문자열 규칙은 lib/format/eok-man(formatEokMan)과 같다.
 * 서버 컴포넌트(훅 없음). 1억 미만이면 만 단위를 큰 글자로 쓴다.
 *   <PriceBig manwon={108250} />               10억 8,250만
 *   <PriceBig manwon={108250} size="display" /> 큰 머리 숫자
 */
export type PriceBigSize = "section" | "title" | "display";

const BIG: Record<PriceBigSize, string> = {
  section: "t-section",
  title: "t-title",
  display: "t-display",
};
const SMALL: Record<PriceBigSize, string> = {
  section: "t-body",
  title: "t-section",
  display: "t-title",
};

export function PriceBig({
  manwon,
  size = "title",
  unit = "만",
  empty = "—",
  className = "",
}: {
  manwon: number | null | undefined;
  size?: PriceBigSize;
  /** 끝 단위 — 목록·표는 "만"(기본), 문장은 "만원" */
  unit?: "만" | "만원";
  empty?: string;
  className?: string;
}) {
  const p = eokManParts(manwon);
  const won = unit === "만원" ? "원" : "";
  if (!p) return <span className={`price-big t-num ${BIG[size]} ${className}`.trim()}>{empty}</span>;
  if (p.eok === 0) {
    return (
      <span className={`price-big t-num font-bold ${BIG[size]} ${className}`.trim()}>
        {p.man.toLocaleString("ko-KR")}만{won}
      </span>
    );
  }
  return (
    <span className={`price-big t-num font-bold ${BIG[size]} ${className}`.trim()}>
      {p.eok.toLocaleString("ko-KR")}억{p.man === 0 ? won : ""}
      {p.man > 0 && (
        <span className={`price-big-man ${SMALL[size]}`}>
          {" "}
          {p.man.toLocaleString("ko-KR")}만{won}
        </span>
      )}
    </span>
  );
}

export default PriceBig;
