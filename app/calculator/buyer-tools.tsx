"use client";

/* [1230] 집 살 때 계산기 셋 — 취득세 · 청약 가점 · 분담금. 계산은 lib/finance/buyer-calcs(순수 함수 · 단위 테스트),
   화면은 realestate-tools 의 칸·결과 패널을 그대로 쓴다(같은 모양 · 같은 금액 표기). 빈 칸에서 시작하고,
   값이 없으면 결론 문장도 "—"도 지어내지 않는다(1015 규칙 B·D). */

import { useState } from "react";
import { Segmented } from "@/app/components/ui/Segmented";
import { manwonText, nb } from "@/lib/finance/money";
import {
  computeAcquisitionTax,
  contribution,
  subscriptionScore,
  type HouseCount,
} from "@/lib/finance/buyer-calcs";
import { TweenMoney } from "./TweenMoney";
import { Field, ResultPanel, ResultRow, ToolCard, manHint, num } from "./realestate-tools";

const HOUSES = [
  { value: "1", label: "1주택" },
  { value: "2", label: "2주택" },
  { value: "3", label: "3주택" },
  { value: "4", label: "4주택 이상" },
] as const;
const YES_NO = [
  { value: "no", label: "아니요" },
  { value: "yes", label: "예" },
] as const;
type YN = (typeof YES_NO)[number]["value"];

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="t-body text-text-2">{label}</span>
      <Segmented options={options} value={value} onChange={onChange} ariaLabel={label} className="w-full [&>button]:flex-1" />
    </div>
  );
}

const pctText = (r: number) => `${(Math.round(r * 10_000) / 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%`;

/* ---------- 1. 취득세 ---------- */

export function AcquisitionTaxCalc() {
  const [price, setPrice] = useState("");
  const [houses, setHouses] = useState<(typeof HOUSES)[number]["value"]>("1");
  const [adjusted, setAdjusted] = useState<YN>("yes");
  const [temp, setTemp] = useState<YN>("no");
  const [over85, setOver85] = useState<YN>("no");
  const [first, setFirst] = useState<YN>("no");

  const p = num(price);
  const h = Number(houses) as HouseCount;
  const t = computeAcquisitionTax({
    priceManwon: p,
    houses: h,
    adjusted: adjusted === "yes",
    temporary2: temp === "yes",
    over85: over85 === "yes",
    firstHome: first === "yes",
  });
  const ready = p > 0;
  const sentence = ready
    ? `${nb(manwonText(p))} 주택 · 취득세율 ${pctText(t.rate)}${t.heavy ? "(중과)" : ""} → 세금 합계 ${nb(manwonText(t.total))}`
    : null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ToolCard title="주택 취득세" subtitle="매매 · 2026년 11월 기준">
        <Field label="취득가액(실거래가)" value={price} onChange={setPrice} unit="만원" hint={manHint(price)} />
        <Choice label="취득 후 보유 주택 수(이번 집 포함)" options={HOUSES} value={houses} onChange={setHouses} />
        <Choice label="조정대상지역(서울 전역 · 경기 12곳)" options={YES_NO} value={adjusted} onChange={setAdjusted} />
        {h === 2 && adjusted === "yes" && (
          <Choice label="일시적 2주택(기한 안에 종전 주택 처분)" options={YES_NO} value={temp} onChange={setTemp} />
        )}
        <Choice label="전용면적 85㎡ 초과" options={YES_NO} value={over85} onChange={setOver85} />
        {h === 1 && <Choice label="생애최초 주택 구입" options={YES_NO} value={first} onChange={setFirst} />}
      </ToolCard>

      <ResultPanel
        conclusion={sentence}
        primaryLabel="내야 할 세금 합계"
        primaryValue={ready ? <TweenMoney value={t.total} /> : "—"}
        note="취득세 + 지방교육세 + 농어촌특별세 · 60일 안에 신고"
      >
        <ResultRow label="취득세" value={ready ? manwonText(t.acquisitionTax) : "—"} />
        <ResultRow label="지방교육세" value={ready ? manwonText(t.educationTax) : "—"} />
        <ResultRow label="농어촌특별세" value={ready ? manwonText(t.ruralTax) : "—"} />
        {t.firstHomeRelief > 0 && <ResultRow label="생애최초 감면" value={`− ${manwonText(t.firstHomeRelief)}`} />}
        {t.firstHomeOverCap && <ResultRow label="생애최초 감면" value="12억원 초과 · 대상 아님" />}
        {ready && <ResultRow label="취득가액 대비" value={pctText(t.total / p)} />}
      </ResultPanel>
    </div>
  );
}

/* ---------- 2. 청약 가점 ---------- */

export function SubscriptionScoreCalc() {
  const [homeless, setHomeless] = useState<YN>("yes");
  const [years, setYears] = useState("");
  const [deps, setDeps] = useState("");
  const [months, setMonths] = useState("");

  /* [1230 · 리뷰] 빈 칸을 0으로 넣으면 점수가 붙는다(무주택 0년 2점 · 부양가족 0명 5점) — 세 칸이 다 차야 합계를 낸다 */
  const ready = (homeless === "no" || years !== "") && deps !== "" && months !== "";
  const s = subscriptionScore({
    homeless: homeless === "yes",
    homelessYears: num(years),
    dependents: num(deps),
    accountMonths: num(months),
  });
  const sentence = ready ? `무주택 ${s.homeless}점 + 부양가족 ${s.dependents}점 + 통장 ${s.account}점 = ${s.total}점(84점 만점)` : null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ToolCard title="청약 가점" subtitle="84점 만점 · 민영주택 가점제">
        <Choice label="세대원 전원 무주택" options={YES_NO} value={homeless} onChange={setHomeless} />
        {homeless === "yes" && (
          <Field
            label="무주택 기간(만 30세 또는 혼인일부터)"
            value={years}
            onChange={setYears}
            unit="년"
            hint={years ? `${s.homeless}점 / 32점` : null}
          />
        )}
        <Field label="부양가족 수(본인 제외)" value={deps} onChange={setDeps} unit="명" hint={deps ? `${s.dependents}점 / 35점` : null} />
        <Field label="청약통장 가입 기간" value={months} onChange={setMonths} unit="개월" hint={months ? `${s.account}점 / 17점` : null} />
      </ToolCard>

      <ResultPanel
        conclusion={sentence}
        primaryLabel="내 청약 가점"
        primaryValue={ready ? `${s.total}점` : "—"}
        note="무주택 32점 + 부양가족 35점 + 통장 17점"
      >
        <ResultRow label="무주택 기간" value={ready ? `${s.homeless} / 32점` : "—"} />
        <ResultRow label="부양가족" value={ready ? `${s.dependents} / 35점` : "—"} />
        <ResultRow label="청약통장" value={ready ? `${s.account} / 17점` : "—"} />
      </ResultPanel>
    </div>
  );
}

/* ---------- 3. 분담금 ---------- */

export function ContributionCalc() {
  const [appraisal, setAppraisal] = useState("");
  const [ratio, setRatio] = useState("100");
  const [member, setMember] = useState("");

  const c = contribution({ appraisalManwon: num(appraisal), ratioPct: num(ratio), memberPriceManwon: num(member) });
  const ready = num(appraisal) > 0 && num(member) > 0 && num(ratio) > 0;
  const refund = c.due < 0;
  const sentence = ready
    ? refund
      ? `권리가액 ${nb(manwonText(c.rights))}이 분양가보다 커서 ${nb(manwonText(-c.due))} 환급`
      : `권리가액 ${nb(manwonText(c.rights))} · 분양가 ${nb(manwonText(num(member)))} → 분담금 ${nb(manwonText(c.due))}`
    : null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ToolCard title="정비사업 분담금" subtitle="재건축 · 재개발 조합원">
        <Field label="종전자산 감정평가액" value={appraisal} onChange={setAppraisal} unit="만원" hint={manHint(appraisal)} />
        <Field label="비례율" value={ratio} onChange={setRatio} unit="%" />
        <Field label="조합원 분양가(희망 평형)" value={member} onChange={setMember} unit="만원" hint={manHint(member)} />
      </ToolCard>

      <ResultPanel
        conclusion={sentence}
        primaryLabel={refund ? "예상 환급금" : "예상 분담금"}
        primaryValue={ready ? <TweenMoney value={Math.abs(c.due)} /> : "—"}
        note="분담금 = 조합원 분양가 − 권리가액"
      >
        <ResultRow label="권리가액" value={ready ? manwonText(c.rights) : "—"} />
        <ResultRow label="조합원 분양가" value={ready ? manwonText(num(member)) : "—"} />
      </ResultPanel>
    </div>
  );
}
