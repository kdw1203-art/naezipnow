/* [1230 · A9] 순수 판정 — 훅(lib/client/route-path.ts)과 시험이 같이 쓴다. 홈 캐시 판을 다시 그릴 때 들어오는 "/index" 를 "/" 로. */
export function normalizeRoutePath<T extends string | null | undefined>(path: T): T | "/" {
  if (path === "/index" || path === "/index/") return "/";
  return path;
}
