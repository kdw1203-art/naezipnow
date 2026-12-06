/* [1235] 소유자 "테마의 규칙성 · 크기 등 통일성 있게"(폰 캡처 · 홈) — 홈 섹션마다 위 여백(mt-3/4/5) · 머리와 목록 사이(1.5/2/3) ·
   썸네일 모서리(rounded-xl)와 카드 모서리(rounded-2xl) · "전체 ›" 단추 크기가 제각각이었다. 홈 모든 줄이 이 값 하나를 쓴다.
   · 섹션: 위 24px(PC 32px) · 머리 ↔ 목록 10px
   · 머리 줄: 제목 t-section 잉크 · 오른쪽 "전체 ›" 높이 40px
   · 모서리: 썸네일 · 카드 모두 rounded-2xl
   · 썸네일 아래 이름: t-caption 굵게 회색 한 줄 */
export const HOME_SECTION = "mt-6 flex flex-col gap-2.5 md:mt-8";
export const HOME_HEAD = "flex items-center justify-between gap-2 px-1";
export const HOME_TITLE = "m-0 t-section text-ink";
export const HOME_MORE = "tap-line inline-flex min-h-[40px] items-center t-sub font-bold text-text-2 no-underline";
/* [1252 · 1] 정사각 → 4:5 — 공개 노트 140편이 모두 Lab 노트이고 커버는 4:5 지도 카드(card_07)라 정사각 틀이 위 제목줄 · 아래 각주를 20% 잘랐다(운영 실측).
   그림 크기(sizes)도 칸에 맞춘다 — PC 칸 230px 에 150px 그림을 늘려 흐렸다(HOME_THUMB_SIZES). 템플릿 커버(정사각 · 그림 속 제목)는 자르지 않고 담는다(homeThumbFit). */
export const HOME_THUMB = "relative block aspect-[4/5] w-full overflow-hidden rounded-2xl bg-divider";
/** 홈 썸네일 그림 크기 힌트 — PC 칸(1240 판 5~6칸 ≈ 190~230px)의 1·2·3배 · 폰은 화면의 1/3 */
export const HOME_THUMB_SIZES = "(min-width: 768px) 240px, 33vw";
/** 템플릿 커버(/api/og/note-cover · 정사각 그림 속에 제목이 그려져 있다)는 4:5 틀에서 잘리지 않게 담고, 사진 · 지도 카드는 채운다 */
export function homeThumbFit(src: string | null | undefined): string {
  return src && src.startsWith("/api/og/note-cover/") ? "absolute inset-0 h-full w-full object-contain" : "absolute inset-0 h-full w-full object-cover";
}
export const HOME_THUMB_NAME = "truncate px-0.5 t-caption font-bold text-text-2";
