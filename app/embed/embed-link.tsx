/* [1222 · 10] 임베드 위젯(주 358회 노출)의 "전체 보기" 한 줄 — 두 위젯(단지 · 지역)이 문구 · 화살표 · 주소 꼴이 제각각이었다
   ("{단지} 실거래 전체 보기 →"(상대 주소 · utm 없음) / "{지역} 시세 전체 보기 ↗" / 폴백 "단지 찾기 →" · "지역 시세 열기 ↗").
   한 부품으로 모은다: 문구 "내집나우에서 전체 보기 ›" · naezipnow.com 의 같은 화면 절대 주소 · 새 탭(noopener) ·
   utm_source=embed(유입 출처 집계) · utm_medium=widget · utm_campaign=<위젯 종류>.
   서버 컴포넌트 — 남의 블로그(iframe) 안에서 JS 없이 그려진다. */
import { EMBED_FULL_LABEL, embedFullHref, type EmbedKind } from "./embed-href";

export function EmbedFullLink({
  path,
  kind,
  label = EMBED_FULL_LABEL,
  className,
}: {
  path: string;
  kind: EmbedKind;
  /** 기본 "내집나우에서 전체 보기 ›" — 맞는 화면이 없을 때(단지 없음)만 다른 말 */
  label?: string;
  className?: string;
}) {
  return (
    <a href={embedFullHref(path, kind)} target="_blank" rel="noopener noreferrer" className={className}>
      {label}
    </a>
  );
}
