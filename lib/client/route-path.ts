"use client";

import { usePathname } from "next/navigation";
import { normalizeRoutePath } from "./route-path-norm";

/* [1230 · A9] 홈(/)의 하이드레이션 실패(React #418) — 운영 Vercel 이 홈 캐시 판을 다시 그릴 때 usePathname() 이 "/index" 를 돌려줬다
   (같은 판이 /index 주소로도 200). 서버 판은 "/index" 기준(머리 "노트 쓰기" 보임 · 탭바 홈 꺼짐), 브라우저는 "/" 기준이라 모양이 갈려
   React 가 문서 전체를 버리고 다시 그렸다(매 방문 · 폰 · PC). 껍데기(머리 · 탭바 · 옆 메뉴 · 광고 칸)는 이 훅으로 같은 경로를 본다. */
export { normalizeRoutePath };

/** usePathname() 과 같되 "/index" 를 "/" 로 */
export function useRoutePath(): string {
  return normalizeRoutePath(usePathname());
}
