/**
 * [1219 · 1] 사진 없는 노트 커버(폴백 칸)의 면 색 — 브랜드 토큰 세 가지 중 하나를 시드(단지명·제목)로 고른다.
 *
 * 왜: 공개 노트 목록의 폴백 칸이 한 색으로만 깔려 카드끼리 구분이 안 됐다(소유자 1219 · 1). 같은 단지의 노트는
 * 같은 색이 되도록 시드는 노트 id 가 아니라 **단지명(없으면 제목)** 을 넘긴다. 저장된 커버 이미지는 건드리지 않는다.
 * 값은 CSS 변수라 다크 모드에서 토큰이 알아서 바뀐다. 순수 함수 — 서버·클라이언트 어디서든.
 */
export const COVER_TINTS = [
  { bg: "var(--brand-hanji)", ink: "var(--brand-hanji-ink)" },
  { bg: "var(--primary-soft)", ink: "var(--primary)" },
  { bg: "var(--success-soft)", ink: "var(--success)" },
] as const;

export type CoverTint = (typeof COVER_TINTS)[number];

/** 문자열 → 32비트 해시(FNV-1a) — 결정적, 짧은 한글 시드에서도 고르게 퍼진다 */
export function tintHash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 시드의 앞뒤 공백·대소문자를 정리해 같은 단지는 같은 색 */
export function coverTintIndex(seed: string | null | undefined): number {
  const s = (seed ?? "").trim().toLowerCase();
  return tintHash(s || "n") % COVER_TINTS.length;
}

/** 폴백 칸 면·글자 색 — `style={{ background: t.bg, color: t.ink }}` 로 쓴다 */
export function coverTint(seed: string | null | undefined): CoverTint {
  return COVER_TINTS[coverTintIndex(seed)];
}
