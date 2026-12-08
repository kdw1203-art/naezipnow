import { getMortgageRates } from "@/lib/finance/mortgage-rates";
import { PageShell } from "@/app/components/PageShell";
import { CalculatorClient } from "./calculator-client";
import { CalculatorExplainer } from "./CalculatorExplainer";
import { buildPageMetadata } from "@/lib/seo/page-metadata";

/* P2-4: 금리 실연동 — /api/finance/mortgage-rates 가 쓰는 lib 함수를 서버에서 직접
   호출해 클라이언트 계산기에 주입. 실데이터 실패 시 폴백 표 + "예시" 배지. */

/* [1008 · M] 설명을 실제 계산에 맞춘다 — 지역·보유 주택별 한도(10·15 대책 기준)가 이 화면의 핵심이 됐다. */
export const metadata = buildPageMetadata({
  title: "대출 계산기",
  description:
    "집 살 때 최대 대출·필요 현금·월 상환액을 계산합니다. 지역(규제지역·수도권·그 외)과 보유 주택에 따른 LTV와 수도권·규제지역 주택가격 구간 한도(10·15 대책 기준)를 반영합니다.",
  path: "/calculator",
  og: { badge: "계산기", sub: "최대 대출·필요 현금·월 상환액 · 10·15 대책 기준" },
});

/* [1010] 21,600 → 86,400(1일). "공시 금리 캐시 주기와 동일"이라고 적혀 있었지만 실제
   주기는 24시간이다(lib/finance/mortgage-rates.ts TTL_MS = 24 * 3_600_000) — 페이지 TTL 이
   데이터 캐시보다 짧아서, 같은 금리표를 하루 네 번 다시 굽고 있었다. 눈금을 데이터 쪽에
   맞춘다. 나머지(LTV·한도 규칙)는 코드 상수라 배포로만 바뀐다. */
export const revalidate = 86_400;

export default async function CalculatorPage() {
  const mortgage = await getMortgageRates();
  /* [1081 · #13] 계산 방법·예시·확인 사항·관련 — 검색엔진이 읽는 본문(클라이언트 셸의 끝에 꽂는다) */
  /* [1084 · D-056] 설명 블록 왼쪽 정렬 — 전체 폭 계산기와 왼쪽 선을 맞춘다(가운데 720px 이면 선이 어긋났다) */
  /* [1254 · 번들] 셸은 여기(서버)서 — 클라이언트 계산기 안에서 부르면 서버 컴포넌트인 푸터 · 사업자 정보가 브라우저 묶음에 실렸다 */
  return (
    <PageShell breadcrumb="투자 도구 › 대출 계산기" title="대출 계산기" wide>
      <CalculatorClient mortgage={mortgage} after={<div className="w-full max-w-[720px]"><CalculatorExplainer id="loan" /></div>} />
    </PageShell>
  );
}
