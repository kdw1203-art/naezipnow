/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */
/**
 * G8 — "이렇게 인용하세요" 블록.
 *
 * AI·언론·블로그가 내집나우 통계를 가져갈 때 출처와 기준월이 함께 따라가도록,
 * 복사해 갈 완결 인용문을 페이지가 직접 제공한다. sentence 는 호출부가
 * 실데이터로 조립한 완결 문장이어야 한다 (여기서 수치를 만들지 않는다).
 */
export function CitationBlock({ sentence }: { sentence: string }) {
  return (
    <section className="card mb-6 p-[var(--pad-card)]">
      <h2 className="t-section text-ink" /* [1219 · 6] 섹션 제목 한 크기 */>이 데이터를 인용하실 때</h2>
      <blockquote className="mt-2 rounded-lg border-l-[3px] border-primary bg-bg px-4 py-3 t-body leading-[1.7] text-text-1">
        {sentence}
      </blockquote>
      <p className="mt-2 t-sub leading-[1.6] text-text-3">
        {/* [1030 · G1] 권유문 → 낱말 */}
        인용 시 출처 표기 · 기준월 함께 · 집계 방식{" "}
        <a href="/methodology" className="inline-block py-[5px] font-bold text-primary underline">
          데이터 방법론
        </a>
        {" "}공개 · 국토교통부 실거래 신고 기반 · 참고용
      </p>
    </section>
  );
}
