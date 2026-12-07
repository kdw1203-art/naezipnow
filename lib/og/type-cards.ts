/**
 * [1250 · 10] 유형별 공유 그림 — 가이드 · 동 실거래 · 용어사전 · 지역 리포트가 각자 한 장(public/og/*.png).
 *
 * 네 유형이 모두 기본 카드(/og-image)라 카카오톡에서 무엇을 보냈는지 구분이 안 됐다. 주소마다 그리는 카드(/api/og)는
 * 쪽 수만큼 렌더 비용이 들어(lib/seo/page-metadata DEFAULT_OG_IMAGES 주석) 유형별로 한 장씩만 미리 그려 둔다.
 * 그림은 scripts/generate-og-type-cards.mjs 가 만든다(글귀 · 색을 바꾸면 다시 돌려 PNG 를 함께 커밋).
 */

export type OgTypeCard = "guide" | "dong" | "glossary" | "region-report";

const ALT: Record<OgTypeCard, string> = {
  guide: "내집나우 가이드",
  dong: "내집나우 동네 실거래",
  glossary: "내집나우 부동산 용어사전",
  "region-report": "내집나우 지역 월간 리포트",
};

/** 정적 그림 주소(사이트 기준 상대 — metadataBase 가 절대 주소로 바꾼다) */
export function typeOgUrl(kind: OgTypeCard): string {
  return `/og/${kind}.png`;
}

/** openGraph.images 에 그대로 넣는 값 — alt 를 주면 그 쪽 이름(용어 · 지역)으로 */
export function typeOgImages(kind: OgTypeCard, alt?: string) {
  return [{ url: typeOgUrl(kind), width: 1200, height: 630, alt: alt || ALT[kind] }];
}
