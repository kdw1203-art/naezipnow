/* [1022 · 정렬·글씨·테마] 지시 4 — 임의 px(text-[NNpx]·text-xs) → 램프 유틸(t-caption/t-sub/t-body/t-section/t-title) · 이모지 아이콘 식별자 → 선 아이콘 이름. 구조·데이터 변경 없음. */
import Link from "@/app/components/IntentLink";
import type { ReactNode } from "react";

export type ChipTone = "default" | "soft";

/* 2026-07-27 — 다음 필터 바를 만드는 사람을 위해 두 가지 함정을 걷어냈다.
   1) BASE 에 `press`(누르면 눌리는 애니메이션)가 박혀 있어서, href 도 핸들러도 없는
      <span> 칩까지 눌리는 반응을 냈다. 반응하는 것은 동작한다는 뜻으로 읽힌다 —
      이제 press 는 실제로 이동·실행되는 <a>/<button> 에만 붙는다.
   2) `asChild` 는 <button> 을 그려 주면서도 onClick 을 받을 방법이 없어서,
      구조적으로 아무 일도 못 하는 버튼만 만들어 냈다. onClick 프롭으로 교체했다 —
      핸들러를 넘겼을 때만 <button> 이 되므로, 동작 없는 버튼이 나올 수 없다.
      (onClick 을 쓰는 쪽은 "use client" 컴포넌트여야 한다.) */

export type ChipProps = {
  active?: boolean;
  tone?: ChipTone;
  /** 이동할 곳. 주면 <Link> 로 렌더된다. */
  href?: string;
  /**
   * 누를 때 실행할 동작. 주면 <button> 으로 렌더된다.
   * 서버 컴포넌트에서는 함수를 넘길 수 없으므로 호출부가 클라이언트 컴포넌트여야 한다.
   */
  onClick?: () => void;
  className?: string;
  children: ReactNode;
};

const BASE =
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 t-body font-semibold no-underline";

/** 진짜로 눌리는 칩(링크·버튼)에만 붙이는 눌림 피드백 */
const INTERACTIVE = "press";

function toneClass(active: boolean, tone: ChipTone): string {
  if (active) return "chip-active";
  if (tone === "soft") return "chip chip-soft";
  return "chip border border-line bg-surface text-text-1";
}

/**
 * [1215 · 45] 칩은 글자만 — 어떤 칩엔 아이콘이 있고 어떤 칩엔 없던 것을 "전부 없음"으로 맞춘다(아이콘 프롭 없음).
 * 지울 수 있는 칩의 ✕ 같은 동작 단추는 칩 밖(옆)에 둔다.
 *
 * 알약형 칩 — filled(`chip-active`) · soft · 중립.
 *
 * href 를 주면 링크, onClick 을 주면 버튼, 둘 다 없으면 누를 수 없는 라벨(<span>)이다.
 * 마지막 경우에는 눌림 애니메이션도 붙이지 않는다 — 안 움직이는 게 정직하다.
 */
export function Chip({
  active = false,
  tone = "default",
  href,
  onClick,
  className = "",
  children,
}: ChipProps) {
  const interactive = Boolean(href || onClick);
  const cls = [BASE, interactive ? INTERACTIVE : "", toneClass(active, tone), className]
    .filter(Boolean)
    .join(" ");

  if (href) {
    /* [1009 · T] 예전엔 선택된 링크 칩에 인라인 `color: #fff` 를 강제했다 — .chip-active 는 [962] 부터 한지 면(밝은 크림)
       + 남색 글자라 흰 글자가 면에 묻혔다(대비 약 1.1:1). 글자색은 .chip-active 가 정한다(토큰 · 다크 대응). */
    return (
      <Link href={href} className={cls} aria-current={active ? "true" : undefined}>
        {children}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {children}
      </button>
    );
  }
  return <span className={cls}>{children}</span>;
}
