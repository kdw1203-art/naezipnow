/**
 * [1230] 집 살 때 계산 셋 — 취득세(정밀) · 청약 가점 · 재건축·재개발 분담금. 전부 순수 함수(만원 단위 입출력).
 *
 * 취득세는 loan-rules 의 acquisitionTaxOf(대출 계산기 안의 근사치 — 지방교육세를 ×1.1 로 어림, 12% 중과·농특세 미반영)와
 * 별개다. 여기는 세목을 나눠 정확히 낸다(근거: 지방세법 제11조·제13조의2·제151조, 농어촌특별세법 제5조,
 * 지방세특례제한법 제36조의3). 규정 확인일: 2026-11-30.
 *  · 일반세율(주택 유상취득): 6억 이하 1% · 6~9억 (가액(억)×2/3−3)% · 9억 초과 3%
 *  · 중과: 조정대상지역 2주택 8%(일시적 2주택은 일반) · 3주택 이상 12% / 비조정 3주택 8% · 4주택 이상 12%
 *  · 지방교육세: 일반 = 취득세율 × 10% · 중과 = 0.4%
 *  · 농어촌특별세(전용 85㎡ 초과만): 일반 0.2% · 8% 중과 0.6% · 12% 중과 1.0%
 *  · 생애최초: 12억 이하 · 취득세 200만원 한도 감면 · 지방교육세는 감면 비율만큼 함께 줄고,
 *    85㎡ 초과면 감면 세액의 20%를 농어촌특별세로 낸다(85㎡ 이하는 비과세).
 *    40세 미만 300만원 상향은 2026 지방세제 개편안(국회 심의 중)이라 반영하지 않는다.
 */

export type HouseCount = 1 | 2 | 3 | 4;

export type AcqTaxInput = {
  /** 취득가액(만원) */
  priceManwon: number;
  /** 취득 후 보유 주택 수(4 = 4주택 이상) */
  houses: HouseCount;
  /** 조정대상지역 */
  adjusted: boolean;
  /** 일시적 2주택(조정 2주택일 때만 의미) */
  temporary2: boolean;
  /** 전용 85㎡ 초과 */
  over85: boolean;
  /** 생애최초(1주택일 때만 의미) */
  firstHome: boolean;
};

export type AcqTaxResult = {
  /** 적용 취득세율(소수, 0.0267 = 2.67%) */
  rate: number;
  heavy: boolean;
  acquisitionTax: number;
  educationTax: number;
  ruralTax: number;
  /** 생애최초 감면액(취득세 기준) */
  firstHomeRelief: number;
  total: number;
  /** 12억 초과로 생애최초 감면이 안 되는 경우 */
  firstHomeOverCap: boolean;
};

export const FIRST_HOME_CAP_MANWON = 120_000;
export const FIRST_HOME_RELIEF_MANWON = 200;

/** 다주택 중과세율 — 중과가 아니면 0 */
export function heavyRate(houses: HouseCount, adjusted: boolean, temporary2: boolean): number {
  if (adjusted) {
    if (houses === 2) return temporary2 ? 0 : 0.08;
    if (houses >= 3) return 0.12;
    return 0;
  }
  if (houses === 3) return 0.08;
  if (houses >= 4) return 0.12;
  return 0;
}

/** 일반세율(주택 유상취득) */
export function standardRate(priceManwon: number): number {
  if (priceManwon <= 60_000) return 0.01;
  if (priceManwon <= 90_000) return ((priceManwon / 10_000) * (2 / 3) - 3) / 100;
  return 0.03;
}

export function computeAcquisitionTax(i: AcqTaxInput): AcqTaxResult {
  const p = Math.max(0, i.priceManwon);
  const hv = heavyRate(i.houses, i.adjusted, i.houses === 2 && i.adjusted && i.temporary2);
  const rate = hv || standardRate(p);
  let acquisitionTax = p * rate;
  let educationTax = hv ? p * 0.004 : p * rate * 0.1;
  let ruralTax = i.over85 ? p * (hv === 0.12 ? 0.01 : hv === 0.08 ? 0.006 : 0.002) : 0;

  let firstHomeRelief = 0;
  const firstEligible = i.firstHome && i.houses === 1 && !hv;
  const firstHomeOverCap = firstEligible && p > FIRST_HOME_CAP_MANWON;
  if (firstEligible && !firstHomeOverCap && acquisitionTax > 0) {
    firstHomeRelief = Math.min(acquisitionTax, FIRST_HOME_RELIEF_MANWON);
    educationTax *= 1 - firstHomeRelief / acquisitionTax;
    if (i.over85) ruralTax += firstHomeRelief * 0.2;
    acquisitionTax -= firstHomeRelief;
  }
  return {
    rate,
    heavy: hv > 0,
    acquisitionTax,
    educationTax,
    ruralTax,
    firstHomeRelief,
    total: acquisitionTax + educationTax + ruralTax,
    firstHomeOverCap,
  };
}

/* ── 청약 가점(84점 만점) ─ 주택공급에 관한 규칙 별표 1 ───────────────────────
   무주택기간 32점: 1년 미만 2점, 1년마다 2점씩, 15년 이상 32점(유주택 0점)
   부양가족 35점: 0명 5점, 1명마다 5점씩, 6명 이상 35점
   청약통장 가입기간 17점: 6개월 미만 1점, 6개월~1년 2점, 이후 1년마다 1점, 15년 이상 17점 */

export function homelessPoints(years: number, homeless: boolean): number {
  if (!homeless) return 0;
  const y = Math.max(0, Math.floor(years));
  return Math.min(32, 2 * (y + 1));
}

export function dependentPoints(n: number): number {
  const k = Math.max(0, Math.floor(n));
  return Math.min(35, 5 + 5 * k);
}

export function accountPoints(months: number): number {
  const m = Math.max(0, Math.floor(months));
  if (m < 6) return 1;
  if (m < 12) return 2;
  return Math.min(17, Math.floor(m / 12) + 2);
}

export function subscriptionScore(i: { homeless: boolean; homelessYears: number; dependents: number; accountMonths: number }) {
  const h = homelessPoints(i.homelessYears, i.homeless);
  const d = dependentPoints(i.dependents);
  const a = accountPoints(i.accountMonths);
  return { homeless: h, dependents: d, account: a, total: h + d + a };
}

/* ── 정비사업 조합원 분담금 ───────────────────────────────────────────────────
   권리가액 = 종전자산 평가액 × 비례율 · 분담금 = 조합원 분양가 − 권리가액(음수면 환급) */

export function contribution(i: { appraisalManwon: number; ratioPct: number; memberPriceManwon: number }) {
  const rights = Math.max(0, i.appraisalManwon) * (Math.max(0, i.ratioPct) / 100);
  const due = Math.max(0, i.memberPriceManwon) - rights;
  return { rights, due };
}

/* ── 주택 양도소득세(정밀 아님 · 일반적인 경우) ─ 소득세법 제89·95·103·104조, 규정 확인일 2026-11-30 ──────────
   · 1세대 1주택 비과세: 2년 이상 보유(취득 당시 조정대상지역이면 2년 이상 거주까지) · 양도가액 12억 이하 전액,
     12억 초과는 차익 × (양도가액 − 12억) ÷ 양도가액 만 과세
   · 장기보유특별공제: 보유 3년 이상부터. 1주택 + 거주 2년 이상 = 보유 연 4%(최대 40%) + 거주 연 4%(최대 40%),
     그 밖 = 보유 연 2%(최대 30%). 다주택 중과 대상은 공제 없음
   · 다주택 중과(2026-05-10 양도분부터 재시행): 조정대상지역 2주택 기본세율 + 20%p · 3주택 이상 + 30%p
   · 단기 양도: 보유 1년 미만 70% · 2년 미만 60%(중과와 겹치면 큰 쪽)
   · 기본공제 250만원 · 지방소득세 = 양도소득세의 10%
   2026 세제개편안(2027~2028 중과 한시 완화 · 장특 거주 중심 개편)은 국회 심의 전이라 반영하지 않는다. */

export const CGT_BRACKETS: readonly { upTo: number; rate: number; deduct: number }[] = [
  { upTo: 1_400, rate: 0.06, deduct: 0 },
  { upTo: 5_000, rate: 0.15, deduct: 126 },
  { upTo: 8_800, rate: 0.24, deduct: 576 },
  { upTo: 15_000, rate: 0.35, deduct: 1_544 },
  { upTo: 30_000, rate: 0.38, deduct: 1_994 },
  { upTo: 50_000, rate: 0.4, deduct: 2_594 },
  { upTo: 100_000, rate: 0.42, deduct: 3_594 },
  { upTo: Infinity, rate: 0.45, deduct: 6_594 },
];

/** 기본세율(누진) 산출세액(만원) + 가산 세율(중과 %p) */
export function basicCgt(base: number, surcharge = 0): number {
  if (base <= 0) return 0;
  const b = CGT_BRACKETS.find((x) => base <= x.upTo) ?? CGT_BRACKETS[CGT_BRACKETS.length - 1];
  return base * b.rate - b.deduct + base * surcharge;
}

export type CgtInput = {
  saleManwon: number;
  acquisitionManwon: number;
  expensesManwon: number;
  holdYears: number;
  liveYears: number;
  /** 양도 시점 보유 주택 수(파는 집 포함 · 3 = 3주택 이상) */
  houses: 1 | 2 | 3;
  /** 취득 당시 조정대상지역(1주택 비과세 거주 요건) */
  adjustedAtAcquisition: boolean;
  /** 지금 조정대상지역(다주택 중과) */
  adjustedNow: boolean;
};

export function capitalGainsTax(i: CgtInput) {
  const sale = Math.max(0, i.saleManwon);
  const gain = Math.max(0, sale - Math.max(0, i.acquisitionManwon) - Math.max(0, i.expensesManwon));
  const hold = Math.max(0, i.holdYears);
  const live = Math.max(0, Math.min(i.liveYears, hold));
  const oneHouse = i.houses === 1;
  const exemptEligible = oneHouse && hold >= 2 && (!i.adjustedAtAcquisition || live >= 2);
  const heavy = i.houses >= 2 && i.adjustedNow ? (i.houses === 2 ? 0.2 : 0.3) : 0;

  let taxableGain = gain;
  if (exemptEligible) taxableGain = sale <= 120_000 ? 0 : (gain * (sale - 120_000)) / sale;

  let ltcgRate = 0;
  if (!heavy && hold >= 3) {
    const yh = Math.floor(hold);
    if (oneHouse && live >= 2) ltcgRate = Math.min(0.4, 0.04 * yh) + Math.min(0.4, 0.04 * Math.floor(live));
    else ltcgRate = Math.min(0.3, 0.02 * yh);
  }
  const ltcg = taxableGain * ltcgRate;
  const income = taxableGain - ltcg;
  const base = Math.max(0, income - 250);

  let tax = basicCgt(base, heavy);
  let rateLabel = heavy ? `기본세율 + ${heavy * 100}%p` : "기본세율 6~45%";
  if (hold < 2 && base > 0) {
    const flat = base * (hold < 1 ? 0.7 : 0.6);
    if (flat >= tax) {
      tax = flat;
      rateLabel = hold < 1 ? "단기 70%" : "단기 60%";
    }
  }
  tax = Math.max(0, tax);
  const local = tax * 0.1;
  return {
    gain,
    exempt: exemptEligible && sale <= 120_000,
    exemptEligible,
    taxableGain,
    ltcgRate,
    ltcg,
    base,
    heavy: heavy > 0,
    rateLabel,
    tax,
    local,
    total: tax + local,
  };
}
