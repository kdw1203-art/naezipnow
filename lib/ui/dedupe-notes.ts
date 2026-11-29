/** [1213 · 중복은 하나로] 같은 글(공백 무시)이 두 번째부터 true — 푸터 "이 화면의 기준 · 출처"가 겹친 줄을 숨길 때 쓴다 */
export function dedupeNotes(texts: string[]): boolean[] {
  const seen = new Set<string>();
  return texts.map((t) => {
    const k = t.replace(/\s+/g, " ").trim();
    if (!k) return false;
    if (seen.has(k)) return true;
    seen.add(k);
    return false;
  });
}
