/* [1219 · 37] 아바타 첫 글자 — 순수 함수(InitialAvatar 와 단위테스트가 같이 쓴다).
   코드포인트 기준(Array.from) — slice(0, 1)은 이모지·보조 평면 글자를 반쪽으로 잘랐다. */

/** 이름 첫 글자(앞뒤 공백 제외 · 영문은 대문자). 이름이 비면 fallback */
export function avatarInitial(name: string | null | undefined, fallback = "회"): string {
  const first = Array.from((name ?? "").trim())[0];
  return first ? first.toUpperCase() : fallback;
}
