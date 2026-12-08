"use client";

import { useEffect, useState, type ReactNode } from "react";
import nextDynamic from "next/dynamic";
import { Icon } from "@/app/components/Icon";
import { CalculatorNav } from "./CalculatorNav";
import { manwonText } from "@/lib/finance/money";
import { monthlyPaymentOf } from "@/lib/finance/calc-summary";
import {
  LOAN_REGIONS,
  LOAN_RULES_BASIS_LABEL,
  OWNERSHIPS,
  OWNERSHIP_HINTS,
  REGULATED_AREAS,
  computeLoanLimit,
  isCapitalOrRegulated,
  isLoanRegion,
  isOwnership,
  maxTermYears,
  moveInDeadlineMonths,
  stressRateFloorPct,
  type LoanRegion,
  type Ownership,
} from "@/lib/finance/loan-rules";
import { FooterNote } from "@/app/components/FooterNote";
import type { LoanResultInput } from "./LoanResults";

/* [1254 · 번들] 결과 조각(폰 미리보기 줄 · 결과 카드 · 계산식 카드 · 단추 둘) — 매매가를 넣어야 그려지는 칸이라 따로 받는 청크 하나
   (LoanResults — [1052] 의 계산식 카드 청크를 이 청크로 합쳤다: 따로 받는 청크 수가 그대로라 모든 화면이 싣는 webpack 런타임의 청크 표도 그대로).
   아래 효과가 쉬는 틈에 미리 받아 두므로 보통은 자리표시 없이 바로 그려진다. 자리표시는 같은 크기(운영 실측 390px · 1280px)의 빈 칸 —
   저장값 · 주소의 매매가로 열린 첫 순간에만 잠깐 보이고, 들어올 때 아래 글이 밀리지 않는다. */
const loadLoanResults = () => import("./LoanResults");
/* [1052 · 번들] 최대 대출 계산식 카드 — 따로 받는 청크. 서버 렌더는 그대로(가격이 주소에 있으면 첫 HTML 에 카드가 있다) */
const LoanRuleCard = nextDynamic(() => loadLoanResults().then((m) => m.LoanRuleCard), {
  loading: () => <div aria-hidden className="card min-h-[320px] rounded-3xl" />,
});
const LoanResultPreview = nextDynamic(() => loadLoanResults().then((m) => m.LoanResultPreview), {
  loading: () => <div aria-hidden className="h-[55px] lg:hidden" />,
});
const LoanResultCard = nextDynamic(() => loadLoanResults().then((m) => m.LoanResultCard), {
  loading: () => <div aria-hidden className="ai-panel min-h-[464px] rounded-3xl md:min-h-[417px]" />,
});
const LoanResultLinks = nextDynamic(() => loadLoanResults().then((m) => m.LoanResultLinks), {
  loading: () => <div aria-hidden className="min-h-[99px] sm:min-h-[48px]" />,
});

/* [1102] 위 "대출·수익률 | 부동산 계산기" 전환을 걷었다 — 전월세 전환 · 갭 · 임대수익률은 계산기 목록 줄(CalculatorNav)에
   각자 화면이 있어 같은 계산기가 두 길로 열렸다. 예전 주소(?section=realestate)는 전월세 전환 화면으로 보낸다. */

/* G10 / 사실 우선: 예전 상수명은 FALLBACK_RATE("은행 평균 4.19%")였다. 어떤 은행의
   평균도 아닌 임의값을 "은행 평균"이라 부르면 사용자가 시장 금리로 읽는다.
   공시 실데이터가 없을 때는 "사용자가 조정하는 가정 금리"로만 쓰고 그렇게 표기한다. */
const ASSUMED_RATE_DEFAULT = 4.0; // 계산 시작값 (사용자가 슬라이더로 조정)

/* [1008 · M] 대출 한도·취득세 규칙표는 lib/finance/loan-rules 로 옮겼다(단위검증 + 다른 화면이 같은 규칙을 쓰게).
   예전 이 파일의 규칙은 "2023.3 규제 완화 기준(생애최초 80%·무주택 70%·다주택 60%, 규제지역 미반영)"이라
   서울(10·15 대책 뒤 전역 규제지역, LTV 40%) 무주택자에게 8.4억 집 최대 대출 5억 8,800만원을 보여 줬다
   — 실제는 3억 3,600만원. 이제 지역 × 보유 주택으로 LTV 를 고르고, 수도권·규제지역은 가격 구간 한도까지 건다. */

/* P2-4: 서버에서 주입되는 주담대 공시 금리 (lib/finance/mortgage-rates 결과와 동일 형태) */
export interface MortgageRateItem {
  bank: string;
  /** "3.62~5.13%" 형식 (없으면 "-") */
  variable: string;
  fixed: string;
  note: string;
}
export interface MortgageRatesProp {
  live: boolean;
  source: string;
  asOf: string | null;
  rates: MortgageRateItem[];
}

/* G10: 여기 있던 BANK_ROWS(K은행 4.31%→3.89%, S은행, H은행, 보금자리론 고정 4.10% 등)는
   전부 지어낸 금리·우대조건이었다. 대출 은행 선택에 직접 영향을 주는 수치라
   "예시" 배지로 감쌀 성질이 아니어서 삭제하고, 공시가 없으면 원출처로 안내한다. */

/** "3.62~5.13%" → { min: 3.62, max: 5.13 } · 파싱 불가 시 null */
function parseRateRange(s: string): { min: number; max: number } | null {
  const nums = s.match(/\d+(?:\.\d+)?/g)?.map(Number).filter(Number.isFinite);
  if (!nums || nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

/** 공시 금리표에서 대표 금리(은행별 변동금리 중간값 평균, 없으면 고정) 도출 — 실패 시 null */
function deriveAverageRate(rates: MortgageRateItem[]): number | null {
  const mids: number[] = [];
  for (const r of rates) {
    const range = parseRateRange(r.variable) ?? parseRateRange(r.fixed);
    if (range) mids.push((range.min + range.max) / 2);
  }
  if (mids.length === 0) return null;
  const avg = mids.reduce((a, b) => a + b, 0) / mids.length;
  return Math.round(avg * 100) / 100;
}

/* 입력값 로컬 저장 — "기기에 저장"이 말뿐이던 것을 실제 동작으로.
   [1008 · M] 대출 비율(loanRatio) 대신 대출 금액(loanPick, null = 최대)과 지역(region)을 담는다.
   예전 값의 loanRatio 는 읽지 않는다(규칙이 바뀌어 같은 비율이 같은 뜻이 아니다). */
const STORAGE_KEY = "nuguzip:calculator:loan:v1";
type StoredInputs = {
  /** [1015] 빈 칸(null)도 저장 — 예시 기본값 없이 시작한다 */
  price: number | null;
  loanPick: number | null;
  years: number;
  assumedRate: number;
  incomeManwon: number | null;
  cashManwon: number | null;
  existingDebtMonthly: number;
  ownership: Ownership;
  region: LoanRegion;
};

/* [D69] 매매가 슬라이더의 경계 — 프리필도 같은 경계를 쓴다.
   [1008 · M] 3억~20억 → 1억~40억: 수도권·규제지역 가격 구간(15억·25억 경계)의 한도 차이가 화면에서 보이게,
   지방 1~3억대 집도 넣을 수 있게. 정확한 값은 옆 입력칸으로 넣는다. */
const PRICE_MIN_MANWON = 10_000;
const PRICE_MAX_MANWON = 400_000;
const YEAR_OPTIONS = [10, 20, 30, 40] as const;
/** 대출 금액 슬라이더 한 칸(만원) */
const LOAN_STEP_MANWON = 100;

const numInputCls =
  "w-[118px] rounded-lg border border-line bg-bg px-3 py-[7px] text-right t-body font-bold text-ink outline-none focus:border-primary";

const extLinkCls =
  "inline-flex min-h-[24px] items-center font-bold text-primary no-underline underline-offset-2 hover:underline";

export function CalculatorClient({ mortgage, after }: { mortgage: MortgageRatesProp; after?: ReactNode }) {
  /* [1015 · 규칙 B] 예전 기본값 84,000만원은 우리가 정한 예시 숫자였다 — 실데이터가 아닌 예시 값은 두지 않는다.
     빈 칸에서 시작하고(null), 매매가가 들어오기 전에는 결과 대신 빈 상태 한 줄만 그린다. 저장값·URL 프리필은 그대로 복원한다. */
  const [price, setPrice] = useState<number | null>(null); // 만원
  /* 입력칸에 치는 도중의 글자 — 범위를 벗어난 중간값("8")으로 매매가가 튀지 않게 따로 든다 */
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  /* [D69] 이 금액이 어디서 왔는지 — 실거래에서 넘겨받았을 때만 값이 있다.
     계산기의 기본값 84,000만원은 우리가 정한 예시 숫자다. 단지 화면에서
     "이 시세로 계산"을 눌러 온 사람에게는 그게 **자기 단지의 실거래가**여야
     하고, 그 사실을 화면이 말해야 숫자를 믿을 수 있다. */
  const [priceFrom, setPriceFrom] = useState<string | null>(null);
  const [priceClamped, setPriceClamped] = useState(false);
  /* [1008 · M] 지역 — 기본은 규제지역(서울). 이 서비스의 단지·노트 대부분이 수도권이고,
     기본값을 비규제로 두면 서울 매수자가 가장 크게 틀린 한도를 먼저 본다. */
  const [region, setRegion] = useState<LoanRegion>("regulated");
  const [ownership, setOwnership] = useState<Ownership>("무주택");
  /** 대출 금액(만원) — null 이면 "최대 대출"을 따라간다(매매가·지역이 바뀌어도 최대로 유지) */
  const [loanPick, setLoanPick] = useState<number | null>(null);
  const [years, setYears] = useState(30);

  /* 내 정보 — 예전엔 소득 7,000만·현금 5.5억·기존대출 35만이 하드코딩된 그림이었다.
     실제 입력 필드로 바꾸고, 판정(적정/주의/위험)도 입력값으로만 계산한다. */
  const [incomeManwon, setIncomeManwon] = useState<number | null>(null); // 연 소득(만원)
  const [cashManwon, setCashManwon] = useState<number | null>(null); // 보유 현금(만원)
  const [existingDebtMonthly, setExistingDebtMonthly] = useState(0); // 기존 대출 월 상환(만원)
  const [infoOpen, setInfoOpen] = useState(false);

  // P2-4: 공시 실데이터가 있으면 은행별 변동금리 중간값 평균을 그대로 쓰고,
  // 없으면 사용자가 직접 정하는 가정 금리로만 계산한다(시장 금리라고 주장하지 않는다).
  const liveRate = mortgage.live ? deriveAverageRate(mortgage.rates) : null;
  const rateIsLive = liveRate !== null;
  const [assumedRate, setAssumedRate] = useState(ASSUMED_RATE_DEFAULT);
  const rate = liveRate ?? assumedRate;

  /* 저장된 입력 복원 (마운트 1회) — SSR 불일치를 피하려 effect에서 수행 */
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw) as Partial<StoredInputs>;
      if (typeof s.price === "number" && s.price >= PRICE_MIN_MANWON && s.price <= PRICE_MAX_MANWON)
        setPrice(s.price);
      if (typeof s.loanPick === "number" && s.loanPick >= 0) setLoanPick(s.loanPick);
      if (typeof s.years === "number" && (YEAR_OPTIONS as readonly number[]).includes(s.years))
        setYears(s.years);
      if (typeof s.assumedRate === "number" && s.assumedRate >= 2 && s.assumedRate <= 9)
        setAssumedRate(s.assumedRate);
      if (typeof s.incomeManwon === "number" && s.incomeManwon > 0)
        setIncomeManwon(s.incomeManwon);
      if (typeof s.cashManwon === "number" && s.cashManwon > 0) setCashManwon(s.cashManwon);
      if (typeof s.existingDebtMonthly === "number" && s.existingDebtMonthly >= 0)
        setExistingDebtMonthly(s.existingDebtMonthly);
      if (isOwnership(s.ownership)) setOwnership(s.ownership);
      if (isLoanRegion(s.region)) setRegion(s.region);
      /* 전에 소득·현금을 넣어 둔 사람에게는 접힌 칸을 펼쳐 둔다(값이 숨어 있으면 판정이 어디서 왔는지 모른다) */
      if ((s.incomeManwon ?? 0) > 0 || (s.cashManwon ?? 0) > 0 || (s.existingDebtMonthly ?? 0) > 0)
        setInfoOpen(true);
    } catch {
      /* 프라이빗 모드 등 접근 불가 — 기본값으로 진행 */
    }
  }, []);

  /* [D69] URL 프리필 — 저장된 입력보다 **뒤에** 적용해서 URL 이 이긴다.
     단지 화면에서 실거래가를 들고 넘어왔는데 지난번에 만지던 숫자가 그대로
     떠 있으면, 링크를 누른 의미가 사라진다.

     ?price= 는 **만원** 단위다(화면 입력 단위와 같게 맞춘다 — 원 단위로 받으면
     0을 네 개 더 붙인 링크가 언젠가 생긴다). 범위 밖 값은 잘라서 넣는다.
     [1008 · M] ?region=regulated|capital|other 도 받는다(단지 화면이 지역을 알면 넘길 수 있게). */
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const p = Number(sp.get("price"));
      if (Number.isFinite(p) && p > 0) {
        /* 슬라이더 밖 금액은 **잘라서** 넣고, 잘랐다는 사실을 아래에 적는다.
           그냥 무시하면 "이 시세로 계산"을 눌렀는데 아무 일도 안 일어난다. */
        const clamped = Math.min(PRICE_MAX_MANWON, Math.max(PRICE_MIN_MANWON, Math.round(p)));
        setPrice(clamped);
        setLoanPick(null); // 새 매매가 — 대출은 최대부터 다시 본다
        const from = (sp.get("from") ?? "").trim().slice(0, 40);
        setPriceFrom(from || null);
        setPriceClamped(clamped !== Math.round(p));
      }
      const rg = sp.get("region");
      if (isLoanRegion(rg)) setRegion(rg);
      if (sp.get("section") === "realestate") {
        window.location.replace("/calculator/jeonse-monthly");
        return;
      }
    } catch {
      /* URL 이 깨졌으면 기본값으로 진행 */
    }
  }, []);

  /* 입력 변경 시 디바운스 저장 */
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            price,
            loanPick,
            years,
            assumedRate,
            incomeManwon,
            cashManwon,
            existingDebtMonthly,
            ownership,
            region,
          } satisfies StoredInputs),
        );
      } catch {
        /* no-op */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [price, loanPick, years, assumedRate, incomeManwon, cashManwon, existingDebtMonthly, ownership, region]);

  /* [1254 · 번들] 결과 조각 · 계산식 카드를 쉬는 틈에 미리 받아 둔다 — 첫 로드(하이드레이션)에는 싣지 않고,
     매매가를 넣는 순간에는 이미 와 있게. */
  useEffect(() => {
    const preload = () => {
      void loadLoanResults();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(preload, { timeout: 3000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(t);
  }, []);

  /* ── 한도: 최대 대출 = min(LTV × 매매가, 가격 구간 한도) ── */
  const hasPrice = price !== null && price >= PRICE_MIN_MANWON;
  const priceN = hasPrice ? price : 0;
  const limit = computeLoanLimit({ priceManwon: priceN, region, ownership });
  const maxLoan = limit.maxLoanManwon;
  const loan = loanPick === null ? maxLoan : Math.min(Math.max(0, loanPick), maxLoan);
  const loanPct = priceN > 0 ? Math.round((loan / priceN) * 100) : 0;
  /* 수도권·규제지역 주담대 만기 30년 이내(6·27) — 40년을 골라 둔 채 지역을 바꾸면 30년으로 계산한다 */
  const termCap = maxTermYears(region);
  const effectiveYears = termCap !== null ? Math.min(years, termCap) : years;
  const moveInMonths = moveInDeadlineMonths(region);
  const stressFloor = stressRateFloorPct(region);
  const capitalOrRegulated = isCapitalOrRegulated(region);

  const regionLabel = LOAN_REGIONS.find((r) => r.key === region)?.label ?? "";

  /* [1254 · 번들] 결과 조각(LoanResults)이 받는 값 — 월 상환 · 취득세 · 중개보수 · 필요 현금 · 결론 · 판정 · 설명 문장 · 단추 주소는
     그쪽에서 이 값으로 계산한다(예전 이 자리의 계산 그대로 옮김). */
  const resultInput: LoanResultInput = {
    priceN,
    region,
    regionLabel,
    ownership,
    limit,
    maxLoan,
    loan,
    loanPick,
    loanPct,
    rate,
    rateIsLive,
    effectiveYears,
    stressFloor,
    incomeManwon,
    cashManwon,
    existingDebtMonthly,
    mortgageSource: mortgage.source,
    mortgageAsOf: mortgage.asOf,
  };

  const parseManwon = (v: string): number | null => {
    const n = Number(v.replace(/[^0-9]/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const chipCls = (active: boolean) =>
    `press min-h-[40px] rounded-full px-3.5 t-body ${
      active
        ? "border-[1.5px] border-primary bg-primary-soft font-bold text-primary"
        : "border border-line bg-surface font-semibold text-text-2"
    }`;

  return (
    /* [1254 · 번들] 셸(PageShell)은 서버 page.tsx 가 그린다 — 여기(클라이언트)서 부르면 서버 컴포넌트인 푸터 · 사업자 정보까지
       브라우저 묶음에 실렸다(/calculator 만 · 다른 화면은 서버에서 그린다). 마크업은 같다. */
    <>
      {/* [개선 #6] 계산기 랜딩 5장 상호 링크 — 중개보수·전월세 전환·갭·수익률이
          각자 검색 랜딩으로 분리됐다(방문 실측 상위 진입 경로의 SEO 확장). */}
      <CalculatorNav current="/calculator" />
      {/* 사실 우선: 예전 문구("기기에만 저장 · 외부 전송 없음")는 거짓이었다 — 계산을 서버 API 로 보냈다.
          [1008 · M] 이제 계산이 전부 이 화면에서 끝나 문구가 사실이 됐다. [1015 · 규칙 D] 명사형 한 줄 */}
      <div className="rise-in -mt-2 mb-4 t-sub text-text-3 max-md:mb-3">입력값은 이 브라우저에만 저장 · 서버 전송 없음</div>

      {(
        <div className="grid grid-cols-1 gap-4 max-md:gap-3 lg:grid-cols-[400px_minmax(0,1fr)]">
          {/* ---------- 입력 ---------- */}
          <div className="flex min-w-0 flex-col gap-3">
            {/* [1015 · 규칙 B] "집을 살 때 쓰는 계산기예요 … 전월세는 …" 사용법 문장 삭제 — 위 계산기 목록이 그 말을 한다 */}

            {/* 1. 어디에 · 어떤 조건으로 — [1015 · 규칙 D] 물음형 제목 → 명사 */}
            <section className="rise-in-1 card flex flex-col gap-3 rounded-3xl p-[18px] max-md:p-3.5" aria-labelledby="calc-step-1">
              <h2 id="calc-step-1" className="t-body font-bold text-ink">
                1. 지역 · 보유 주택 · 매매가
              </h2>
              <div className="flex flex-col gap-1.5">
                <span className="t-sub font-bold text-text-2">지역</span>
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="지역">
                  {LOAN_REGIONS.map((r) => {
                    const active = region === r.key;
                    return (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => setRegion(r.key)}
                        aria-pressed={active}
                        className={`press flex min-h-[48px] min-w-0 flex-col items-center justify-center rounded-xl px-1 py-1.5 text-center ${
                          active
                            ? "border-[1.5px] border-primary bg-primary-soft text-primary"
                            : "border border-line bg-surface text-text-2"
                        }`}
                      >
                        <span className="t-body font-bold">{r.label}</span>
                        <span className="whitespace-pre-line break-words t-caption leading-tight">{r.hint}</span>
                      </button>
                    );
                  })}
                </div>
                {region === "regulated" && (
                  <details className="t-sub text-text-3">
                    <summary className="inline-flex min-h-[40px] cursor-pointer items-center font-bold text-primary">
                      규제지역 명단 보기
                    </summary>
                    <ul className="mt-1 flex flex-col gap-1 rounded-lg bg-bg px-3 py-2 leading-relaxed text-text-2">
                      {REGULATED_AREAS.map((g) => (
                        <li key={`${g.since}-${g.names[0]}`} className="break-words">
                          <b className="text-text-1">{g.since.replace(/-/g, ".")}~</b> {g.names.join(" · ")}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 leading-relaxed">지정·해제는 바뀔 수 있음. 해당 여부는 국토교통부 공고 기준.</p>
                  </details>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="t-sub font-bold text-text-2">보유 주택</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="보유 주택">
                  {OWNERSHIPS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setOwnership(c)}
                      aria-pressed={ownership === c}
                      className={chipCls(ownership === c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <p className="t-sub text-text-3">{OWNERSHIP_HINTS[ownership]}</p>
              </div>

              <div className="flex flex-col gap-1.5 border-t border-divider pt-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="calc-price" className="t-body text-text-2">
                    매매가
                  </label>
                  <span className="flex items-center gap-1">
                    <input
                      id="calc-price"
                      inputMode="numeric"
                      value={priceDraft ?? (price !== null ? price.toLocaleString("ko-KR") : "")}
                      placeholder=""
                      onChange={(e) => {
                        setPriceDraft(e.target.value);
                        const n = Number(e.target.value.replace(/[^0-9]/g, ""));
                        if (Number.isFinite(n) && n >= PRICE_MIN_MANWON && n <= PRICE_MAX_MANWON) setPrice(n);
                      }}
                      onBlur={() => {
                        if (priceDraft !== null) {
                          const n = Number(priceDraft.replace(/[^0-9]/g, ""));
                          if (Number.isFinite(n) && n > 0) {
                            setPrice(Math.min(PRICE_MAX_MANWON, Math.max(PRICE_MIN_MANWON, n)));
                          } else if (priceDraft.trim() === "") {
                            setPrice(null);
                          }
                        }
                        setPriceDraft(null);
                      }}
                      aria-label="매매가 (만원)"
                      className={numInputCls}
                    />
                    <span className="text-xs font-bold text-text-2">만원</span>
                  </span>
                </div>
                {hasPrice && <div className="t-num text-right text-[15px] text-ink">{manwonText(priceN)}</div>}
                {/* [D69] 이 숫자의 출처 — 단지 화면에서 넘어온 값은 그 단지의 실거래가다. 화면이 그 사실을 말한다. */}
                {priceFrom && (
                  <div className="rounded-lg bg-primary-soft px-2.5 py-1.5 t-sub text-text-1">
                    <b className="text-primary">{priceFrom}</b> 실거래가{priceClamped && " (계산기 범위에 맞춰 조정)"}
                  </div>
                )}
                <input
                  type="range"
                  min={PRICE_MIN_MANWON}
                  max={PRICE_MAX_MANWON}
                  step={500}
                  value={priceN || PRICE_MIN_MANWON}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  className="h-9 w-full cursor-pointer accent-primary max-md:h-[40px]"
                  aria-label="매매가"
                />
              </div>
            </section>

            {/* 2. 대출 조건 */}
            <section className="rise-in-2 card flex flex-col gap-3 rounded-3xl p-[18px] max-md:p-3.5" aria-labelledby="calc-step-2">
              <h2 id="calc-step-2" className="t-body font-bold text-ink">
                2. 대출 조건
              </h2>
              <div className="flex items-center justify-between gap-2">
                <span className="t-body text-text-2">
                  대출 금액 <span className="t-num t-sub font-medium text-text-3">(최대 {manwonText(maxLoan)})</span>
                </span>
                <span className="t-num text-[15px] text-ink">{manwonText(loan)}</span>
              </div>
              {maxLoan > 0 ? (
                <>
                  <input
                    type="range"
                    min={0}
                    max={maxLoan}
                    step={LOAN_STEP_MANWON}
                    value={loan}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      /* 맨 끝 칸은 "최대" — 매매가·지역을 바꿔도 최대를 따라가게 null 로 둔다 */
                      setLoanPick(v + LOAN_STEP_MANWON > maxLoan ? null : v);
                    }}
                    className="h-9 w-full cursor-pointer accent-primary max-md:h-[40px]"
                    aria-label="대출 금액"
                  />
                  <div className="flex items-center justify-between t-sub text-text-3">
                    <span>매매가의 {loanPct}%</span>
                    {loanPick !== null && loanPick < maxLoan && (
                      <button
                        type="button"
                        onClick={() => setLoanPick(null)}
                        className="inline-flex min-h-[24px] items-center font-bold text-primary"
                      >
                        최대로
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="rounded-lg bg-warning-soft px-3 py-2 t-sub leading-relaxed text-text-1">
                  {hasPrice
                    ? "수도권·규제지역에서 집이 있는데 한 채 더 사는 주담대는 불가(LTV 0%). 아래 필요 현금은 매매가 전액 기준."
                    : "매매가를 넣으면 대출 금액을 고를 수 있음"}
                </p>
              )}

              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 t-body text-text-2">
                  금리{" "}
                  <span className="t-sub text-text-3">
                    {rateIsLive ? "(공시 평균)" : "(직접 정하는 가정치)"}
                  </span>
                </span>
                <span className="t-section font-bold text-primary">{rate}%</span>
              </div>
              {/* 공시 실데이터가 없으면 금리를 사용자가 직접 정한다 — 임의값을 시장 금리처럼 굳혀두지 않는다. */}
              {!rateIsLive && (
                <input
                  type="range"
                  min={2}
                  max={9}
                  step={0.05}
                  value={assumedRate}
                  onChange={(e) => setAssumedRate(Number(e.target.value))}
                  className="h-9 w-full cursor-pointer accent-primary max-md:h-[40px]"
                  aria-label="가정 금리"
                />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="t-body text-text-2">상환 기간</span>
                <div className="flex gap-1">
                  {YEAR_OPTIONS.map((y) => {
                    const blocked = termCap !== null && y > termCap;
                    const active = effectiveYears === y;
                    return (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setYears(y)}
                        disabled={blocked}
                        aria-pressed={active}
                        /* [1009 · T] 막힌 이유는 아래 한 줄이 늘 보이게 말한다 — 예전 title= 말풍선은 휴대폰에서 보이지 않았다 */
                        className={`press min-h-[40px] min-w-[48px] rounded-full px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
                          /* [970 · B-06] 네이비 칩 글자 text-surface → text-on-dark(다크에서 안 보였다) */
                          active
                            ? "bg-brand-navy font-bold text-on-dark"
                            : "border border-line bg-surface text-text-2"
                        }`}
                      >
                        {y}년
                      </button>
                    );
                  })}
                </div>
              </div>
              {termCap !== null && (
                <p className="-mt-1 t-sub text-text-3">수도권·규제지역 주담대 만기 {termCap}년 이내(6·27 대책)</p>
              )}
            </section>

            {/* 3. 내 형편(선택) — 판정에만 쓰인다. 접어 두어 입력 → 결과 흐름을 짧게 한다. */}
            <details
              open={infoOpen}
              onToggle={(e) => setInfoOpen((e.currentTarget as HTMLDetailsElement).open)}
              className="rise-in-3 card rounded-3xl px-[18px] py-1.5"
            >
              <summary className="flex min-h-[48px] cursor-pointer items-center justify-between gap-2 py-1.5">
                <span className="flex min-w-0 flex-col">
                  <span className="t-body font-bold text-ink">3. 내 형편 (선택)</span>
                  <span className="t-sub text-text-3">연 소득 · 보유 현금 → 부담률 · 현금 충분 여부</span>
                </span>
                <Icon
                  name="plus"
                  size={18}
                  className={`shrink-0 text-text-2 transition-transform ${infoOpen ? "rotate-45" : ""}`}
                />
              </summary>
              <div className="flex flex-col gap-2.5 pb-3 pt-1">
                {/* [1015 · 규칙 B] "소득·현금은 이 기기에서만 쓰여요…" 사용법 두 문장 삭제 · [규칙 B] 예시 placeholder("예: 7,000") 제거 */}
                <label className="flex items-center justify-between gap-2 t-body">
                  <span className="text-text-2">연 소득 (세전)</span>
                  <span className="flex items-center gap-1">
                    <input
                      inputMode="numeric"
                      value={incomeManwon != null ? incomeManwon.toLocaleString("ko-KR") : ""}
                      onChange={(e) => setIncomeManwon(parseManwon(e.target.value))}
                      placeholder=""
                      aria-label="연 소득 (만원)"
                      className={numInputCls}
                    />
                    <span className="text-xs font-bold text-text-2">만원</span>
                  </span>
                </label>
                <label className="flex items-center justify-between gap-2 t-body">
                  <span className="text-text-2">보유 현금 (예적금·주식)</span>
                  <span className="flex items-center gap-1">
                    <input
                      inputMode="numeric"
                      value={cashManwon != null ? cashManwon.toLocaleString("ko-KR") : ""}
                      onChange={(e) => setCashManwon(parseManwon(e.target.value))}
                      placeholder=""
                      aria-label="보유 현금 (만원)"
                      className={numInputCls}
                    />
                    <span className="text-xs font-bold text-text-2">만원</span>
                  </span>
                </label>
                <label className="flex items-center justify-between gap-2 t-body">
                  <span className="text-text-2">기존 대출 월 상환액</span>
                  <span className="flex items-center gap-1">
                    <input
                      inputMode="numeric"
                      value={existingDebtMonthly > 0 ? existingDebtMonthly.toLocaleString("ko-KR") : ""}
                      onChange={(e) => setExistingDebtMonthly(parseManwon(e.target.value) ?? 0)}
                      placeholder=""
                      aria-label="기존 대출 월 상환액 (만원)"
                      className={numInputCls}
                    />
                    <span className="text-xs font-bold text-text-2">만원</span>
                  </span>
                </label>
              </div>
            </details>

            {/* [1009 · T] 휴대폰 결과 미리보기 — 결과 카드는 입력 아래(390px 에서 1,248px, 화면 1.5장 밑)라 슬라이더를
                움직여도 바뀌는 숫자가 보이지 않았다. 입력 칸 맨 끝에 두고 sticky 로 탭바 위에 붙인다 — 입력을 훑는
                동안엔 바닥에 떠 있다가, 입력이 끝나는 자리에서 제자리로 멈춘다(결과 카드와 겹치지 않는다). 데스크톱은 옆 칸이 결과라 없다. */}
            {hasPrice && <LoanResultPreview r={resultInput} />}
          </div>

          {/* ---------- 결과 ---------- */}
          <div className="flex min-w-0 flex-col gap-3">
            {/* [1015 · 규칙 B] 매매가가 없으면 결과를 그리지 않는다 — 빈 상태 한 줄(예시 숫자로 채우지 않는다) */}
            {!hasPrice && (
              <section id="calc-result" className="rise-in-1 card flex scroll-mt-24 flex-col gap-1 rounded-3xl p-[18px] max-md:p-3.5" aria-label="계산 결과">
                <p className="t-section text-ink">매매가를 넣으면 최대 대출 · 필요 현금 · 월 상환액</p>
                <p className="t-sub text-text-3">
                  {regionLabel} · {ownership} · LTV {limit.ltvPct}% · {LOAN_RULES_BASIS_LABEL}
                </p>
              </section>
            )}
            {/* [1009 · T] 결과 한 장 — 결론 한 줄(문장) → 큰 숫자 셋(값이 바뀌면 굴러간다) → 돈의 구성 막대 → 세부 줄.
                어려운 말(LTV·취득세·원리금균등·중개보수·DSR) 옆에 ⓘ — 누르면 정의와 "이 화면은 이렇게 계산했어요"(코드와 같은 식).
                [--text-3] 덮어쓰기: ⓘ 단추 색(var(--text-3))이 어두운 면에서 흐려 결과 패널 안에서만 ai-muted 로 읽게 한다. */}
            {hasPrice && <LoanResultCard r={resultInput} />}

            {/* 최대 대출이 정해지는 식 — 규칙을 숨기지 않는다. [1015 · 규칙 D] 제목 명사형 · 문장 어미 정리.
                [1052 · 번들] 카드는 따로 받는 청크(LoanRuleCard · 서버 렌더 유지) */}
            {hasPrice && (
              <LoanRuleCard
                limit={limit}
                priceN={priceN}
                maxLoan={maxLoan}
                regionLabel={regionLabel}
                ownership={ownership}
                capitalOrRegulated={capitalOrRegulated}
                moveInMonths={moveInMonths}
                stressFloor={stressFloor}
                extLinkCls={extLinkCls}
              />
            )}

            {hasPrice && <LoanResultLinks r={resultInput} />}

            {/* P2-4: 은행별 금리 — 공시 실데이터(변동/고정 min~max) 또는 원출처 안내 */}
            <div className="rise-in-4 card flex flex-col gap-1 overflow-x-auto rounded-3xl px-5 py-[18px] max-md:p-3.5">
              <div className="mb-1.5 flex flex-col">
                <span className="t-body font-bold text-ink">은행별 금리 비교</span>
                {mortgage.live && (
                  <span className="t-caption text-text-3">
                    {`주담대 공시 금리${mortgage.asOf ? ` · ${mortgage.asOf} 기준` : ""}`}
                  </span>
                )}
              </div>
              {mortgage.live ? (
                <div className="min-w-[540px]">
                  <div className="grid grid-cols-[1.2fr_1fr_1fr_1fr] gap-2 border-b border-divider py-2 t-sub text-text-3">
                    <span>은행</span>
                    <span className="text-center">변동금리</span>
                    <span className="text-center">고정금리</span>
                    <span className="text-center">월 원리금 (최저 변동)</span>
                  </div>
                  {mortgage.rates.map((row, i) => {
                    const minVar =
                      parseRateRange(row.variable)?.min ?? parseRateRange(row.fixed)?.min ?? null;
                    const best = i === 0;
                    return (
                      <div
                        key={row.bank}
                        className={`grid grid-cols-[1.2fr_1fr_1fr_1fr] items-center gap-2 border-b border-divider py-2.5 text-xs last:border-b-0 ${
                          best ? "rounded-lg bg-primary-soft/40" : ""
                        }`}
                      >
                        <span className={`pl-1.5 font-bold ${best ? "text-primary" : "text-text-1"}`}>
                          {row.bank}
                          {best ? " · 최저" : ""}
                        </span>
                        <span
                          className={`t-num text-center font-bold ${best ? "text-primary" : "text-text-1"}`}
                        >
                          {row.variable}
                        </span>
                        <span className="t-num text-center font-bold text-text-1">{row.fixed}</span>
                        <span className="t-num text-center font-bold text-ink">
                          {minVar !== null && loan > 0
                            ? manwonText(monthlyPaymentOf(loan, minVar, effectiveYears), "만")
                            : "—"}
                        </span>
                      </div>
                    );
                  })}
                  <FooterNote as="div" className="mt-2 t-caption text-text-3">
                    출처 · {mortgage.source}
                    {mortgage.asOf ? ` · 공시 기준월 ${mortgage.asOf}` : ""} · 월 원리금은 대출 {manwonText(loan)} ·{" "}
                    {effectiveYears}년 원리금균등 기준 참고 계산 · 실제 조건은 은행 심사
                  </FooterNote>
                </div>
              ) : (
                /* [1084] 큰 그림 + 채운 파랑 외부 단추의 빈 상태가 결과 열의 주인공이었다(운영 실측) — 사실 두 줄 + 글자 링크로 낮춘다 */
                <div className="rounded-xl bg-bg px-4 py-3">
                  <p className="m-0 t-body font-bold text-ink">은행별 공시 금리 없음</p>
                  <p className="m-0 mt-1 t-sub text-text-3">위 계산 = 직접 입력한 가정 금리 기준</p>
                  <a
                    href="https://finlife.fss.or.kr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap-line mt-1 inline-block t-sub font-bold text-primary no-underline"
                  >
                    금융감독원 ‘금융상품 한눈에’에서 비교 ↗
                  </a>
                </div>
              )}
            </div>

            {/* 사실 우선: 임의 가정(+8% 상승·손익분기·연 수익률 등) 기반 수익률 시뮬레이션과
                특정 수치를 단정하던 AI 판단 보조를 제거. 가격 상승 전망은 사실이 아니므로 표시하지 않음.
                [1015 · 규칙 B·J] "참고 안내" 카드는 계산식 카드의 "근거 더 보기" 접힘 안으로 옮겼다. */}
          </div>
        </div>
      )}
      {/* [1081 · #13] 서버가 그린 본문(계산 방법·예시) — page.tsx 가 넘긴다 */}
      {after}
    </>
  );
}
