/* [1219 · 12] 화면 이동 상단 진행바 — 이름표(RouteProgress).
 * 몸체는 이미 루트 레이아웃에 붙어 있는 motion/NavigationProgress 하나다(같은 막대를 두 벌 띄우지 않는다):
 *  · 같은 출처 링크 클릭(캡처 단계)·뒤로/앞으로(popstate)에서 시작 · 경로(usePathname)가 바뀌면 채우고 걷는다
 *  · 순수 CSS 애니메이션(.nav-progress · globals.css) · 새 의존성 없음 · 움직임 줄이기 존중
 * 레이아웃에 이미 <NavigationProgress /> 가 있으면 이 컴포넌트를 따로 붙이지 않는다. */
export { NavigationProgress as RouteProgress } from "./motion/NavigationProgress";
export { NavigationProgress as default } from "./motion/NavigationProgress";
