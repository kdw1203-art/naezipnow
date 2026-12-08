"use client";

import { startTransition, useState, type ReactNode } from "react";

/**
 * 단지별 현황 5↔30 확장 토글 (클라이언트 상태). [1213 · 간결] 12 → 5줄 + "전체 N곳"(소유자 2026-11-29).
 *
 * 예전에는 `?complexes=30` 링크로 확장했는데, searchParams 를 읽는 순간 이
 * 페이지 전체가 요청마다 서버 렌더(`private, no-cache, no-store`)가 되어
 * 61개 지역 랜딩의 CDN 재사용률이 0이 됐다 — 2026-07-28 함수 호출 소진
 * 사고의 남은 자리였다. 30개를 서버에서 미리 렌더해 두고 여기서는 보여줄
 * 범위만 바꾼다. 두 벌 모두 실데이터 서버 렌더 결과라 내용 차이는 없다.
 *
 * [1254 · INP] 펼치기는 전환(startTransition)으로 — 운영 RUM(폰 · 2026-12) 지역 화면 INP 가운데 이 단추가 208ms 였고,
 * 실측(390px · CPU 4배 느림)에서 누른 뒤 첫 그림까지 136~168ms(대부분 30줄을 한 번에 그리고 배치하는 표시 지연)였다.
 * 상태 바꾸기를 전환으로 넘기면 누른 프레임은 바로 그려지고(눌림 표시) 30줄은 그다음 틈에 끼어들 수 있는 렌더로 들어온다.
 * 보이는 결과(30줄 · 단추 사라짐)는 같다.
 */
export function ExpandableComplexRows({
  collapsed,
  expanded,
  canExpand,
  total,
}: {
  /** "전체 N곳" 의 N — 없으면 "전체" */
  total?: number;
  collapsed: ReactNode;
  expanded: ReactNode;
  /** 접힌 줄보다 많을 때만 토글을 그린다 — 있지도 않은 "전체"는 그리지 않는다. */
  canExpand: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open ? expanded : collapsed}
      {canExpand && !open && (
        /* [1230 · B12] 오른쪽 끝 파란 글자 → 한 줄 전체 단추(동 화면 "나머지 N곳 보기"와 같은 꼴 · 폰 40px) — 엄지가 닿는 자리 */
        <button
          type="button"
          onClick={() => startTransition(() => setOpen(true))}
          className="press mt-2 flex min-h-10 w-full items-center justify-center rounded-lg border border-line t-sub font-bold text-text-2 hover:bg-bg"
        >
          {total ? `전체 ${total.toLocaleString("ko-KR")}곳` : "전체"} 보기
        </button>
      )}
    </>
  );
}
