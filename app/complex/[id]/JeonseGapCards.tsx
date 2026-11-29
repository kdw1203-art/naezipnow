/* [1024 · 단지 상세] 전세가율 · 갭 2칸 — 같은 재료(complex-facts jeonseRatio: 최근 6개월 전세 중앙 ÷ 매매 중앙, 전 타입).
   갭 = 매매 중앙 − 전세 중앙(complex-v2-model.gapManwon) — 둘 다 있을 때만 숫자, 아니면 "—"와 이유 한 줄.
   타입별 갭은 전월세 원표본에 면적이 없어 만들지 않는다(지어내지 않는다). 서버 조각.
   [1215 · 7] 소유자 "1줄 이상은 1줄로 · 중복은 하나로" — 위아래로 쌓인 카드 두 장(폰) → 카드 하나에 두 칸 나란히(가는 세로줄).
   두 칸이 똑같이 말하던 기간 줄("최근 6개월 · 2026.06~2026.11")은 칸 아래 한 줄로 한 번만 · 계산식은 푸터(Fineprint). */
import { Fineprint } from "@/app/components/Fineprint";
import type { ComplexFacts } from "@/lib/complex/complex-facts";
import { formatEokMan } from "@/lib/format/eok-man";
import { shortYm } from "@/lib/format/short";
import { gapManwon, krwToMan } from "./complex-v2-model";
import { ExplainLazy as Explain } from "./ExplainLazy";

export function JeonseGapCards({ jeonse, reason }: { jeonse: ComplexFacts["jeonseRatio"] | null; reason: string | null }) {
  const trade = jeonse ? krwToMan(jeonse.tradeMedianKrw) : null;
  const deposit = jeonse ? krwToMan(jeonse.jeonseMedianKrw) : null;
  const gap = gapManwon(trade, deposit);
  const window = jeonse ? `최근 ${jeonse.windowMonths}개월 · ${shortYm(jeonse.fromYm)}~${shortYm(jeonse.toYm)} · 전 타입` : null;
  /* [1217 · 개선 1] 전세 · 매매가 모자라 두 칸이 다 "—"면 카드째 그리지 않는다(빈 카드 + 이유 한 줄이 첫 화면 한 칸을 먹었다) */
  if (!jeonse && gap == null) return null;
  return (
    <section aria-label="전세가율 · 갭" className="card rise-in-1 mt-3 flex flex-col gap-2 rounded-2xl px-4 py-3.5 max-md:px-3.5 max-md:py-3">
      <div className="grid grid-cols-2">
        <div className="flex min-w-0 flex-col gap-0.5 pr-3">
          <span className="inline-flex items-center gap-0.5 t-caption text-text-3">
            전세가율
            <Explain
              term="jeonse-garyul"
              how={[
                "최근 6개월 전세 보증금 중앙값 ÷ 같은 기간 매매 거래가 중앙값 × 100.",
                "전세·매매 각각 3건 이상일 때만 계산. 면적 미가중이라 평형 구성이 다르면 실제와 차이가 날 수 있다.",
              ]}
              source="국토교통부 매매·전월세 실거래 신고"
            />
          </span>
          <span className="t-title t-num text-ink">{jeonse ? `${jeonse.pct}%` : "—"}</span>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 border-l border-line pl-3">
          <span className="t-caption text-text-3">갭</span>
          <span className="truncate t-title t-num text-ink">{gap != null ? formatEokMan(gap) : "—"}</span>
        </div>
      </div>
      <p className="m-0 t-caption text-text-3 tabular-nums">
        {window ?? reason ?? "전세·매매 각 3건 이상일 때 계산"}
      </p>
      {jeonse && (
        <Fineprint label="계산">
          전세가율 = 전세 중앙 {formatEokMan(deposit)}({jeonse.jeonseCount}건) ÷ 매매 중앙 {formatEokMan(trade)}({jeonse.tradeCount}건)
          {gap != null ? " · 갭 = 매매 중앙 − 전세 중앙" : ""}
        </Fineprint>
      )}
    </section>
  );
}

export default JeonseGapCards;
