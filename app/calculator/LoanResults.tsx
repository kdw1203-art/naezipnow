"use client";

/* [1254 · 번들] 대출 계산기의 "결과" 조각 — 매매가를 넣어야 그려지는 칸만 모았다(따로 받는 청크).
 *
 * 왜: /calculator 첫 로드 JS 가 목록 밖 상한 495KB 에 1.6KB 안쪽(493.4KB · 2026-12-08 로컬 실측)이었다. 결과 카드 · 폰 결과
 * 미리보기 줄 · 임장노트/시나리오 단추는 매매가가 들어오기 전에는 그리지 않는다([1015 · 규칙 B] 빈 상태 한 줄) — 첫 화면에
 * 필요 없는 코드(취득세 · 중개보수 · 결론 문장 · 돈의 구성 막대 · ⓘ 설명 · 굴러가는 숫자)를 여기로 옮겨 따로 받는다.
 * calculator-client 가 쉬는 틈에 이 청크를 미리 받아 두므로 매매가를 넣는 순간에는 이미 와 있다.
 * 내용 · 계산 · 마크업은 그대로(calculator-client 에서 옮김). */
import Link from "@/app/components/IntentLink";
import { Explain } from "@/app/components/explain/Explain";
import { FooterNote } from "@/app/components/FooterNote";
import { TweenMoney } from "./TweenMoney";
import { CostBar } from "./CostBar";
import { manwonText } from "@/lib/finance/money";
import {
  ACQ_TAX_BASIS,
  ACQ_TAX_HOW,
  burdenLabel as burdenLabelOf,
  costBreakdown,
  loanConclusion,
  ltvTableLines,
  monthlyPaymentOf,
  priceTierLine,
} from "@/lib/finance/calc-summary";
import { BROKERAGE_BASIS, SALE_HOUSE_BRACKETS, bracketLine, brokerageFeeCap } from "@/lib/finance/brokerage";
import {
  LOAN_RULES_BASIS_LABEL,
  LOAN_RULE_SOURCES,
  acquisitionRateLabel,
  acquisitionTaxOf,
  type LoanLimit,
  type LoanRegion,
  type Ownership,
} from "@/lib/finance/loan-rules";

/* [1052] 최대 대출 계산식 카드도 매매가를 넣어야 그려진다 — 같은 청크로 받는다 */
export { LoanRuleCard } from "./LoanRuleCard";

/** calculator-client 가 넘기는 입력 · 한도 — 나머지(월 상환 · 취득세 · 중개보수 · 필요 현금 · 판정)는 여기서 계산한다 */
export type LoanResultInput = {
  priceN: number;
  region: LoanRegion;
  regionLabel: string;
  ownership: Ownership;
  limit: LoanLimit;
  maxLoan: number;
  loan: number;
  /** 대출 금액(만원) — null 이면 "최대 대출" */
  loanPick: number | null;
  loanPct: number;
  rate: number;
  rateIsLive: boolean;
  effectiveYears: number;
  stressFloor: number | null;
  incomeManwon: number | null;
  cashManwon: number | null;
  existingDebtMonthly: number;
  mortgageSource: string;
  mortgageAsOf: string | null;
};

/* 필요 현금 · 결론 — 미리보기 줄 · 결과 카드 · 단추가 같은 값을 쓴다 */
function cashAndConclusion(r: LoanResultInput) {
  /* 취득세 — 보유 주택 구분·가격 구간·지역(규제지역 추가 구입 중과)의 대략 규칙표로 */
  const acqTax = acquisitionTaxOf(r.priceN, r.ownership, r.region);
  const acqRateLabel = acquisitionRateLabel(r.priceN, r.ownership, r.region);
  /* [1009 · T] 중개보수(법정 상한)를 필요 현금에 넣는다 — 예전 필요 현금은 매매가 − 대출 + 취득세뿐이라 집을 살 때 실제로
     나가는 중개보수(8.4억이면 최대 336만원)가 빠져 있었다. 요율표는 중개보수 계산기와 같은 lib/finance/brokerage. */
  const brokerFee = brokerageFeeCap({ amountWon: r.priceN * 10_000, deal: "sale" });
  const brokerManwon = brokerFee ? brokerFee.feeWon / 10_000 : 0;
  const cashNeeded = r.priceN - r.loan + acqTax + brokerManwon;
  /* [1009 · T] 결론 한 줄(숫자보다 문장 먼저) — 실제 계산값에서(lib/finance/calc-summary) */
  const conclusion = loanConclusion({ limit: r.limit, region: r.region, ownership: r.ownership });
  /* [1008 · M] 월 상환액·총 이자는 이 화면에서 계산한다(서버 왕복 없음) */
  const monthly = monthlyPaymentOf(r.loan, r.rate, r.effectiveYears);
  return { acqTax, acqRateLabel, brokerFee, brokerManwon, cashNeeded, conclusion, monthly };
}

/** [1009 · T] 휴대폰 결과 미리보기 — 입력 칸 맨 끝 sticky(탭바 위). 데스크톱은 옆 칸이 결과라 없다. */
export function LoanResultPreview({ r }: { r: LoanResultInput }) {
  const { cashNeeded, conclusion } = cashAndConclusion(r);
  const { maxLoan, limit } = r;
  return (
    <div className="sticky bottom-[calc(var(--nz-tabbar-offset)+8px)] z-10 md:bottom-4 lg:hidden">
      <a
        href="#calc-result"
        className="glass press flex flex-col gap-1 rounded-2xl px-4 py-2.5 no-underline shadow-[var(--shadow-float)]"
        aria-label={`계산 결과로 이동. 최대 대출 ${manwonText(maxLoan)}, 필요 현금 ${manwonText(cashNeeded)}${
          conclusion.caveat ? `, ${conclusion.caveat}` : ""
        }`}
      >
        <span className="flex items-center gap-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="t-caption font-bold text-text-3">
              {conclusion.caveat ? `최대 대출(LTV ${limit.ltvPct}%)` : "최대 대출"}
            </span>
            <TweenMoney value={maxLoan} className="t-section text-primary" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="t-caption font-bold text-text-3">필요 현금</span>
            <TweenMoney value={cashNeeded} className="t-section text-ink" />
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 t-sub font-bold text-primary">
            결과
            <span aria-hidden="true">↓</span>
          </span>
        </span>
        {/* [1009 · T 리뷰] 숫자만 떠 있는 줄이라 조건도 여기서 같이 말한다(수도권 밖 생애최초 6억원 한도) */}
        {conclusion.caveat && (
          <span className="t-caption break-words font-bold text-warning">{conclusion.caveat}</span>
        )}
      </a>
    </div>
  );
}

/** [1009 · T] 결과 한 장 — 결론 한 줄(문장) → 큰 숫자 셋(값이 바뀌면 굴러간다) → 돈의 구성 막대 → 세부 줄. */
export function LoanResultCard({ r }: { r: LoanResultInput }) {
  const { acqTax, acqRateLabel, brokerFee, brokerManwon, cashNeeded, conclusion, monthly } = cashAndConclusion(r);
  const { priceN, maxLoan, loan, loanPick, rate, rateIsLive, effectiveYears, stressFloor, incomeManwon, cashManwon, existingDebtMonthly } = r;
  const totalInterest = loan > 0 ? Math.max(0, monthly * effectiveYears * 12 - loan) : 0;
  /* 돈의 구성 막대 — 실제 계산값에서(lib/finance/calc-summary) */
  const breakdown = costBreakdown({ priceManwon: priceN, loanManwon: loan, acqTaxManwon: acqTax, brokerManwon });

  /* 판정 — 소득을 입력했을 때만 계산 (기존 대출 월 상환액 포함) */
  const monthlyTotal = monthly + Math.max(0, existingDebtMonthly);
  const burden =
    incomeManwon && incomeManwon > 0
      ? Math.round(((monthlyTotal * 12) / incomeManwon) * 100)
      : null;
  const burdenLabel = burdenLabelOf(burden);
  const cashGap = cashManwon && cashManwon > 0 ? cashManwon - cashNeeded : null;

  /* [1009 · T] ⓘ 설명 — "이 화면은 이렇게 계산했어요"는 lib/finance/loan-rules·brokerage 의 표에서 만든다(코드와 같은 말) */
  const ruleSource = `${LOAN_RULE_SOURCES[0].label} · ${LOAN_RULES_BASIS_LABEL}`;
  const ltvHow = [
    "최대 대출 = min(LTV × 매매가, 가격 구간 한도)",
    ...ltvTableLines(),
    priceTierLine(),
    "실제 한도는 DSR·소득·신용·은행 심사로 더 낮을 수 있음.",
  ];
  const cashHow = [
    "필요 현금 = 매매가 − 대출 + 취득세 + 중개보수(법정 상한)",
    "등기 비용(국민주택채권·인지세 등)과 이사비는 제외.",
  ];
  const monthlyHow = [
    "월 상환액 = 대출 × r ÷ (1 − (1 + r)^−n), r 은 연 금리 ÷ 12, n 은 기간(년) × 12",
    rateIsLive
      ? "금리는 은행별 공시 금리(변동, 없으면 고정) 범위의 중간값을 평균한 값."
      : "금리는 공시를 불러오지 못해 직접 정한 가정치.",
    "총 이자 = 월 상환액 × 개월 수 − 대출",
  ];
  const brokerHow = [
    `중개보수 상한 = 매매가 × 상한요율(한도액이 있으면 그 금액까지)${brokerFee ? `. 이 집은 ${brokerFee.rateLabel}` : ""}`,
    `주택 매매 요율: ${bracketLine(SALE_HOUSE_BRACKETS)}`,
  ];
  const burdenHow = [
    "이 화면의 부담률 = (월 상환액 + 기존 대출 월 상환액) × 12 ÷ 연 소득",
    "30% 이하 적정 · 40% 이하 주의 · 그 위는 위험(이 화면의 구분).",
    stressFloor !== null
      ? `은행 DSR 심사는 금리에 스트레스 금리(하한 ${stressFloor}%)를 더해 따로 계산. 한도가 더 줄 수 있음.`
      : "은행 DSR 심사는 이 계산과 별개. 한도가 더 줄 수 있음.",
  ];

  /* 어려운 말(LTV·취득세·원리금균등·중개보수·DSR) 옆에 ⓘ — 누르면 정의와 "이 화면은 이렇게 계산했어요"(코드와 같은 식).
     [--text-3] 덮어쓰기: ⓘ 단추 색(var(--text-3))이 어두운 면에서 흐려 결과 패널 안에서만 ai-muted 로 읽게 한다. */
  return (
    <section
      id="calc-result"
      className="rise-in-1 ai-panel flex scroll-mt-24 flex-col gap-4 rounded-3xl p-[18px] shadow-[0_14px_36px_rgba(16,28,54,.22)] max-md:p-3.5 [--text-3:var(--ai-muted)]"
      aria-label="계산 결과"
    >
      <div className="flex flex-col gap-1">
        <p className="t-section break-words text-ai-text">{conclusion.sentence}</p>
        {/* [1009 · T 리뷰 · 법령] 확정할 수 없는 금액이면 조건을 결론 바로 밑에(수도권 밖 생애최초 6억원 한도 — calc-summary) */}
        {conclusion.caveat && (
          <p className="t-sub break-words font-bold text-on-navy-amber">{conclusion.caveat}</p>
        )}
        {/* [1213 간결 · 8] 계산 근거 문장 → 푸터 각주 */}
        <FooterNote label="대출 계산" as="p" className="t-sub break-words text-ai-muted">
          {conclusion.basis} · {LOAN_RULES_BASIS_LABEL}
        </FooterNote>
      </div>

      <div className="flex flex-col gap-3 border-t border-ai-muted/30 pt-4">
        <div className="min-w-0">
          <div className="flex items-center gap-0.5 t-sub text-ai-muted">
            최대 대출
            <Explain term="ltv" how={ltvHow} source={ruleSource} label="최대 대출·LTV" />
          </div>
          <TweenMoney value={maxLoan} className="mt-0.5 block t-display text-ai-accent" />
          {loanPick !== null && loan < maxLoan && (
            <div className="mt-0.5 t-sub text-ai-muted">
              대출 <b className="t-num font-bold text-ai-text">{manwonText(loan)}</b> 기준
            </div>
          )}
        </div>
        {/* [1213 간결 · 8] 결과 숫자 셋 — 월 상환 · 총이자 · 필요 현금(예전 총이자는 아래 세부 줄에 있었다) */}
        <dl className="m-0 grid grid-cols-3 gap-3 max-md:gap-2">
          <div className="min-w-0">
            <dt className="flex items-center gap-0.5 t-sub text-ai-muted">
              월 상환
              <Explain
                term="wonligeum-gyundeung"
                how={monthlyHow}
                source={rateIsLive ? `${r.mortgageSource}${r.mortgageAsOf ? ` · ${r.mortgageAsOf} 기준` : ""}` : undefined}
                label="월 상환액"
              />
            </dt>
            <dd className="m-0">
              {loan > 0 ? (
                <TweenMoney value={monthly} className="mt-0.5 block t-section text-ai-text" />
              ) : (
                <span className="mt-0.5 block t-section text-ai-text">대출 없음</span>
              )}
              <span className="block t-caption text-ai-muted">
                {rate}% · {effectiveYears}년
              </span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="t-sub text-ai-muted">총이자</dt>
            <dd className="m-0">
              <span className="mt-0.5 block t-section t-num text-ai-text">{loan > 0 ? manwonText(totalInterest) : "0원"}</span>
              <span className="block t-caption text-ai-muted">{effectiveYears}년 합계</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="flex items-center gap-0.5 t-sub text-ai-muted">
              필요 현금
              <Explain
                title="필요 현금"
                body="대출 말고 내 돈으로 준비해야 하는 금액."
                how={cashHow}
                source={`${ACQ_TAX_BASIS} · ${BROKERAGE_BASIS}`}
              />
            </dt>
            <dd className="m-0">
              <TweenMoney value={cashNeeded} className="mt-0.5 block t-section text-ai-text" />
              <span className="block t-caption text-ai-muted">세금·중개 포함</span>
            </dd>
          </div>
        </dl>
      </div>

      {breakdown && (
        <div className="border-t border-ai-muted/30 pt-4">
          <CostBar breakdown={breakdown} />
        </div>
      )}

      <div className="flex flex-col gap-1.5 border-t border-ai-muted/30 pt-3 t-sub text-ai-muted">
        <dl className="m-0 flex flex-col gap-1.5">
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-0.5">
              취득세 ({acqRateLabel})
              <Explain term="chwideukse" how={ACQ_TAX_HOW} source={ACQ_TAX_BASIS} size={12} />
            </dt>
            <dd className="m-0 t-num font-bold text-ai-text">{manwonText(acqTax)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="flex items-center gap-0.5">
              중개보수 상한{brokerFee ? ` (${brokerFee.rateLabel})` : ""}
              <Explain
                title="중개보수(법정 상한)"
                body={[
                  "중개사무소에 내는 보수의 법정 최고액. 실제 보수는 이 금액 안에서 협의하고 부가세 10%는 별도.",
                  "직거래라면 0원.",
                ]}
                how={brokerHow}
                source={BROKERAGE_BASIS}
                size={12}
              />
            </dt>
            <dd className="m-0 t-num font-bold text-ai-text">{manwonText(brokerManwon)}</dd>
          </div>
          {cashGap !== null && (
            <div className="flex justify-between gap-2">
              <dt>보유 현금 대비</dt>
              <dd className={`m-0 t-num font-bold ${cashGap >= 0 ? "text-ai-success" : "text-ai-danger"}`}>
                {cashGap >= 0 ? `충분 (+${manwonText(cashGap)})` : `부족 (${manwonText(cashGap)})`}
              </dd>
            </div>
          )}
          {burden !== null && burdenLabel !== null ? (
            <div className="flex justify-between gap-2">
              <dt className="flex items-center gap-0.5">
                <span>
                  소득 대비 부담 (연 {incomeManwon?.toLocaleString("ko-KR")}만
                  {existingDebtMonthly > 0 ? " · 기존 대출 포함" : ""})
                </span>
                <Explain
                  term="dsr"
                  how={burdenHow}
                  size={12}
                  label="소득 대비 부담"
                  source={stressFloor !== null ? `금융위원회 10·15 대책(스트레스 금리 하한 ${stressFloor}%) · ${LOAN_RULES_BASIS_LABEL}` : undefined}
                />
              </dt>
              <dd className="m-0 t-num font-bold text-ai-accent">
                {burden}% · {burdenLabel}
              </dd>
            </div>
          ) : null}
        </dl>
        {/* [1015 · 규칙 B] "'3. 내 형편'에 연 소득을 넣으면 …" 사용법 문장 삭제 — 3번 칸 제목이 같은 말을 한다 */}
      </div>
    </section>
  );
}

/** CTA 조건 전달 — 임장노트 메모 프리셋 · 시나리오 딥링크 파라미터 */
export function LoanResultLinks({ r }: { r: LoanResultInput }) {
  const { acqRateLabel, cashNeeded, conclusion, monthly } = cashAndConclusion(r);
  const { priceN, regionLabel, ownership, maxLoan, limit, loan, rate, rateIsLive, effectiveYears, loanPct, incomeManwon } = r;
  const memoDraft = [
    "대출 계산 조건 (내집나우 계산기)",
    `- 매매가 ${manwonText(priceN)} · ${regionLabel} · ${ownership}`,
    `- 최대 대출 ${manwonText(maxLoan)} (LTV ${limit.ltvPct}%${limit.capManwon !== null ? ` · 가격 구간 한도 ${manwonText(limit.capManwon)}` : ""}) · ${LOAN_RULES_BASIS_LABEL}${
      conclusion.caveat ? ` · ${conclusion.caveat}` : ""
    }`,
    `- 대출 ${manwonText(loan)} · 금리 ${rate}%${rateIsLive ? "(공시 평균)" : "(가정)"} · ${effectiveYears}년 원리금균등 · 월 약 ${manwonText(monthly)}`,
    `- 필요 현금 약 ${manwonText(cashNeeded)} (취득세 ${acqRateLabel} · 중개보수 상한 포함)`,
  ].join("\n");
  const noteHref = `/notes/new?memo=${encodeURIComponent(memoDraft)}`;
  const scenarioHref = `/analysis/scenario?ltv=${loanPct}&rate=${rate}${
    incomeManwon && incomeManwon > 0 ? `&income=${incomeManwon}` : ""
  }`;
  return (
    <div className="rise-in-3 flex flex-col gap-1.5 sm:flex-row">
      <Link
        href={noteHref}
        className="flex min-h-[44px] flex-1 items-center justify-between rounded-lg bg-primary-soft px-4 py-[11px]"
      >
        <span className="t-body font-bold text-primary">이 조건으로 임장노트에 저장</span>
        <span className="t-body font-bold text-primary">›</span>
      </Link>
      {/* 계산기→시나리오 연결 (15h) — 현재 조건(대출비율·금리·소득)을 딥링크로 전달 */}
      <Link
        href={scenarioHref}
        className="flex min-h-[44px] flex-1 items-center justify-between rounded-lg border border-line bg-surface px-4 py-[11px]"
      >
        <span className="t-body font-bold text-text-1">이 조건으로 시장·대출 시나리오 보기</span>
        <span className="t-body font-bold text-text-2">›</span>
      </Link>
    </div>
  );
}
