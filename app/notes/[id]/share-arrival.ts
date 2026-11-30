/* [1219 · 23] 공유 링크로 처음 온 사람 판정 — 순수 함수(테스트가 그대로 부른다).
   공유 단추가 싣는 utm_source=share(링크 복사 · 시스템 시트) | kakao(카카오톡) 가 주소에 있고,
   이 기기에서 띠를 한 번도 본 적 없을 때만 true. 띠는 한 번만 — 보여 주는 순간 표식을 남긴다. */

export const SHARE_BAND_SEEN_KEY = "nz_share_band_seen_v1";
export const SHARE_SOURCES: ReadonlySet<string> = new Set(["share", "kakao"]);

export function isShareArrival(search: string): boolean {
  try {
    const v = new URLSearchParams(search).get("utm_source");
    return v != null && SHARE_SOURCES.has(v.trim().toLowerCase());
  } catch {
    return false;
  }
}

export function shouldShowShareBand(input: { search: string; seen: boolean; authed: boolean }): boolean {
  if (input.seen || input.authed) return false;
  return isShareArrival(input.search);
}
