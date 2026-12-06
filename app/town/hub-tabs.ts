/* [1215 · 입구 통폐합] 소유자 2026-11-29 "중복은 하나로 · 기능은 2번 안에" — 같은 일을 하는 화면들을 묶음 탭 줄 하나로 잇는다.
   주소는 하나도 지우지 않는다(색인 · 공유 링크 · 외부 링크) — 입구만 하나로 모으고, 묶음 안 모든 화면이 같은 탭 줄을 둔다.
   그리기는 공용 SectionTabs(app/components/nav/SectionTabs · 1121 과 같은 꼴). 순수 데이터(단위 테스트가 그대로 읽는다). */
import type { SectionTab } from "@/lib/nav/section-tabs";
import { GUIDE_TABS } from "@/lib/nav/section-tabs";

/** 청약 — 목록(경쟁률 · 7일 접수) | 캘린더. 머리 오른쪽 큰 "청약 캘린더" 단추를 대신한다(25) */
export const APPLY_TABS: readonly SectionTab[] = [
  { href: "/apply", label: "목록" },
  { href: "/apply/calendar", label: "캘린더" },
];

/** 정비사업 — 지도(구역 지도 · 서울 결정 조서) | 전국 목록(4) */
export const REDEV_TABS: readonly SectionTab[] = [
  { href: "/redevelopment", label: "지도" },
  { href: "/redev-list", label: "전국 목록" },
];

/** 질문 — 글 검색(게시판) · 토론 · 단지 Q&A. 동네이야기 머리의 "질문" 한 입구로 닿는다(5) */
export const ASK_TABS: readonly SectionTab[] = [
  { href: "/board", label: "글 검색" },
  { href: "/talk", label: "토론" },
  { href: "/qna", label: "단지 Q&A" },
];

/** 도움말 — 가이드 묶음(전체 · 임장 · 계약 · 규제 · 데이터 · 용어)(6).
 *  [1252 · 2] 1215 에 가이드 묶음(GUIDE_TABS)에 "용어"가 들어간 뒤에도 여기서 한 번 더 붙여 탭 줄에 "용어 용어"가 두 번 섰다(운영 /guides 실측) — 가이드 묶음 그대로 */
export const HELP_TABS: readonly SectionTab[] = GUIDE_TABS;

/** 포인트 — 지갑 · 상점 · 퀴즈 · 친구 초대(7). 지갑 · 초대는 내 정보(/my/points) 화면 */
export const POINT_TABS: readonly SectionTab[] = [
  { href: "/my/points", label: "지갑" },
  { href: "/points/shop", label: "상점" },
  { href: "/quiz", label: "퀴즈" },
  { href: "/my/points?tab=referral", label: "친구 초대" },
];

/** 제휴 — 중개사 · 프로 · 크리에이터 · 개발자(9) */
export const PARTNER_TABS: readonly SectionTab[] = [
  { href: "/partners", label: "중개사" },
  { href: "/pro", label: "프로" },
  { href: "/creators", label: "크리에이터" },
  { href: "/developers", label: "개발자" },
];
