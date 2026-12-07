"use client";
/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
/* [1012 · 규칙 8] 굵기 800 이상(font-bold·font-bold) → 700(font-bold). 기준 사이트 4곳은 굵기 3단(400·500·700)만 쓴다. */

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import {
  COMPARE_TRAY_MAX,
  isInCompareTray,
  listCompareTray,
  subscribeCompareTray,
  toggleCompareTray,
} from "@/lib/newui/compare-tray";
import { useToast } from "@/app/components/toast/use-toast";
import { COMPARE_TRAY_ENTRY_VISIBLE } from "@/lib/nav/hidden-entries";

/* 비교 담기 버튼 — lib/newui/compare-tray (localStorage, 최대 5개).
 *
 * 번들 분리(#412, 2026-08-16): 원래 단지 허브의 hub-client.tsx 안에 있었는데,
 * /map 이 이 버튼 하나를 쓰려고 hub-client 전체(가격 차트·AI 패널·허브 탭)를
 * 정적으로 끌고 왔다. 버튼만 독립 모듈로 빼서 /map 라우트 청크에서 허브
 * 코드를 떼어낸다. hub-client 는 하위 호환을 위해 재수출한다.
 *
 * [1009 · T] 결과 반응 — 담으면 토스트 "비교함에 담았어요 (2/5) · 비교하기", 빼면 "비교함에서 뺐어요 · 되돌리기"
 * (원래 자리로 다시 담는다 — 로그인이면 "비교함과 관심 단지에서 뺐어요", 아래 [리뷰] 참고), 가득 차면 버튼 글자가
 * 2초 바뀌던 것에 더해 토스트로 "비교함 보기"를 준다.
 * 체크 표시는 담을 때 한 번 튄다(njn-pop-once). /complex/[id] 예산(480KB)이 빠듯해 코드는 최소로.
 */
const COMPARE_HREF = "/analysis/compare";

/* [1009 · T 리뷰] 관심 단지(#46) 동기화·되돌리기는 누를 때만 받는 조각(app/my/compare-watch-sync) — 순서 보장·사실대로 토스트·
   원래 자리 되돌리기. /complex/[id] 첫 로드 예산이 빠듯해 이 파일에는 토글과 담기 토스트만 둔다. */
const loadSync = () => import("@/app/my/compare-watch-sync");

type CompareTrayButtonProps = {
  complexId: string;
  name: string;
  region?: string;
  /** [1249 · 디자인 11] "bar" = 단지 화면 폰 하단 바의 아이콘 칸(아이콘 위 · 짧은 글 아래 — 관심 · 호가 · AI 와 같은 꼴) */
  variant?: "default" | "bar";
};

/* [1253 · E44] 비교 담기 입구 숨김 — 30일 비교 활동 0(lib/nav/hidden-entries). 지우지 않는다: 깃발 하나로 모든 자리(단지 하단 단추 ·
   레일 · 폰 하단 바 · 노트 화면)가 함께 사라지고 돌아온다. 이미 담긴 비교함 · /analysis/compare 화면은 그대로. */
export function CompareTrayButton(props: CompareTrayButtonProps) {
  if (!COMPARE_TRAY_ENTRY_VISIBLE) return null;
  return <CompareTrayButtonInner {...props} />;
}

function CompareTrayButtonInner({ complexId, name, region, variant = "default" }: CompareTrayButtonProps) {
  const { showToast } = useToast();
  const [inTray, setInTray] = useState(false);
  const [full, setFull] = useState(false);
  const [pop, setPop] = useState(0);

  useEffect(() => {
    setInTray(isInCompareTray(complexId));
    return subscribeCompareTray(() => setInTray(isInCompareTray(complexId)));
  }, [complexId]);

  useEffect(() => {
    if (!full) return;
    const t = setTimeout(() => setFull(false), 2000);
    return () => clearTimeout(t);
  }, [full]);

  const onClick = () => {
    const index = listCompareTray().findIndex((i) => i.id === complexId);
    const r = toggleCompareTray({ id: complexId, name, region });
    setInTray(r.inTray);
    setFull(r.full);
    if (r.inTray) {
      // #46 로그인 상태면 서버 관심 단지에도 담는다(앞선 빼기가 끝난 뒤 — 순서는 조각 안의 줄이 지킨다)
      void loadSync().then((m) => m.addWatch(complexId, name), () => undefined);
      setPop((n) => n + 1);
      showToast(`비교함에 담았어요 (${r.items.length}/${COMPARE_TRAY_MAX})`, { label: "비교하기", href: COMPARE_HREF });
    } else if (r.full) {
      showToast(`비교함은 ${COMPARE_TRAY_MAX}개까지 담겨요`, { label: "비교함 보기", href: COMPARE_HREF });
    } else {
      /* 빼기 — 토스트는 조각이 서버 결과를 본 뒤 사실대로("비교함과 관심 단지에서 뺐어요" 등) + 되돌리기(원래 자리) */
      void loadSync().then(
        (m) => m.removeWithWatch({ id: complexId, name, region, index }, showToast),
        () => showToast("비교함에서 뺐어요"), // 조각을 못 받으면(오프라인) 비교함 결과만 말한다
      );
    }
  };

  if (variant === "bar") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={inTray}
        aria-label={inTray ? "비교 담김" : "비교 담기"}
        title={inTray ? "비교 담김" : "비교 담기"}
        className={`press inline-flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 no-underline ${
          inTray ? "text-primary" : "text-text-1"
        }`}
      >
        <Icon name={inTray ? "check" : "square-plus"} size={18} />
        <span className="t-caption font-bold leading-none">비교</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={inTray}
      className={`press flex-1 rounded-lg p-3 text-center t-body transition-colors ${
        /* [970 · B-06] 네이비 위 글자는 text-on-dark — text-surface 는 다크에서 어두운 면색이 돼 안 보였다 */
        inTray ? "bg-brand-navy font-bold text-on-dark" : "btn-secondary"
      }`}
    >
      {full ? (
        "최대 5개까지 담겨요"
      ) : inTray ? (
        <>
          비교 담김{" "}
          <span key={pop} aria-hidden="true" className={`inline-block ${pop ? "njn-pop-once" : ""}`}>
            ✓
          </span>
        </>
      ) : (
        "비교 담기"
      )}
    </button>
  );
}
