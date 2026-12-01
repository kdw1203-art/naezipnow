/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */
/* [1012 · 규칙 1] 본문 카드 반경 12 → 8px(카드 눈금) */
import Link from "@/app/components/IntentLink";

/* 15h-44 분석→행동 제안 카드 — 모든 분석 결과 끝 "그래서 다음은?" 행 (막다른 화면 금지) */

export type NextActionItem = {
  label: string;
  href: string;
  primary?: boolean;
};

/* [1230 · C5] 머리 "추천 기능"은 뺐다 — 쓰는 곳은 노트 상세 한 곳이고, 단추 이름(이 단지 노트 쓰기 · 단지 보기)이 할 일을 말한다 */
export function NextActions({ actions }: { actions: NextActionItem[] }) {
  return (
    <div className="card flex flex-col gap-2.5 rounded-lg px-[18px] py-4 max-md:px-3.5 max-md:py-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        {actions.map((a) => (
          <Link
            key={`${a.href}-${a.label}`}
            href={a.href}
            className={`${
              a.primary ? "btn-primary" : "btn-secondary" /* [1215 · 13] 보조는 테두리 — 채움 파랑은 하나 */
            } flex-1 rounded-lg px-4 py-3 text-center t-body`}
          >
            {a.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
