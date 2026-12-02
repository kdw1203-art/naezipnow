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
export const HOME_THUMB = "relative block aspect-square w-full overflow-hidden rounded-2xl bg-divider";
export const HOME_THUMB_NAME = "truncate px-0.5 t-caption font-bold text-text-2";
