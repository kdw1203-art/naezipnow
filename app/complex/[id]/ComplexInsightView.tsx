"use client";

/* [1089 · 비용] 단지 화면 "이 단지 결과 요약"(예전 ComplexAxisSummary) · "다요인 분석"(예전 ComplexSignals)의 그리기 몫 —
   ComplexInsightPanels 가 받은 값(/api/complex/insight)으로 예전과 같은 마크업을 그린다(문장 · 클래스 · 순서 그대로).
   계산(판단 카드 · 5축 · 요인)은 서버(lib/complex/insight)에서 끝났다 — 여기엔 그리기 코드만 온다(지연 조각).
   [1213 간결 · 34] "이 단지 결과 요약"(투자 점수 · 판단 카드 · "AI 종합 진단 받기 ›")은 걷었다 — 같은 판정이 바로 위
   "AI 한 줄 판정"(ComplexAiVerdicts)의 종합 진단 줄로 한 번 더, 그 줄을 누르면 같은 종합 진단 화면이 열렸다(판정 세 자리 → 한 자리).
   여기는 다요인 분석(SignalBoard)만 그린다. 요약 값(summary)은 API 가 그대로 주고, 다른 화면이 쓴다. */
import { SignalBoard } from "@/app/components/signals/SignalBoard";
import type { ComplexInsight } from "@/lib/complex/insight";

export default function ComplexInsightView({ data }: { data: ComplexInsight; complexId?: string }) {
  const { signals } = data;
  return <>{signals && <SignalBoard report={signals} idPrefix="complex" className="mt-3 rise-in-1" />}</>;
}
