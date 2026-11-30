/* [1222 · 10] 임베드 "전체 보기" 주소 — 순수 함수(시험이 그대로 부른다 · embed-link.tsx 가 쓴다) */
import { DEFAULT_DESKTOP_ORIGIN } from "@/lib/platform-shell";

export type EmbedKind = "complex" | "region";

export const EMBED_FULL_LABEL = "내집나우에서 전체 보기 ›";

/** naezipnow.com 의 같은 화면 — path 는 "/" 로 시작하는 사이트 경로. utm_source=embed · utm_medium=widget · utm_campaign=<위젯> */
export function embedFullHref(path: string, kind: EmbedKind): string {
  const u = new URL(path.startsWith("/") ? path : `/${path}`, DEFAULT_DESKTOP_ORIGIN);
  u.searchParams.set("utm_source", "embed");
  u.searchParams.set("utm_medium", "widget");
  u.searchParams.set("utm_campaign", kind);
  return u.toString();
}
